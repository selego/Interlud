const express = require("express");
const router = express.Router();
const passport = require("passport");
const Log = require("../models/log");
const Action = require("../models/action");
const ERROR_CODES = require("../utils/errorCodes");
const { capture } = require("../services/sentry");
const { hasInvalidIds } = require("../utils/search");
const { canReadAction, memberCollectivityIds } = require("../utils/collectivityAccess");

router.get("/:id", passport.authenticate(["admin", "user"], { session: false, failWithError: true }), async (req, res) => {
  try {
    const log = await Log.findById(req.params.id);
    if (!log) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });

    return res.status(200).send({ ok: true, data: log });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post("/search", passport.authenticate(["admin", "user"], { session: false, failWithError: true }), async (req, res) => {
  try {
    if (hasInvalidIds(req.body, ["action_id"])) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    let query = {};

    if (req.body.model_name) { query.model_name = req.body.model_name; }
    if (req.body.action_id) { query.action_id = req.body.action_id; }
    if (req.body.name) { query.name = req.body.name; }
    if (req.body.field) { query.field = req.body.field; }
    if (req.body.operation) { query.operation = req.body.operation; }
    if (req.body.new_value) { query.new_value = req.body.new_value; }
    if (req.body.previous_value) { query.previous_value = req.body.previous_value; }
    if (req.body.date) { query.date = req.body.date; }

    // Hors admin plateforme : l'historique d'une action n'est lu que si l'action est lisible par l'utilisateur ;
    // sans action, la recherche est restreinte à ses collectivités (membre approuvé) ou, pour un acteur économique, à ses actions
    if (req.user.role !== "admin") {
      if (req.body.action_id) {
        const action = await Action.findById(req.body.action_id);
        if (!action) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
        if (!canReadAction(req.user, action)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
        // Fiche du catalogue : seuls les journaux des collectivités de l'utilisateur
        if (action.type === "global") query.collectivity_id = { $in: memberCollectivityIds(req.user) };
      } else if (req.user.role === "economic_actor") {
        const ownActions = await Action.find({ owner: "economic_actor", economic_actor_id: String(req.user.economic_actor_id) }, { _id: 1 });
        query.action_id = { $in: ownActions.map((a) => String(a._id)) };
      } else {
        query.collectivity_id = { $in: memberCollectivityIds(req.user) };
      }
    }
    const limit = req.body.limit || 50;
    const skip = req.body.offset || 0;
    const total = await Log.countDocuments(query);
    const data = await Log.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit);
    return res.status(200).send({ ok: true, data, total });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

module.exports = router;
