const express = require('express');
const router = express.Router();
const passport = require('passport');
const Notification = require('../models/notification');
const ERROR_CODES = require('../utils/errorCodes');
const { capture } = require('../services/sentry');
const { pickFields } = require('../utils');
const { isObjectId } = require('../utils/collectivityAccess');
const { hasInvalidIds } = require('../utils/search');

const NOTIFICATION_UPDATABLE_FIELDS = ['read_at'];

// Base fictive pour résoudre un lien : seule compte la vérification qu'il reste sur la même origine
const INTERNAL_BASE = 'http://interne.invalid';

// Caractères de contrôle (\x00-\x1f, \x7f), que le navigateur retire avant de résoudre un lien
const hasControlChar = (value) => Array.from(value).some((char) => char.charCodeAt(0) <= 0x1f || char.charCodeAt(0) === 0x7f);

// Lien d'une notification : chemin interne à l'application (« /… »), jamais une adresse externe ni « //hôte ».
// Les caractères de contrôle et les antislashs sont refusés, puis le lien résolu doit rester sur la même origine.
const isInternalPath = (value) => {
  if (typeof value !== 'string' || !value.startsWith('/') || value.includes('\\') || hasControlChar(value)) return false;
  try {
    const url = new URL(value, INTERNAL_BASE);
    return url.origin === INTERNAL_BASE && url.pathname.startsWith('/') && !url.pathname.startsWith('//');
  } catch {
    return false;
  }
};

// Une notification n'est visible et modifiable que par son destinataire (ou l'admin plateforme)
const isOwnNotification = (user, notification) => user.role === 'admin' || notification.user_id === user._id.toString();

router.get('/:id', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    const notification = await Notification.findById(req.params.id);
    if (!notification) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    if (!isOwnNotification(req.user, notification)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });

    return res.status(200).send({ ok: true, data: notification });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.put('/:id', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    const notification = await Notification.findById(req.params.id);
    if (!notification) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    if (!isOwnNotification(req.user, notification)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });

    // Seule la date de lecture se modifie : le texte et le lien restent ceux fixés à la création
    notification.set(pickFields(req.body, NOTIFICATION_UPDATABLE_FIELDS));
    await notification.save();
    return res.status(200).send({ ok: true, data: notification });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/search', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    if (hasInvalidIds(req.body, ['user_id'])) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    let query = {};

    if (req.body.user_id) query.user_id = req.body.user_id;
    // Hors admin plateforme, on ne lit que ses propres notifications
    if (req.user.role !== 'admin') query.user_id = req.user._id.toString();
    if (req.body.read_at) query.read_at = req.body.read_at;
    if (req.body.read_at === null) query.read_at = null;
    const limit = req.body.limit || 50;
    const skip = req.body.offset || 0;
    const total = await Notification.countDocuments(query);
    const data = await Notification.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit);
    return res.status(200).send({ ok: true, data, total });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

// Les notifications sont créées par le serveur ; seul l'admin plateforme peut en créer une à la main
router.post('/', passport.authenticate('admin', { session: false, failWithError: true }), async (req, res) => {
  try {
    if (typeof req.body.message !== 'string' || !req.body.message.trim() || !isObjectId(req.body.user_id)) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    if (req.body.redirect !== undefined && req.body.redirect !== null && req.body.redirect !== '' && !isInternalPath(req.body.redirect)) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    const notification = await Notification.create(pickFields(req.body, ['message', 'user_id', 'redirect']));

    return res.status(200).send({ ok: true, data: notification });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.delete('/:id', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    const notification = await Notification.findById(req.params.id);
    if (!notification) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
    if (!isOwnNotification(req.user, notification)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    await Notification.deleteOne({ _id: notification._id });

    return res.status(200).send({ ok: true });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

module.exports = router;
