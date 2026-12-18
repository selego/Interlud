const express = require('express');
const router = express.Router();
const passport = require('passport');
const EconomicActor = require('../models/economic_actor');
const Action = require('../models/action');
const IndicatorValue = require('../models/indicator_value');
const ERROR_CODES = require('../utils/errorCodes');
const { searchRegex, isInvalidSearch, hasInvalidIds } = require('../utils/search');
const { capture } = require('../services/sentry');
const { duplicateExcelFile, aggregationTemplateFileId } = require('../services/microsoftGraph');
const Collectivity = require('../models/collectivity');
const { pickFields } = require('../utils');
const { toSafeFileName } = require('../utils/fileName');
const { isObjectId } = require('../utils/collectivityAccess');

const ECONOMIC_ACTOR_UPDATABLE_FIELDS = ['name', 'description'];


router.post('/', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    const { name } = req.body;
    if (!name) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });

    const actor = await EconomicActor.create({ name });
    return res.status(200).send({ ok: true, data: actor });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/search', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    if (hasInvalidIds(req.body, ['collectivity_id'])) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    const query = {};
    if (req.body.collectivity_id) query['collectivities.id'] = req.body.collectivity_id;
    if (req.body.status) query.status = req.body.status;
    if (isInvalidSearch(req.body.search)) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    if (req.body.search) {
      query.$or = [{ name: searchRegex(req.body.search) }, { description: searchRegex(req.body.search) }];
    }

    const limit = req.body.limit || 50;
    const skip = req.body.offset || 0;
    const total = await EconomicActor.countDocuments(query);
    const data = await EconomicActor.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit);
    return res.status(200).send({ ok: true, data, total });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.get('/:id', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    const actor = await EconomicActor.findById(req.params.id);
    if (!actor) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    return res.status(200).send({ ok: true, data: actor });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.put('/:id', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    const actor = await EconomicActor.findById(req.params.id);
    if (!actor) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });

    if (req.user.role === 'admin') {
      actor.set(req.body);
      await actor.save();
      return res.status(200).send({ ok: true, data: actor });
    }

    // Un admin de collectivité peut seulement rattacher l'acteur à ses propres collectivités (approbation d'un utilisateur acteur)
    const isActor = req.user.economic_actor_id === actor._id.toString();
    const adminCollectivityIds = req.user.collectivities.filter((c) => c.status === 'approved' && c.role === 'admin').map((c) => c.id);
    const addedCollectivities = (Array.isArray(req.body.collectivities) ? req.body.collectivities : []).filter((c) => adminCollectivityIds.includes(c?.id) && !actor.collectivities.some((ac) => ac.id === c.id));
    if (!isActor && addedCollectivities.length === 0) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });

    if (isActor) actor.set(pickFields(req.body, ECONOMIC_ACTOR_UPDATABLE_FIELDS));
    for (const c of addedCollectivities) actor.collectivities.push({ id: c.id, name: c.name, joined_at: c.joined_at });
    await actor.save();
    return res.status(200).send({ ok: true, data: actor });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.put('/:id/add_collectivity', passport.authenticate('admin', { session: false, failWithError: true }), async (req, res) => {
  try {
    if (!isObjectId(req.params.id) || !isObjectId(req.body.collectivity_id)) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });

    const actor = await EconomicActor.findById(req.params.id);
    if (!actor) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });

    const collectivity = await Collectivity.findById(req.body.collectivity_id);
    if (!collectivity) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });

    const aggregation_excel_file_id = await duplicateExcelFile(`${toSafeFileName(actor.name)} - ${collectivity.name} - Aggregation_V5.xlsx`, collectivity.sharepoint_folder_id, aggregationTemplateFileId);

    const newCollectivity = { id: req.body.collectivity_id, name: req.body.collectivity_name, joined_at: new Date(), aggregation_excel_file_id };
    actor.collectivities = [...(actor.collectivities || []), newCollectivity];
    await actor.save();

    return res.status(200).send({ ok: true, data: actor });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.delete('/:id', passport.authenticate('admin', { session: false, failWithError: true }), async (req, res) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });

    const actor = await EconomicActor.findByIdAndDelete(req.params.id);
    if (!actor) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });

    // Supprimer les actions et indicator values de l'acteur
    await IndicatorValue.deleteMany({ economic_actor_id: req.params.id });
    await Action.deleteMany({ economic_actor_id: req.params.id });

    return res.status(200).send({ ok: true });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

module.exports = router;
