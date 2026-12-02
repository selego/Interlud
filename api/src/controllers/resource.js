const express = require('express');
const router = express.Router();
const passport = require('passport');
const mongoose = require('mongoose');
const Resource = require('../models/resource');
const ERROR_CODES = require('../utils/errorCodes');
const { capture } = require('../services/sentry');
const { isObjectId } = require('../utils/collectivityAccess');

// Page « Ressources » : liens vers des documents hébergés ailleurs, aucun fichier stocké ici.

// L'ordre ne se modifie que par PUT /reorder, jamais par la création ou la modification
const FIELDS = ['title', 'url', 'description', 'category'];

// Ne garde que les champs modifiables, en chaînes
const pickFields = (body) => {
  const values = {};
  for (const field of FIELDS) {
    if (body[field] === undefined) continue;
    if (body[field] !== null && typeof body[field] !== 'string') return null;
    values[field] = body[field] === null ? '' : body[field].trim();
  }
  return values;
};

router.post('/search', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    const data = await Resource.find({}).sort({ order: 1, createdAt: 1 });
    return res.status(200).send({ ok: true, data, total: data.length });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/', passport.authenticate('admin', { session: false, failWithError: true }), async (req, res) => {
  try {
    const values = pickFields(req.body);
    if (!values || !values.title || !values.url) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    if (!Resource.isHttpUrl(values.url)) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_URL });
    // Nouvelle ressource placée en fin de liste
    const last = await Resource.findOne({}).sort({ order: -1 });
    values.order = last ? last.order + 1 : 0;
    const resource = await Resource.create(values);
    return res.status(200).send({ ok: true, data: resource });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

// Réordonnancement en une seule requête : liste complète des ids dans le nouvel ordre.
// La liste doit correspondre exactement aux ressources existantes (sinon elle est périmée) : chaque ressource reçoit
// alors un rang absolu. Contrôle et écriture dans une transaction : tout ou rien (nécessite un replica set).
router.put('/reorder', passport.authenticate('admin', { session: false, failWithError: true }), async (req, res) => {
  try {
    if (!Array.isArray(req.body.ids) || !req.body.ids.every(isObjectId)) {
      return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    }
    // Ids en minuscules, comme ObjectId.toString(), pour la détection des doublons et la comparaison avec la base
    const ids = req.body.ids.map((id) => id.toLowerCase());
    if (new Set(ids).size !== ids.length) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    let outdated = false;
    await mongoose.connection.transaction(async (session) => {
      const existing = await Resource.find({}, '_id', { session });
      outdated = existing.length !== ids.length || !existing.every((r) => ids.includes(r._id.toString()));
      if (outdated) return;
      await Resource.bulkWrite(
        ids.map((id, order) => ({ updateOne: { filter: { _id: id }, update: { $set: { order } } } })),
        { session },
      );
    });
    if (outdated) return res.status(409).send({ ok: false, code: ERROR_CODES.RESOURCE_LIST_OUTDATED });
    const data = await Resource.find({}).sort({ order: 1, createdAt: 1 });
    return res.status(200).send({ ok: true, data });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.put('/:id', passport.authenticate('admin', { session: false, failWithError: true }), async (req, res) => {
  try {
    const values = pickFields(req.body);
    if (!values || values.title === '' || values.url === '') return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    if (values.url !== undefined && !Resource.isHttpUrl(values.url)) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_URL });
    if (!isObjectId(req.params.id)) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    const resource = await Resource.findById(req.params.id);
    if (!resource) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    resource.set(values);
    await resource.save();
    return res.status(200).send({ ok: true, data: resource });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.delete('/:id', passport.authenticate('admin', { session: false, failWithError: true }), async (req, res) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    const resource = await Resource.findByIdAndDelete(req.params.id);
    if (!resource) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    return res.status(200).send({ ok: true });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

module.exports = router;
