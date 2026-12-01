const express = require('express');
const router = express.Router();
const passport = require('passport');
const FaqQuestion = require('../models/faq_question');
const FAQ_DEFAULTS = require('../utils/faqDefaults');
const ERROR_CODES = require('../utils/errorCodes');
const { capture } = require('../services/sentry');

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
      return res.status(200).send({ ok: true, data, total: data.length, isDefault: true });
    }

    const limit = req.body.limit || 100;
    const skip = req.body.page ? req.body.page * limit : req.body.offset || 0;
    const total = await FaqQuestion.countDocuments(query);
    const data = await FaqQuestion.find(query).sort({ order: 1, createdAt: 1 }).skip(skip).limit(limit);
    return res.status(200).send({ ok: true, data, total });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

// Enregistre la FAQ d'origine en base pour la rendre modifiable. Refusé si des questions existent déjà.
router.post('/import', passport.authenticate('admin', { session: false, failWithError: true }), async (req, res) => {
  try {
    if (await FaqQuestion.exists({})) return res.status(400).send({ ok: false, code: ERROR_CODES.FAQ_NOT_EMPTY });
    const data = await FaqQuestion.insertMany(
      FAQ_DEFAULTS.map((item, index) => ({ question: item.question, answer: item.answer, category: item.category, featured: !!item.featured, order: index + 1 })),
    );
    return res.status(200).send({ ok: true, data });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.get('/:id', passport.authenticate('admin', { session: false, failWithError: true }), async (req, res) => {
  try {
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
    if (!req.body.question || !req.body.answer || !req.body.category) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    // Nouvelle question placée en fin de liste
    const last = await FaqQuestion.findOne().sort({ order: -1 });
    const question = await FaqQuestion.create({ order: last ? last.order + 1 : 1, ...req.body });
    return res.status(200).send({ ok: true, data: question });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.put('/:id', passport.authenticate('admin', { session: false, failWithError: true }), async (req, res) => {
  try {
    const question = await FaqQuestion.findById(req.params.id);
    if (!question) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    question.set(req.body);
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
    const question = await FaqQuestion.findByIdAndDelete(req.params.id);
    if (!question) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    return res.status(200).send({ ok: true });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

module.exports = router;
