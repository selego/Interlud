const express = require('express');
const router = express.Router();
const passport = require('passport');
const mongoose = require('mongoose');
const FaqQuestion = require('../models/faq_question');
const FAQ_DEFAULTS = require('../utils/faqDefaults');
const ERROR_CODES = require('../utils/errorCodes');
const { capture } = require('../services/sentry');

// Catégories connues (même liste que FAQ_CATEGORIES dans app/src/scenes/faq/data.js)
const FAQ_CATEGORIES = ['decouvrir', 'compte', 'actions', 'confidentialite'];

// Identifiant MongoDB : 24 caractères hexadécimaux (sinon 400 plutôt qu'une erreur 500 au moment de la requête)
const isValidId = (id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id);

// Ne garde que les champs modifiables, après contrôle de leur type. Renvoie null si un champ est invalide.
const pickEditableFields = (body) => {
  const fields = {};
  for (const key of ['question', 'answer', 'category']) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== 'string' || !body[key].trim()) return null;
    fields[key] = body[key].trim();
  }
  if (fields.category !== undefined && !FAQ_CATEGORIES.includes(fields.category)) return null;
  if (body.featured !== undefined) {
    if (typeof body.featured !== 'boolean') return null;
    fields.featured = body.featured;
  }
  if (body.order !== undefined) {
    if (typeof body.order !== 'number' || !Number.isFinite(body.order)) return null;
    fields.order = body.order;
  }
  return fields;
};

// Lecture publique : la FAQ et son widget sont affichés sans être connecté.
router.post('/search', async (req, res) => {
  try {
    if (req.body.category !== undefined && typeof req.body.category !== 'string') return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    const query = {};
    if (req.body.category) query.category = req.body.category;
    if (req.body.featured === true) query.featured = true;

    // Tant qu'aucune question n'est enregistrée, la FAQ d'origine est affichée (isDefault : non modifiable, à importer depuis l'administration)
    if (!(await FaqQuestion.exists({}))) {
      const data = FAQ_DEFAULTS.filter((item) => (!query.category || item.category === query.category) && (!query.featured || item.featured)).map((item, index) => ({
        ...item,
        _id: item.id,
        featured: !!item.featured,
        order: index + 1,
      }));
      return res.status(200).send({ ok: true, data, isDefault: true });
    }

    const data = await FaqQuestion.find(query).sort({ order: 1, createdAt: 1 });
    return res.status(200).send({ ok: true, data });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

// Enregistre la FAQ d'origine en base pour la rendre modifiable.
// Import d'un bloc dans une transaction (tout ou rien, nécessite un replica set) et seulement si la FAQ est vide :
// un import déjà fait n'est pas refait. Deux imports simultanés : l'index unique sur source_key fait échouer le second,
// la transaction est relancée, voit la FAQ non vide et n'insère rien.
router.post('/import', passport.authenticate('admin', { session: false, failWithError: true }), async (req, res) => {
  try {
    await FaqQuestion.init(); // index unique créé avant la première insertion
    try {
      await mongoose.connection.transaction(async (session) => {
        if (await FaqQuestion.exists({}).session(session)) return;
        await FaqQuestion.insertMany(
          FAQ_DEFAULTS.map((item, index) => ({ source_key: item.id, question: item.question, answer: item.answer, category: item.category, featured: !!item.featured, order: index + 1 })),
          { session },
        );
      });
    } catch (error) {
      // Doublon sur source_key : un autre import simultané a déjà tout inséré, rien à faire
      if (error.code !== 11000) throw error;
    }
    const data = await FaqQuestion.find({}).sort({ order: 1, createdAt: 1 });
    return res.status(200).send({ ok: true, data });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.get('/:id', passport.authenticate('admin', { session: false, failWithError: true }), async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    const question = await FaqQuestion.findById(req.params.id);
    if (!question) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    return res.status(200).send({ ok: true, data: question });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/', passport.authenticate('admin', { session: false, failWithError: true }), async (req, res) => {
  try {
    const fields = pickEditableFields(req.body || {});
    if (!fields || !fields.question || !fields.answer || !fields.category) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    // Tant que la FAQ d'origine n'est pas importée, une première question créée à la main la masquerait : import d'abord
    if (!(await FaqQuestion.exists({}))) return res.status(400).send({ ok: false, code: ERROR_CODES.FAQ_NOT_IMPORTED });
    // Nouvelle question placée en fin de liste
    const last = await FaqQuestion.findOne().sort({ order: -1 });
    const question = await FaqQuestion.create({ order: last ? last.order + 1 : 1, ...fields });
    return res.status(200).send({ ok: true, data: question });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.put('/:id', passport.authenticate('admin', { session: false, failWithError: true }), async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    const fields = pickEditableFields(req.body || {});
    if (!fields) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    const question = await FaqQuestion.findById(req.params.id);
    if (!question) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    question.set(fields);
    if (!question.question || !question.answer || !question.category) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    await question.save();
    return res.status(200).send({ ok: true, data: question });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.delete('/:id', passport.authenticate('admin', { session: false, failWithError: true }), async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    const question = await FaqQuestion.findByIdAndDelete(req.params.id);
    if (!question) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    return res.status(200).send({ ok: true });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

module.exports = router;
