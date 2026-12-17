const express = require('express');
const router = express.Router();
const passport = require('passport');
const CharterAction = require('../models/charter_action');
const Action = require('../models/action');
const ERROR_CODES = require('../utils/errorCodes');
const { capture } = require('../services/sentry');
const { canCreateAction, isObjectId } = require('../utils/collectivityAccess');
const { DISPLAY_ORDER_STAGES, DISPLAY_COLLATION, REPORT_MODAL_WORKSHEET, isCyclo, findCoverage } = require('../utils/charterCoverage');

// Actions de charte : admin plateforme, ou collectivités dont l'utilisateur est membre approuvé (hors adhésion d'acteur économique,
// la charte est celle de la collectivité). Un compte acteur économique n'y a pas accès.
// covered_by : ligne de cyclologistique comprise dans l'action Report modal d'une autre ligne de la même charte.
// in_report_modal : ligne de cyclologistique rattachée à la fiche Report modal (mention affichée en permanence, créée ou non).
router.post('/search', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    if (req.body.collectivity_id !== undefined && typeof req.body.collectivity_id !== 'string') return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });

    const query = {};
    if (req.user.role !== 'admin') {
      const memberOf = req.user.role === 'economic_actor' ? [] : (req.user.collectivities || []).filter((c) => c.status === 'approved' && c.role !== 'economic_actor').map((c) => c.id);
      if (req.body.collectivity_id && !memberOf.includes(req.body.collectivity_id)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
      query.collectivity_id = { $in: memberOf };
    }
    if (req.body.collectivity_id) query.collectivity_id = req.body.collectivity_id;

    const limit = Math.min(Math.max(Math.floor(Number(req.body.limit)) || 50, 1), 500);
    const skip = Number.isSafeInteger(req.body.offset) ? Math.min(Math.max(req.body.offset, 0), 100000) : 0;
    const total = await CharterAction.countDocuments(query);
    const data = await CharterAction.aggregate([
      { $match: query },
      ...DISPLAY_ORDER_STAGES,
      { $skip: skip },
      { $limit: limit },
      { $project: { status_rank: 0 } },
    ]).collation(DISPLAY_COLLATION);
    const coverage = await findCoverage(data);
    const withMentions = (line) => ({
      ...line,
      ...(isCyclo(line) && line.excel_worksheetname === REPORT_MODAL_WORKSHEET ? { in_report_modal: true } : {}),
      ...(coverage.has(String(line._id)) ? { covered_by: coverage.get(String(line._id)) } : {}),
    });
    return res.status(200).send({ ok: true, data: data.map(withMentions), total });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

// Lien action de charte → action créée à partir d'elle : admin plateforme ou administrateur approuvé de la collectivité
// (mêmes droits que la création d'action), pour une action de la collectivité appartenant à cette même collectivité.
// Seul created_action_id est écrit, une seule fois. Une ligne non quantifiable ou comprise dans l'action d'une autre ligne ne peut pas être liée.
router.put('/:id', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    if (!isObjectId(req.params.id) || !isObjectId(req.body.created_action_id)) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });

    const charterAction = await CharterAction.findById(req.params.id);
    if (!charterAction) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    if (req.user.role === 'economic_actor' || !canCreateAction(req.user, charterAction.collectivity_id)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    if (charterAction.created_action_id) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    if (!charterAction.is_quantifiable) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    if ((await findCoverage([charterAction])).has(String(charterAction._id))) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });

    // Action introuvable ou hors de la collectivité : même réponse, sans indiquer laquelle
    const action = await Action.findById(req.body.created_action_id);
    if (!action || action.owner !== 'collectivity' || action.type === 'global' || action.type === 'config' || String(action.collectivity_id) !== charterAction.collectivity_id) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });

    // Écriture conditionnelle : deux liens simultanés ne s'écrasent pas
    const data = await CharterAction.findOneAndUpdate({ _id: charterAction._id, created_action_id: null }, { $set: { created_action_id: action._id.toString() } }, { new: true });
    if (!data) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    return res.status(200).send({ ok: true, data });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

module.exports = router;
