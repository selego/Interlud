const express = require('express');
const router = express.Router();
const passport = require('passport');
const Collectivity = require('../models/collectivity');
const Action = require('../models/action');
const ERROR_CODES = require('../utils/errorCodes');
const { searchRegex, isInvalidSearch, pickSortField } = require('../utils/search');
const { capture } = require('../services/sentry');
const { createFolder, duplicateExcelFile, aggregationTemplateFileId } = require('../services/microsoftGraph');
const { pickFields } = require('../utils');
const { DEMO_COLLECTIVITY_NAME } = require('../utils/constants');

const COLLECTIVITY_UPDATABLE_FIELDS = ['name', 'description', 'department', 'population', 'siren', 'area'];

router.get('/:id', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    // Fiche réservée aux admins de la plateforme et aux membres approuvés de la collectivité (acteurs économiques compris)
    if (req.user.role !== 'admin' && !(req.user.collectivities || []).some((c) => c?.id === req.params.id && c.status === 'approved')) {
      return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    }

    const collectivity = await Collectivity.findById(req.params.id);
    if (!collectivity) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });

    return res.status(200).send({ ok: true, data: collectivity });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.put('/:id', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    const collectivity = await Collectivity.findById(req.params.id);
    if (!collectivity) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    if (req.user.role !== 'admin' && !req.user.collectivities.some((c) => c.id === collectivity._id.toString() && c.status === 'approved' && c.role === 'admin')) {
      return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    }

    collectivity.set(req.user.role === 'admin' ? req.body : pickFields(req.body, COLLECTIVITY_UPDATABLE_FIELDS));
    await collectivity.save();
    return res.status(200).send({ ok: true, data: collectivity });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/search', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    let query = {};

    if (isInvalidSearch(req.body.search)) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    if (req.body.search) query.name = searchRegex(req.body.search);
    const limit = req.body.limit || 50;
    const skip = req.body.offset || 0;
    // Liste fermée des tris autorisés : toute autre valeur retombe sur le tri par défaut (ordre alphabétique)
    const sortBy = pickSortField(req.body.sortBy, ['createdAt', 'updatedAt', 'name', 'department', 'population', 'action_count'], 'name');
    const sortOrder = req.body.sortOrder === 'desc' ? -1 : 1;
    const total = await Collectivity.countDocuments(query);

    if (sortBy === 'action_count') {
      const collectivityIds = (await Collectivity.find(query, { _id: 1 })).map((c) => c._id.toString());
      const actionCounts = await Action.aggregate([{ $match: { collectivity_id: { $in: collectivityIds }, type: { $ne: 'config' } } }, { $group: { _id: '$collectivity_id', count: { $sum: 1 } } }]);
      const countMap = Object.fromEntries(actionCounts.map((a) => [a._id, a.count]));
      const allCollectivities = await Collectivity.find(query);
      const sorted = allCollectivities.map((c) => ({ ...c.toObject(), action_count: countMap[c._id.toString()] || 0 })).sort((a, b) => (a.name === DEMO_COLLECTIVITY_NAME) - (b.name === DEMO_COLLECTIVITY_NAME) || sortOrder * (a.action_count - b.action_count));
      const data = sorted.slice(skip, skip + limit);
      return res.status(200).send({ ok: true, data, total });
    }

    // La collectivité de démonstration passe en fin de liste : les autres sont paginées d'abord, elle vient juste après la dernière
    const othersQuery = { ...query, $nor: [{ name: DEMO_COLLECTIVITY_NAME }] };
    const othersTotal = await Collectivity.countDocuments(othersQuery);
    // Collation française : les noms accentués sont classés avec leur lettre de base (« Évry » avec les « E »)
    const data = await Collectivity.find(othersQuery)
      .collation({ locale: 'fr' })
      .sort({ [sortBy]: sortOrder })
      .skip(skip)
      .limit(limit);
    if (total > othersTotal && othersTotal >= skip && othersTotal < skip + limit) {
      const demo = await Collectivity.findOne({ name: DEMO_COLLECTIVITY_NAME });
      if (demo) data.push(demo);
    }
    // Add action counts
    const collectivityIds = data.map((c) => c._id.toString());
    const actionCounts = await Action.aggregate([{ $match: { collectivity_id: { $in: collectivityIds }, type: { $ne: 'config' } } }, { $group: { _id: '$collectivity_id', count: { $sum: 1 } } }]);
    const countMap = Object.fromEntries(actionCounts.map((a) => [a._id, a.count]));
    const dataWithCounts = data.map((c) => ({ ...c.toObject(), action_count: countMap[c._id.toString()] || 0 }));

    return res.status(200).send({ ok: true, data: dataWithCounts, total });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    // Création réservée aux admins
    if (req.user.role !== 'admin') return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    if (!req.body.name) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    const existingCollectivity = await Collectivity.findOne({ name: req.body.name });
    if (existingCollectivity) return res.status(400).send({ ok: false, code: ERROR_CODES.COLLECTIVITY_ALREADY_EXISTS });

    const collectivity = await Collectivity.create(req.body);
    collectivity.sharepoint_folder_id = await createFolder(collectivity.name);

    collectivity.aggregation_excel_file_id = await duplicateExcelFile(`${collectivity.name} - Aggregation_V5.xlsx`, collectivity.sharepoint_folder_id, aggregationTemplateFileId);

    await collectivity.save();

    return res.status(200).send({ ok: true, data: collectivity });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.delete('/:id', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    // Suppression réservée aux admins
    if (req.user.role !== 'admin') return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    const collectivity = await Collectivity.findByIdAndDelete(req.params.id);
    if (!collectivity) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });

    return res.status(200).send({ ok: true });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

module.exports = router;
