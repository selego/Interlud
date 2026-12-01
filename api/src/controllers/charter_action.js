const express = require('express');
const router = express.Router();
const passport = require('passport');
const CharterAction = require('../models/charter_action');
const ERROR_CODES = require('../utils/errorCodes');
const { capture } = require('../services/sentry');

// Ordre d'affichage : actions terminées, en cours, à réaliser, puis par nom
const STATUS_ORDER = ['completed', 'in_progress', 'upcoming'];

// Actions de charte : admin plateforme, ou collectivités dont l'utilisateur est membre approuvé (hors adhésion d'acteur économique,
// la charte est celle de la collectivité). Un compte acteur économique n'y a pas accès.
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
    const skip = Math.max(Math.floor(Number(req.body.offset)) || 0, 0);
    const total = await CharterAction.countDocuments(query);
    const data = await CharterAction.aggregate([
      { $match: query },
      { $addFields: { status_rank: { $indexOfArray: [STATUS_ORDER, '$status'] } } },
      { $sort: { status_rank: 1, name: 1, _id: 1 } },
      { $skip: skip },
      { $limit: limit },
      { $project: { status_rank: 0 } },
    ]).collation({ locale: 'fr' });
    return res.status(200).send({ ok: true, data, total });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

module.exports = router;
