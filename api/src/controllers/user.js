const express = require('express');
const mongoose = require('mongoose');
const passport = require('passport');
const jwt = require('jsonwebtoken');
const router = express.Router();
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const Collectivity = require('../models/collectivity');
const EconomicActor = require('../models/economic_actor');
const UserObject = require('../models/user');
const UserActionRightObject = require('../models/user_action_right');
const Log = require('../models/log');
const config = require('../config');
const { validatePassword, pickFields } = require('../utils');
const { BREVO_TEMPLATES } = require('../utils/constants');
const ERROR_CODES = require('../utils/errorCodes');
const { searchRegex, isInvalidSearch, hasInvalidIds } = require('../utils/search');
const { toSafeFileName } = require('../utils/fileName');
const Notification = require('../models/notification');

const brevo = require('../services/brevo');
const microsoftGraph = require('../services/microsoftGraph');
const joptimiz = require('../services/joptimiz');
const { capture } = require('../services/sentry');
const { renderEmail, escapeHtml, EMAIL_SENDER } = require('../services/emailTemplate');
const { loginDates } = require('../utils/firstLogin');

// Dates de connexion : posées uniquement à la connexion, jamais par une mise à jour de profil (même super admin)
const withoutLoginDates = ({ first_login_at, last_login_at, ...rest } = {}) => rest;

// Durée de session : 7 jours (audit SEC-10), identique pour le JWT et le cookie
const SESSION_DURATION_DAYS = 7;
const COOKIE_MAX_AGE = SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000;
const JWT_MAX_AGE = `${SESSION_DURATION_DAYS}d`;

// Hash factice (même coût que le modèle User) comparé quand l'e-mail est inconnu,
// pour que la connexion prenne le même temps que le compte existe ou non
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 10);

// Champs qu'un non-admin peut modifier sur son propre compte
const USER_UPDATABLE_FIELDS = ['name', 'email', 'notifications_email', 'notifications_push', 'rgpd_accepted_at'];
// Champs qu'un admin de collectivité peut modifier sur un membre de sa collectivité
const MEMBER_UPDATABLE_FIELDS = ['name', 'status', 'collectivities'];

// Acceptation des CGU : la date est toujours celle du serveur, jamais celle envoyée par le client
const stampRgpdAcceptance = (update) => {
  if (update && Object.prototype.hasOwnProperty.call(update, 'rgpd_accepted_at')) update.rgpd_accepted_at = new Date();
  return update;
};

// Modifications de PUT /user/:id autorisées pour un non-admin, ou null si refusé
const getUserUpdate = (reqUser, target, body) => {
  const adminIds = (reqUser.collectivities || []).filter((c) => c.role === 'admin' && c.status === 'approved').map((c) => String(c.id));
  const isSelf = reqUser._id.toString() === target._id.toString();
  if (!isSelf && target.role === 'admin') return null;
  if (!isSelf && !(target.collectivities || []).some((c) => adminIds.includes(String(c.id)))) return null;
  // Changer l'email d'un autre compte permettrait d'en prendre le contrôle via forgot_password
  if (!isSelf && body?.email !== undefined && String(body.email).trim().toLowerCase() !== target.email) return null;

  const update = pickFields(body, isSelf ? [...USER_UPDATABLE_FIELDS, 'collectivities'] : MEMBER_UPDATABLE_FIELDS);
  if (update.collectivities) {
    const kept = (target.collectivities || []).filter((c) => !adminIds.includes(String(c.id)));
    const updated = (Array.isArray(update.collectivities) ? update.collectivities : []).filter((c) => adminIds.includes(String(c?.id)));
    update.collectivities = [...kept, ...updated];
  }
  return stampRgpdAcceptance(update);
};

// Collectivités où l'utilisateur est approuvé (optionnellement avec un rôle donné)
const approvedCollectivityIds = (user, role) =>
  (user.collectivities || []).filter((c) => c?.id && c.status === 'approved' && (!role || c.role === role)).map((c) => String(c.id));

// Lecture d'un profil : soi-même, ou un membre d'une collectivité dont on est administrateur approuvé
const canReadUser = (reqUser, target) => {
  if (reqUser.role === 'admin') return true;
  if (reqUser._id.toString() === target._id.toString()) return true;
  // Un admin de collectivité ne lit jamais un admin de la plateforme, même rattaché à sa collectivité
  if (target.role === 'admin') return false;
  const adminIds = approvedCollectivityIds(reqUser, 'admin');
  return (target.collectivities || []).some((c) => c?.id && adminIds.includes(String(c.id)));
};

// Recherche par un non-admin : limitée aux collectivités dont il est administrateur approuvé, ou à son acteur économique
const canSearchUsers = (reqUser, body = {}) => {
  if (reqUser.role === 'admin') return true;
  if (typeof body.collectivity_id === 'string' && approvedCollectivityIds(reqUser, 'admin').includes(body.collectivity_id)) return true;
  return reqUser.role === 'economic_actor' && typeof body.economic_actor_id === 'string' && !!reqUser.economic_actor_id && body.economic_actor_id === String(reqUser.economic_actor_id);
};

// Invitation : admin plateforme, admin approuvé de la collectivité, ou membre de l'acteur économique
const canInvite = (reqUser, { economicActor, collectivity }) => {
  if (reqUser.role === 'admin') return true;
  if (economicActor) return reqUser.role === 'economic_actor' && String(reqUser.economic_actor_id) === String(economicActor._id);
  return approvedCollectivityIds(reqUser, 'admin').includes(String(collectivity._id));
};

// Rôle d'un utilisateur dont l'accès à une collectivité est ouvert : le premier en devient administrateur.
// Les super admins et les acteurs économiques ne sont jamais promus. Un super admin membre ou un compte désactivé
// (dont les comptes anonymisés) ne compte pas comme administrateur.
// À appeler avant d'enregistrer l'adhésion : l'utilisateur concerné ne peut alors pas être compté lui-même.
const openedAccessRole = async (accountRole, collectivityId) => {
  if (accountRole !== 'user') return 'user';
  const admins = await UserObject.find({ role: { $ne: 'admin' }, status: { $ne: 'inactive' }, collectivities: { $elemMatch: { id: String(collectivityId), role: 'admin', status: 'approved' } } });
  return admins.length ? 'user' : 'admin';
};

// Mail à l'utilisateur dont la demande d'accès vient d'être approuvée ; un échec n'annule pas l'approbation
async function sendAccessOpenedEmail(user, collectivityName) {
  try {
    if (user.status === 'inactive') return;
    const { html, text } = renderEmail({
      title: 'Votre accès est ouvert',
      preheader: `Votre demande d'accès à ${collectivityName} a été acceptée.`,
      greetingName: user.name,
      paragraphs: [
        `Votre demande d'accès à la collectivité <strong>${escapeHtml(collectivityName)}</strong> a été acceptée : votre accès est désormais ouvert sur la plateforme <strong>Evalud</strong>, du programme <strong>InTerLUD+</strong>.`,
        'Vous pouvez dès maintenant vous connecter pour suivre et renseigner les actions de votre collectivité.',
      ],
      ctaUrl: config.APP_URL,
      ctaLabel: 'Se connecter à Evalud',
      footerReason: "Vous recevez ce message car vous avez demandé l'accès à une collectivité sur la plateforme Evalud.",
    });
    await brevo.sendEmail(html, {
      subject: `Votre accès à ${collectivityName} est ouvert sur Evalud`,
      sender: EMAIL_SENDER,
      to: [{ email: user.email }],
      textContent: text,
      tags: ['acces-ouvert'],
    });
  } catch (error) {
    capture(error);
  }
}

// Alerte des administrateurs de la plateforme à chaque demande d'accès (ou accès immédiat) à une collectivité.
// Si ADMIN_ALERT_RECIPIENTS est défini, l'alerte part uniquement à ces adresses (plus aux admins).
// Jamais à l'auteur de la demande, aux comptes désactivés, ni à ceux déjà prévenus (excludeIds / excludeEmails) ;
// un échec pour un destinataire n'empêche ni les suivants ni la demande. Ne rejette jamais.
async function alertPlatformAdmins(user, collectivity, { joined = false, organizationName, excludeIds = [], excludeEmails = [] } = {}) {
  try {
    const who = `<strong>${escapeHtml(user.name || user.email)}</strong>${organizationName ? ` (${escapeHtml(organizationName)})` : ''}`;
    let recipients;
    if (config.ADMIN_ALERT_RECIPIENTS.length) {
      // Liste fixe (config) à la place des admins : jamais à l'auteur ni à une adresse déjà prévenue, une alerte par adresse
      const seen = [user.email, ...excludeEmails].filter(Boolean).map((email) => email.toLowerCase());
      recipients = [];
      for (const email of config.ADMIN_ALERT_RECIPIENTS) {
        if (seen.includes(email.toLowerCase())) continue;
        seen.push(email.toLowerCase());
        recipients.push({ email });
      }
    } else {
      const admins = await UserObject.find({ role: 'admin' });
      recipients = admins.filter((admin) => {
        if (String(admin._id) === String(user._id) || excludeIds.includes(String(admin._id))) return false;
        return admin.email && admin.notifications_email !== false && admin.status !== 'inactive';
      });
    }
    for (const admin of recipients) {
      const { html, text } = renderEmail({
        title: joined ? 'Nouvel inscrit' : "Nouvelle demande d'accès",
        preheader: joined ? `Nouvel inscrit sur ${collectivity.name}.` : `Nouvelle demande d'accès à ${collectivity.name}.`,
        greetingName: admin.name,
        paragraphs: joined
          ? [`${who} a rejoint la collectivité <strong>${escapeHtml(collectivity.name)}</strong> sur la plateforme <strong>Evalud</strong>.`]
          : [
              `${who} a demandé à rejoindre la collectivité <strong>${escapeHtml(collectivity.name)}</strong> sur la plateforme <strong>Evalud</strong>.`,
              'La demande est en attente de validation par les administrateurs de la collectivité.',
            ],
        ctaUrl: `${config.APP_URL}/collectivity?collectivityId=${collectivity._id}`,
        ctaLabel: 'Voir la collectivité',
        footerReason: config.ADMIN_ALERT_RECIPIENTS.length
          ? "Vous recevez ce message car votre adresse est inscrite pour recevoir les alertes d'accès de la plateforme Evalud."
          : 'Vous recevez ce message car vous êtes administrateur de la plateforme Evalud ; vous pouvez désactiver ces notifications dans vos paramètres.',
      });
      await brevo
        .sendEmail(html, {
          subject: joined ? `Nouvel inscrit sur ${collectivity.name} (Evalud)` : `Nouvelle demande d'accès à ${collectivity.name} (Evalud)`,
          sender: EMAIL_SENDER,
          to: [{ email: admin.email }],
          textContent: text,
          tags: ['alerte-admins-plateforme'],
        })
        .catch(capture);
    }
  } catch (error) {
    capture(error);
  }
}

const cookieOptions = () => {
  if (config.ENVIRONMENT === 'development') {
    return { maxAge: COOKIE_MAX_AGE, httpOnly: true, secure: false, sameSite: 'Lax' };
  } else {
    return {
      maxAge: COOKIE_MAX_AGE,
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
    };
  }
};

const joptimizStateCookieOptions = () => ({ httpOnly: true, secure: config.ENVIRONMENT !== 'development', sameSite: 'lax' });

router.post('/signin', async (req, res) => {
  let { password, email } = req.body || {};
  email = typeof email === 'string' ? email.trim().toLowerCase() : '';

  if (!email || typeof password !== 'string' || !password) return res.status(400).send({ ok: false, code: ERROR_CODES.EMAIL_AND_PASSWORD_REQUIRED });

  try {
    const user = await UserObject.findOne({ email });
    if (!user) {
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
      return res.status(401).send({ ok: false, code: ERROR_CODES.EMAIL_OR_PASSWORD_INVALID });
    }

    // Compte sans mot de passe (SSO, invitation non acceptée) : bcrypt rejetterait tout de suite un hash vide,
    // ce qui révélerait le compte par le temps de réponse. On compare donc contre le hash factice.
    let match = false;
    if (user.password) match = await user.comparePassword(password);
    else await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
    // En développement, connexion possible sans le bon mot de passe, sauf pour un compte désactivé :
    // le statut inactif n'est signalé qu'après un mot de passe réellement correct.
    const devBypass = config.ENVIRONMENT === 'development' && user.status !== 'inactive';
    if (!match && !devBypass) return res.status(401).send({ ok: false, code: ERROR_CODES.EMAIL_OR_PASSWORD_INVALID });
    if (user.status === 'inactive') return res.status(403).send({ ok: false, code: ERROR_CODES.ACCOUNT_INACTIVE });

    const userActionRights = await UserActionRightObject.find({ user_id: user._id });

    const approvedCollectivities = user.collectivities?.filter((c) => c.status === 'approved') || [];
    let collectivity = await Collectivity.findById(approvedCollectivities[0]?.id);
    if (user.role === 'admin') collectivity = await Collectivity.findOne();

    let economicActor = null;
    if (user.role === 'economic_actor') economicActor = await EconomicActor.findById(user.economic_actor_id);

    user.set(loginDates(user));
    await user.save();

    const token = jwt.sign({ _id: user._id }, config.SECRET, { expiresIn: JWT_MAX_AGE });
    res.cookie('jwt', token, cookieOptions());

    return res.status(200).send({ ok: true, token, user, userActionRights, collectivity, economicActor });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/signup', async (req, res) => {
  let { password, email, economic_actor_name, role, name, rgpd_accepted } = req.body;
  email = typeof email === 'string' ? email.trim().toLowerCase() : '';
  economic_actor_name = typeof economic_actor_name === 'string' ? economic_actor_name.trim() : '';

  try {
    if (!email || typeof password !== 'string' || !password) return res.status(400).send({ ok: false, code: ERROR_CODES.EMAIL_AND_PASSWORD_REQUIRED });
    // Acteur économique : le nom de la structure est obligatoire (il crée l'organisation)
    if (role === 'economic_actor' && (!economic_actor_name || economic_actor_name.length > 100)) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    if (name !== undefined && typeof name !== 'string') return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });

    const existingUser = await UserObject.findOne({ email });
    if (existingUser) return res.status(409).send({ ok: false, code: ERROR_CODES.USER_ALREADY_REGISTERED });

    if (!validatePassword(password)) return res.status(400).send({ ok: false, user: null, code: ERROR_CODES.PASSWORDS_NOT_MATCH });

    let payload = { password, email, role: 'user', name };
    // CGU acceptées via la case du formulaire d'inscription : évite de réafficher la modale juste après
    if (rgpd_accepted === true) payload.rgpd_accepted_at = new Date();
    let economic_actor = null;
    if (role === 'economic_actor') {
      economic_actor = await EconomicActor.create({ name: economic_actor_name });
      payload.economic_actor_id = economic_actor._id;
      payload.economic_actor_name = economic_actor.name;
      payload.role = 'economic_actor';
    }

    let user;
    try {
      user = await UserObject.create(payload);
    } catch (error) {
      // Compte non créé : on ne laisse pas une organisation sans membre
      if (economic_actor) await EconomicActor.deleteOne({ _id: economic_actor._id }).catch(capture);
      throw error;
    }
    const token = jwt.sign({ _id: user._id }, config.SECRET, { expiresIn: JWT_MAX_AGE });
    res.cookie('jwt', token, cookieOptions());

    return res.status(200).send({ user, token, ok: true });
  } catch (error) {
    if (error.code === 11000) return res.status(409).send({ ok: false, code: ERROR_CODES.USER_ALREADY_REGISTERED });
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/logout', async (_, res) => {
  try {
    // Sans maxAge : sinon Express 4 recalcule une expiration future et le cookie n'est pas effacé.
    const { maxAge, ...clearOptions } = cookieOptions();
    res.clearCookie('jwt', clearOptions);
    return res.status(200).send({ ok: true });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.get('/sso/joptimiz', async (req, res) => {
  try {
    const { code, state } = req.query;

    if (!code) {
      const newState = crypto.randomBytes(16).toString('hex');
      res.cookie('joptimiz_state', newState, { maxAge: 600000, ...joptimizStateCookieOptions() });
      return res.redirect(joptimiz.getAuthorizationUrl(newState));
    }

    if (!state || state !== req.cookies.joptimiz_state) return res.redirect(`${config.APP_URL}/auth?sso_error=${encodeURIComponent(ERROR_CODES.UNAUTHORIZED)}`);
    res.clearCookie('joptimiz_state', joptimizStateCookieOptions());

    const tokenData = await joptimiz.exchangeCode(code);
    if (!tokenData.access_token) return res.redirect(`${config.APP_URL}/auth?sso_error=${encodeURIComponent(ERROR_CODES.UNAUTHORIZED)}`);

    const userinfo = await joptimiz.getUserInfo(tokenData.access_token);
    const email = (userinfo.email || '').trim();
    if (!email) return res.redirect(`${config.APP_URL}/auth?sso_error=${encodeURIComponent(ERROR_CODES.UNAUTHORIZED)}`);

    let user = await UserObject.findOne({ email });
    if (!user) user = await UserObject.findOne({ email: email.toLowerCase() });
    if (!user) {
      user = await UserObject.create({
        email: email.toLowerCase(),
        name: userinfo.name || `${userinfo.firstname || userinfo.given_name || ''} ${userinfo.lastname || userinfo.family_name || ''}`.trim(),
        role: 'user',
      });
    }
    if (user.status === 'inactive') return res.redirect(`${config.APP_URL}/auth?sso_error=${encodeURIComponent(ERROR_CODES.ACCOUNT_INACTIVE)}`);

    user.set(loginDates(user));
    await user.save();

    const token = jwt.sign({ _id: user._id }, config.SECRET, { expiresIn: JWT_MAX_AGE });
    res.cookie('jwt', token, cookieOptions());

    return res.redirect(config.APP_URL);
  } catch (error) {
    capture(error);
    return res.redirect(`${config.APP_URL}/auth?sso_error=${encodeURIComponent(ERROR_CODES.SERVER_ERROR)}`);
  }
});

router.get('/signin_token', passport.authenticate(['user', 'admin'], { session: false }), async (req, res) => {
  try {
    const { user } = req;
    user.set(loginDates(user));
    await user.save();

    const token = jwt.sign({ _id: user._id }, config.SECRET, { expiresIn: JWT_MAX_AGE });
    res.cookie('jwt', token, cookieOptions());

    return res.status(200).send({ user, token, userActionRights: await UserActionRightObject.find({ user_id: user._id }), ok: true });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/forgot_password', async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const obj = email ? await UserObject.findOne({ email }) : null;

    // Même réponse, envoyée tout de suite, que le compte existe ou non (pas d'énumération des comptes).
    // L'écriture du jeton et l'envoi du mail se font après : leur durée et leurs erreurs ne doivent rien révéler.
    res.status(200).send({ ok: true });
    if (!obj) return;

    const token = await crypto.randomBytes(20).toString('hex');
    obj.set({ password_reset_token: token, password_reset_expires: Date.now() + 7200000 }); //2h
    await obj.save();

    const { html, text } = renderEmail({
      title: 'Réinitialisation de votre mot de passe',
      preheader: 'Ce lien pour définir un nouveau mot de passe est valable pendant 2 heures.',
      greetingName: obj.name,
      paragraphs: ['Vous avez demandé la réinitialisation de votre mot de passe. Cliquez sur le bouton ci-dessous pour en définir un nouveau :'],
      ctaUrl: `${config.APP_URL}/auth/reset?token=${token}`,
      ctaLabel: 'Réinitialiser mon mot de passe',
      notes: ['Ce lien est valable pendant 2 heures.', "Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet e-mail."],
      withSignature: false,
      footerReason: 'Vous recevez ce message car une réinitialisation du mot de passe de votre compte Evalud a été demandée.',
    });
    await brevo.sendEmail(html, {
      subject: 'Réinitialisation de votre mot de passe',
      sender: EMAIL_SENDER,
      to: [{ email: obj.email }],
      textContent: text,
      tags: ['mot-de-passe-oublie'],
    });
  } catch (error) {
    capture(error);
    if (!res.headersSent) return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/forgot_password_reset', async (req, res) => {
  try {
    const obj = await UserObject.findOne({
      password_reset_token: req.body.token,
      password_reset_expires: { $gt: new Date() },
    });

    if (!obj) return res.status(400).send({ ok: false, code: ERROR_CODES.PASSWORD_TOKEN_EXPIRED_OR_INVALID });

    if (!validatePassword(req.body.password)) return res.status(400).send({ ok: false, code: ERROR_CODES.PASSWORD_NOT_VALIDATED });

    obj.password = req.body.password;
    obj.password_reset_token = '';
    obj.password_reset_expires = undefined;
    await obj.save();
    return res.status(200).send({ ok: true });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/reset_password', passport.authenticate('user', { session: false }), async (req, res) => {
  try {
    const match = await req.user.comparePassword(req.body.password);
    if (!match) {
      return res.status(401).send({ ok: false, code: ERROR_CODES.PASSWORD_INVALID });
    }
    if (req.body.newPassword !== req.body.verifyPassword) {
      return res.status(422).send({ ok: false, code: ERROR_CODES.PASSWORDS_DO_NOT_MATCH });
    }
    if (!validatePassword(req.body.newPassword)) {
      return res.status(400).send({ ok: false, code: ERROR_CODES.PASSWORD_NOT_VALIDATED });
    }
    const obj = await UserObject.findById(req.user._id);

    obj.set({ password: req.body.newPassword });
    await obj.save();
    return res.status(200).send({ ok: true, user: obj });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

// Historique d'un utilisateur (super admin) : dates de compte et de connexion, puis ses modifications de données, les plus récentes d'abord
const HISTORY_PAGE_SIZE = 20;
router.get('/:id/history', passport.authenticate('admin', { session: false }), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).send({ ok: false, code: ERROR_CODES.USER_NOT_EXISTS });
    const user = await UserObject.findById(req.params.id);
    if (!user) return res.status(404).send({ ok: false, code: ERROR_CODES.USER_NOT_EXISTS });

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const query = { user_id: String(user._id) };
    const total = await Log.countDocuments(query);
    const logs = await Log.find(query)
      .sort({ date: -1, _id: -1 })
      .skip((page - 1) * HISTORY_PAGE_SIZE)
      .limit(HISTORY_PAGE_SIZE);

    return res.status(200).send({
      ok: true,
      data: {
        dates: {
          created_at: user.createdAt,
          invitation_sent_at: user.invitation_sent_at,
          invitation_accepted_at: user.invitation_accepted_at,
          first_login_at: user.first_login_at,
          last_login_at: user.last_login_at,
          status: user.status,
        },
        logs,
        total,
        page,
        per_page: HISTORY_PAGE_SIZE,
      },
    });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.get('/:id', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    const data = await UserObject.findOne({ _id: req.params.id });
    if (!data) return res.status(404).send({ ok: false, code: ERROR_CODES.USER_NOT_EXISTS });
    if (!canReadUser(req.user, data)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    return res.status(200).send({ ok: true, data });
  } catch (error) {
    capture(error);
    res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/search', passport.authenticate(['admin', 'user'], { session: false }), async (req, res) => {
  try {
    if (!canSearchUsers(req.user, req.body || {})) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    if (hasInvalidIds(req.body, ['collectivity_id', 'economic_actor_id'])) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    const { search, sort, per_page, page } = req.body || {};
    let query = {};

    if (req.body.collectivity_id) query = { ...query, collectivities: { $elemMatch: { id: req.body.collectivity_id } } };
    if (req.body.economic_actor_id) query = { ...query, economic_actor_id: req.body.economic_actor_id };
    if (req.body.role) query = { ...query, role: req.body.role };
    // Un non-admin ne voit jamais les admins de la plateforme (comme pour GET /user/:id)
    if (req.user.role !== 'admin') query = { ...query, role: typeof req.body.role === 'string' ? { $eq: req.body.role, $ne: 'admin' } : { $ne: 'admin' } };

    if (isInvalidSearch(search)) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    if (search) {
      query = {
        ...query,
        $or: [{ name: searchRegex(search) }, { email: searchRegex(search) }],
      };
    }

    // Liste fermée des champs de tri : les autres (mot de passe, jetons…) sont ignorés
    const USER_SORT_FIELDS = ['name', 'email', 'role', 'status', 'createdAt', 'updatedAt', 'last_login_at'];
    const safeSort = {};
    if (sort && typeof sort === 'object' && !Array.isArray(sort)) {
      for (const [field, order] of Object.entries(sort)) {
        if (USER_SORT_FIELDS.includes(field)) safeSort[field] = [-1, '-1', 'desc', 'descending'].includes(order) ? -1 : 1;
      }
    }

    const no_of_docs_each_page = per_page || 200;
    const current_page_number = page - 1 || 0;

    const users = await UserObject.find(query)
      .skip(no_of_docs_each_page * current_page_number)
      .limit(no_of_docs_each_page)
      .sort(safeSort);

    const total = await UserObject.countDocuments(query);

    return res.status(200).send({ ok: true, data: users, total: total });
  } catch (error) {
    capture(error);
    res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/', passport.authenticate(['admin'], { session: false }), async (req, res) => {
  try {
    const { password, role, economic_actor_name, email } = req.body;
    const existingUser = await UserObject.findOne({ email });
    if (existingUser) return res.status(409).send({ ok: false, code: ERROR_CODES.USER_ALREADY_REGISTERED });
    if (!validatePassword(password)) return res.status(400).send({ ok: false, user: null, code: ERROR_CODES.PASSWORD_NOT_VALIDATED });

    let payload = { ...req.body };

    // Si c'est un acteur économique, créer l'entité EconomicActor
    if (role === 'economic_actor' && economic_actor_name) {
      const economic_actor = await EconomicActor.create({ name: economic_actor_name });
      payload.economic_actor_id = economic_actor._id;
      payload.economic_actor_name = economic_actor.name;
    }

    const user = await UserObject.create(payload);

    return res.status(200).send({ data: user, ok: true });
  } catch (error) {
    if (error.code === 11000) return res.status(409).send({ ok: false, code: ERROR_CODES.USER_ALREADY_REGISTERED });
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

//@check
router.put('/:id', passport.authenticate(['admin', 'user'], { session: false }), async (req, res) => {
  try {
    const user = await UserObject.findById(req.params.id);
    if (!user) return res.status(404).send({ ok: false, code: ERROR_CODES.USER_NOT_EXISTS });
    const update = req.user.role === 'admin' ? withoutLoginDates(req.body) : getUserUpdate(req.user, user, req.body);
    if (!update) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    const pendingIds = (user.collectivities || []).filter((c) => c?.status === 'pending').map((c) => String(c.id));
    user.set(update);

    // Demandes passées de « en attente » à « approuvée » : le premier utilisateur devient administrateur de la collectivité,
    // et l'utilisateur est prévenu que son accès est ouvert (après la réponse)
    const opened = (user.collectivities || []).filter((c) => c?.status === 'approved' && pendingIds.includes(String(c.id)));
    for (const entry of opened) {
      if (entry.role === 'user') entry.role = await openedAccessRole(user.role, entry.id);
    }
    await user.save();

    res.status(200).send({ ok: true, data: user });
    (async () => {
      for (const entry of opened) {
        const collectivity = mongoose.isValidObjectId(entry.id) ? await Collectivity.findById(entry.id).catch(capture) : null;
        await sendAccessOpenedEmail(user, collectivity?.name || entry.name || 'votre collectivité');
      }
    })().catch(capture);
  } catch (error) {
    if (error.code === 11000) return res.status(409).send({ ok: false, code: ERROR_CODES.USER_ALREADY_REGISTERED });
    capture(error);
    res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.put('/', passport.authenticate(['admin', 'user'], { session: false }), async (req, res) => {
  try {
    const data = await UserObject.findByIdAndUpdate(req.user._id, req.user.role === 'admin' ? withoutLoginDates(req.body) : stampRgpdAcceptance(pickFields(req.body, USER_UPDATABLE_FIELDS)), { new: true, runValidators: true });
    res.status(200).send({ ok: true, data });
  } catch (error) {
    if (error.code === 11000) return res.status(409).send({ ok: false, code: ERROR_CODES.USER_ALREADY_REGISTERED });
    capture(error);
    res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.delete('/:id', passport.authenticate('admin', { session: false }), async (req, res) => {
  try {
    await UserObject.findOneAndRemove({ _id: req.params.id });
    res.status(200).send({ ok: true });
  } catch (error) {
    capture(error);
    res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/reset_password/:id', passport.authenticate(['admin', 'user'], { session: false }), async (req, res) => {
  try {
    if (req.user.role !== 'admin' && req.user._id.toString() !== req.params.id) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    if (req.body.newPassword !== req.body.verifyPassword) return res.status(422).send({ ok: false, code: ERROR_CODES.PASSWORDS_DO_NOT_MATCH });
    if (!validatePassword(req.body.newPassword)) return res.status(400).send({ ok: false, code: ERROR_CODES.PASSWORD_NOT_VALIDATED });
    const obj = await UserObject.findById(req.params.id);
    if (!obj) return res.status(404).send({ ok: false, code: ERROR_CODES.USER_NOT_EXISTS });
    obj.set({ password: req.body.newPassword });
    await obj.save();
    return res.status(200).send({ ok: true, user: obj });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/invite', passport.authenticate(['admin', 'user'], { session: false }), async (req, res) => {
  try {
    const body = req.body || {};
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });

    // L'acteur économique ou la collectivité sont relus en base : jamais de nom ni de rattachement venant du corps
    const economicActorId = body.economic_actor?._id;
    const collectivityId = body.collectivity?._id;
    const targetId = economicActorId || collectivityId;
    if (typeof targetId !== 'string' || !mongoose.isValidObjectId(targetId)) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    const economicActor = economicActorId ? await EconomicActor.findById(economicActorId) : null;
    const collectivity = economicActorId ? null : await Collectivity.findById(collectivityId);
    if (!economicActor && !collectivity) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });
    if (!canInvite(req.user, { economicActor, collectivity })) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });

    const obj = economicActor
      ? { email, economic_actor: { _id: String(economicActor._id), name: economicActor.name, collectivities: economicActor.collectivities || [] } }
      : { email, collectivity: { _id: String(collectivity._id), name: collectivity.name } };
    const exist = await UserObject.findOne({ email });

    if (obj.economic_actor) {
      if (exist) {
        if (exist.economic_actor_id === obj.economic_actor._id) {
          return res.status(409).send({ ok: false, code: ERROR_CODES.ALREADY_MEMBER });
        }
        // Hors admin plateforme, on ne rattache pas un compte d'agent de collectivité ou d'un autre acteur économique
        if (req.user.role !== 'admin' && (exist.role !== 'economic_actor' || exist.economic_actor_id)) {
          return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
        }

        exist.economic_actor_id = obj.economic_actor._id;
        exist.economic_actor_name = obj.economic_actor.name;
        if (exist.role !== 'admin') exist.role = 'economic_actor';
        for (const col of obj.economic_actor.collectivities || []) {
          if (!exist.collectivities?.some((c) => c.id === col.id)) {
            exist.collectivities.push({ id: col.id, name: col.name, role: 'economic_actor', status: 'approved' });
          }
        }
        await exist.save();

        const { html, text } = renderEmail({
          title: 'Nouvelle organisation',
          preheader: `Vous avez été ajouté à l'organisation ${obj.economic_actor.name}.`,
          greetingName: exist.name,
          paragraphs: [`Vous avez été ajouté à l'organisation <strong>${escapeHtml(obj.economic_actor.name)}</strong> sur la plateforme <strong>Evalud</strong>.`],
          ctaUrl: config.APP_URL,
          ctaLabel: 'Accéder à la plateforme',
          footerReason: 'Vous recevez ce message car vous avez été ajouté à une organisation sur la plateforme Evalud.',
        });
        await brevo.sendEmail(html, {
          subject: `Vous avez été ajouté à ${obj.economic_actor.name} sur Evalud`,
          sender: EMAIL_SENDER,
          to: [{ email: exist.email }],
          textContent: text,
          tags: ['ajout-organisation'],
        });

        return res.status(200).send({ ok: true });
      }

      obj.created_at = new Date();

      const token = crypto.randomBytes(32).toString('hex');
      const expires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 365); // 1 an
      obj.invitation_token = token;
      obj.invitation_token_expires = expires;
      obj.invitation_sent_at = new Date();
      obj.role = 'economic_actor';
      obj.economic_actor_id = obj.economic_actor._id;
      obj.economic_actor_name = obj.economic_actor.name;
      obj.collectivities = (obj.economic_actor.collectivities || []).map((col) => ({
        id: col.id,
        name: col.name,
        role: 'economic_actor',
        status: 'approved',
      }));

      let cta = `${config.APP_URL}/auth/invite?token=${token}`;

      const { html, text } = renderEmail({
        title: 'Invitation à rejoindre votre organisation',
        preheader: `Vous avez été invité à rejoindre ${obj.economic_actor.name} sur Evalud.`,
        paragraphs: [
          `Vous avez été invité à rejoindre <strong>${escapeHtml(obj.economic_actor.name)}</strong> sur la plateforme <strong>Evalud</strong>.`,
          'Evalud est une plateforme collaborative qui vous permet de piloter et suivre vos actions territoriales en faveur de la transition écologique et économique.',
        ],
        ctaUrl: cta,
        ctaLabel: "Accepter l'invitation",
        afterParagraphs: ['Une question ? Notre équipe est à votre disposition pour vous accompagner.'],
        withLogo: true,
        footerReason: 'Vous recevez ce message car votre adresse a été invitée à rejoindre une organisation sur la plateforme Evalud.',
      });
      await brevo.sendEmail(html, {
        subject: `Invitation à rejoindre Evalud, du Programme InTerLUD+`,
        sender: EMAIL_SENDER,
        to: [{ email: obj.email }],
        textContent: text,
        tags: ['invitation-organisation'],
      });

      await UserObject.create(
        pickFields(obj, ['email', 'created_at', 'invitation_token', 'invitation_token_expires', 'invitation_sent_at', 'role', 'economic_actor_id', 'economic_actor_name', 'collectivities']),
      );
      return res.status(200).send({ ok: true });
    }

    if (exist) {
      if (exist.collectivities?.some((c) => c.id === obj.collectivity._id)) {
        return res.status(409).send({ ok: false, code: ERROR_CODES.ALREADY_MEMBER });
      }

      exist.collectivities.push({
        id: obj.collectivity._id,
        name: obj.collectivity.name,
        role: await openedAccessRole(exist.role, obj.collectivity._id),
        status: 'approved',
      });
      await exist.save();

      const { html, text } = renderEmail({
        title: 'Nouvelle collectivité',
        preheader: `Vous avez été ajouté à la collectivité ${obj.collectivity.name}.`,
        greetingName: exist.name,
        paragraphs: [`Vous avez été ajouté à la collectivité <strong>${escapeHtml(obj.collectivity.name)}</strong> sur la plateforme <strong>Evalud</strong>.`],
        ctaUrl: config.APP_URL,
        ctaLabel: 'Accéder à la plateforme',
        footerReason: 'Vous recevez ce message car vous avez été ajouté à une collectivité sur la plateforme Evalud.',
      });
      await brevo.sendEmail(html, {
        subject: `Vous avez été ajouté à ${obj.collectivity.name} sur Evalud`,
        sender: EMAIL_SENDER,
        to: [{ email: exist.email }],
        textContent: text,
        tags: ['ajout-collectivite'],
      });

      return res.status(200).send({ ok: true });
    }

    obj.created_at = new Date();

    const token = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 365); // 1 an
    obj.invitation_token = token;
    obj.invitation_token_expires = expires;
    obj.invitation_sent_at = new Date();
    obj.collectivities = [
      {
        id: obj.collectivity._id,
        name: obj.collectivity.name,
        role: await openedAccessRole('user', obj.collectivity._id),
        status: 'approved',
      },
    ];

    let cta = `${config.APP_URL}/auth/invite?token=${token}`;

    const { html, text } = renderEmail({
      title: 'Invitation à rejoindre votre collectivité',
      preheader: `Vous avez été invité à rejoindre ${obj.collectivity.name} sur Evalud.`,
      paragraphs: [
        `Vous avez été invité à rejoindre <strong>${escapeHtml(obj.collectivity.name)}</strong> sur la plateforme <strong>Evalud</strong>.`,
        'Evalud est une plateforme collaborative qui vous permet de piloter et suivre vos actions territoriales en faveur de la transition écologique et économique.',
      ],
      ctaUrl: cta,
      ctaLabel: "Accepter l'invitation",
      afterParagraphs: ['Une question ? Notre équipe est à votre disposition pour vous accompagner.'],
      withLogo: true,
      footerReason: 'Vous recevez ce message car votre adresse a été invitée à rejoindre une collectivité sur la plateforme Evalud.',
    });
    await brevo.sendEmail(html, {
      subject: `Invitation à rejoindre Evalud, du Programme InTerLUD+`,
      sender: EMAIL_SENDER,
      to: [{ email: obj.email }],
      textContent: text,
      tags: ['invitation-collectivite'],
    });

    await UserObject.create(pickFields(obj, ['email', 'created_at', 'invitation_token', 'invitation_token_expires', 'invitation_sent_at', 'collectivities']));
    return res.status(200).send({ ok: true });
  } catch (error) {
    console.log('ERROR', error);
    if (error.code === 11000) return res.status(409).send({ ok: false, code: ERROR_CODES.USER_ALREADY_REGISTERED });
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/send-invite/:id', passport.authenticate(['admin'], { session: false }), async (req, res) => {
  try {
    const user = await UserObject.findById(req.params.id);
    if (!user) return res.status(404).send({ ok: false, code: ERROR_CODES.USER_NOT_FOUND });

    const token = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 365); // 1 an

    user.invitation_token = token;
    user.invitation_token_expires = expires;
    user.invitation_sent_at = new Date();
    await user.save();

    const collectivityName = user.collectivities?.[0]?.name || 'Evalud';
    let cta = `${config.APP_URL}/auth/invite?token=${token}`;

    const { html, text } = renderEmail({
      title: 'Invitation à rejoindre votre collectivité',
      preheader: `Vous avez été invité à rejoindre ${collectivityName}.`,
      greetingName: user.name,
      paragraphs: [
        `Vous avez été invité à rejoindre <strong>${escapeHtml(collectivityName)}</strong>`,
        'Evalud est une plateforme collaborative qui vous permet de piloter et suivre vos actions territoriales en faveur de la transition écologique et économique.',
      ],
      ctaUrl: cta,
      ctaLabel: "Accepter l'invitation",
      afterParagraphs: ['Une question ? Notre équipe est à votre disposition pour vous accompagner.'],
      withLogo: true,
      footerReason: 'Vous recevez ce message car votre adresse a été invitée à rejoindre la plateforme Evalud.',
    });
    await brevo.sendEmail(html, {
      subject: `Invitation à rejoindre Evalud, du Programme InTerLUD+`,
      sender: EMAIL_SENDER,
      to: [{ email: user.email }],
      textContent: text,
      tags: ['renvoi-invitation'],
    });

    return res.status(200).send({ ok: true, data: user });
  } catch (error) {
    console.log('ERROR', error);
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/check-invitation-token', async (req, res) => {
  try {
    const { invitation_token } = req.body || {};
    // Jeton vide ou nul : correspondrait à tous les comptes sans invitation en cours
    if (typeof invitation_token !== 'string' || !invitation_token.trim()) return res.status(404).send({ ok: false, code: ERROR_CODES.USER_NOT_FOUND });
    const user = await UserObject.findOne({ invitation_token });
    if (!user) return res.status(404).send({ ok: false, code: ERROR_CODES.USER_NOT_FOUND });
    // if (new Date(user.invitation_token_expires) < new Date()) return res.status(400).send({ ok: false, code: ERROR_CODES.INVITATION_TOKEN_EXPIRED });
    // Route publique : seuls l'e-mail et le nom servent à l'écran d'invitation
    return res.status(200).send({ ok: true, user: { email: user.email, name: user.name } });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/invite-accepted', async (req, res) => {
  try {
    const { email, password, name, invitation_token, rgpd_accepted } = req.body || {};
    // Jeton vide ou nul : correspondrait à tous les comptes sans invitation en cours
    if (typeof email !== 'string' || typeof invitation_token !== 'string' || !invitation_token.trim()) return res.status(404).send({ ok: false, code: ERROR_CODES.USER_NOT_FOUND });
    if (typeof password !== 'string' || !password) return res.status(400).send({ ok: false, code: ERROR_CODES.EMAIL_AND_PASSWORD_REQUIRED });
    const user = await UserObject.findOne({ email: email.trim().toLowerCase(), invitation_token });
    if (!user) return res.status(404).send({ ok: false, code: ERROR_CODES.USER_NOT_FOUND });

    // Sans date d'expiration, le jeton n'est pas une invitation valide
    if (!user.invitation_token_expires || new Date(user.invitation_token_expires) < new Date()) return res.status(400).send({ ok: false, code: ERROR_CODES.INVITATION_TOKEN_EXPIRED });
    if (user.status === 'inactive') return res.status(403).send({ ok: false, code: ERROR_CODES.ACCOUNT_INACTIVE });

    const updateData = { password, name, invitation_token: null, invitation_token_expires: null, invitation_accepted_at: new Date(), ...loginDates(user) };
    // CGU acceptées via la case du formulaire d'invitation : évite de réafficher la modale juste après
    if (rgpd_accepted === true) updateData.rgpd_accepted_at = new Date();

    user.set(updateData);
    await user.save();

    const userActionRights = await UserActionRightObject.find({ user_id: user._id });

    const approvedCollectivities = user.collectivities?.filter((c) => c.status === 'approved') || [];
    let collectivity = await Collectivity.findById(approvedCollectivities[0]?.id);
    if (user.role === 'admin') collectivity = await Collectivity.findOne();

    let economicActor = null;
    if (user.role === 'economic_actor') economicActor = await EconomicActor.findById(user.economic_actor_id);

    const token = jwt.sign({ _id: user._id }, config.SECRET, { expiresIn: JWT_MAX_AGE });
    res.cookie('jwt', token, cookieOptions());
    return res.status(200).send({ ok: true, token, user, userActionRights, collectivity, economicActor });
  } catch (error) {
    capture(error);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/request-collectivity-access', passport.authenticate('user', { session: false }), async (req, res) => {
  try {
    const { collectivityId } = req.body;
    if (typeof collectivityId !== 'string' || !mongoose.isValidObjectId(collectivityId)) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });

    const collectivity = await Collectivity.findById(collectivityId);
    if (!collectivity) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });

    const user = await UserObject.findById(req.user._id);
    if (!user) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });

    // Un acteur économique n'impacte pas les résultats de la collectivité : son organisation la rejoint
    // immédiatement, sans validation (y compris après un refus ou une demande restée en attente).
    if (user.role === 'economic_actor') {
      const actor = mongoose.isValidObjectId(user.economic_actor_id) ? await EconomicActor.findById(user.economic_actor_id) : null;
      if (!actor) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
      const joined = await attachCollectivityToEconomicActor(actor._id.toString(), collectivity);
      // Information des administrateurs de la collectivité (pas de mail) ; un échec n'annule pas le rattachement
      if (joined) await notifyEconomicActorJoined(user, actor, collectivity).catch(capture);
      res.status(200).send({ ok: true, data: await UserObject.findById(user._id) });
      if (joined) alertPlatformAdmins(user, collectivity, { joined: true, organizationName: actor.name });
      return;
    }

    if (user.collectivities?.find((c) => c.id === collectivityId)) return res.status(409).send({ ok: false, code: ERROR_CODES.ALREADY_REQUESTED });

    // La demande est enregistrée avant toute notification : un échec d'envoi ne la fait pas perdre
    user.collectivities = [...(user.collectivities || []), { id: collectivityId, name: collectivity.name, role: user.role || 'user', status: 'pending' }];
    await user.save();

    // La demande est enregistrée : une erreur de lecture ici ne doit pas renvoyer d'erreur à l'utilisateur
    const adminCollectivity = await UserObject.find({ collectivities: { $elemMatch: { id: collectivityId, role: 'admin' } } }).catch((error) => {
      capture(error);
      return [];
    });
    const mailedAdminIds = [];
    const mailedAdminEmails = [];
    const redirectUrl = `${config.APP_URL}/collectivity?collectivityId=${collectivityId}`;

    for (const admin of adminCollectivity) {
      if (admin.notifications_push !== false) {
        await Notification.create({
          message: `${user.name} a demandé à rejoindre la collectivité ${collectivity.name}`,
          user_id: admin._id,
          user_name: admin.name,
          user_email: admin.email,
          redirect: redirectUrl,
        }).catch(capture); // la demande est déjà enregistrée : un échec ici ne doit pas renvoyer d'erreur
      }

      if (admin.notifications_email !== false) {
        const { html, text } = renderEmail({
          title: "Demande d'accès",
          preheader: `Nouvelle demande d'accès à ${collectivity.name}.`,
          greetingName: admin.name,
          paragraphs: [
            `<strong>${escapeHtml(user.name)}</strong> a demandé à rejoindre la collectivité <strong>${escapeHtml(collectivity.name)}</strong> sur la plateforme <strong>Evalud</strong>.`,
          ],
          ctaUrl: redirectUrl,
          ctaLabel: 'Gérer les accès',
          footerReason: 'Vous recevez ce message car vous êtes administrateur de cette collectivité sur Evalud ; vous pouvez désactiver ces notifications dans vos paramètres.',
        });

        mailedAdminIds.push(String(admin._id));
        mailedAdminEmails.push(admin.email);
        brevo
          .sendEmail(html, {
            subject: "Nouvelle demande d'accès à votre collectivité",
            sender: EMAIL_SENDER,
            to: [{ email: admin.email }],
            textContent: text,
            tags: ['demande-acces-collectivite'],
          })
          .catch(capture);
      }
    }

    res.status(200).send({ ok: true, data: user });
    // Après la réponse ; les admins de la collectivité déjà prévenus ci-dessus ne reçoivent pas l'alerte en double
    alertPlatformAdmins(user, collectivity, { excludeIds: mailedAdminIds, excludeEmails: mailedAdminEmails });
  } catch (error) {
    capture(error);
    res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

// Même effet que l'ajout d'une collectivité à un acteur économique depuis l'admin : fichier d'agrégation
// créé une seule fois, puis accès approuvé pour tous les membres de l'organisation. Idempotent.
// Les demandes simultanées pour un même couple organisation / collectivité partagent le même traitement.
// Ce partage est propre au processus (l'API tourne sur une seule instance) ; entre plusieurs instances, les
// écritures conditionnelles ci-dessous garantissent quand même une seule entrée et un seul fichier référencé.
// Renvoie true seulement à la demande qui a effectivement ajouté l'organisation à la collectivité.
const attachesInProgress = new Map();
function attachCollectivityToEconomicActor(actorId, collectivity) {
  const key = `${actorId}:${collectivity._id}`;
  if (attachesInProgress.has(key)) return attachesInProgress.get(key).then(() => false);
  const attach = runAttachCollectivityToEconomicActor(actorId, collectivity).finally(() => attachesInProgress.delete(key));
  attachesInProgress.set(key, attach);
  return attach;
}

async function notifyEconomicActorJoined(user, actor, collectivity) {
  const collectivityId = collectivity._id.toString();
  const admins = await UserObject.find({ collectivities: { $elemMatch: { id: collectivityId, role: 'admin', status: 'approved' } } });
  const who = actor.name ? `${user.name} (${actor.name})` : user.name;
  for (const admin of admins) {
    // Pas de notification pour soi-même, ni pour qui a désactivé les notifications dans l'application
    if (String(admin._id) === String(user._id) || admin.notifications_push === false) continue;
    // Un échec pour un destinataire n'empêche pas de prévenir les suivants
    await Notification.create({
      message: `${who} a rejoint la collectivité ${collectivity.name}`,
      user_id: admin._id,
      user_email: admin.email,
      redirect: `${config.APP_URL}/collectivity?collectivityId=${collectivityId}`,
    }).catch(capture);
  }
}

async function runAttachCollectivityToEconomicActor(actorId, collectivity) {
  const collectivityId = collectivity._id.toString();

  // Relu ici : l'état a pu changer pendant qu'une demande précédente se terminait
  const actor = await EconomicActor.findById(actorId);
  if (!actor) throw new Error('Economic actor not found');

  // Le fichier est créé d'abord : si la création échoue, rien n'est enregistré et aucun accès n'est accordé.
  // Son nom contient l'identifiant de l'organisation : deux organisations de même nom n'ont jamais le même fichier.
  // Le nom de l'organisation, saisi librement, est réduit aux lettres, chiffres, espaces, points et tirets.
  const actorFileName = toSafeFileName(actor.name);
  const existing = actor.collectivities?.find((c) => c.id === collectivityId);
  let joined = false;
  if (!existing?.aggregation_excel_file_id) {
    const aggregation_excel_file_id = await microsoftGraph.duplicateExcelFile(
      [actorFileName, collectivity.name, actor._id, 'Aggregation_V5.xlsx'].filter(Boolean).join(' - '),
      collectivity.sharepoint_folder_id,
      microsoftGraph.aggregationTemplateFileId
    );
    // Écritures conditionnelles : ni doublon de collectivité, ni fichier existant écrasé. Les deux sont tentées,
    // l'entrée ayant pu être ajoutée sans fichier entre-temps (approbation par la collectivité).
    const added = await EconomicActor.updateOne(
      { _id: actor._id, 'collectivities.id': { $ne: collectivityId } },
      { $push: { collectivities: { id: collectivityId, name: collectivity.name, joined_at: new Date(), aggregation_excel_file_id } } }
    );
    joined = added.modifiedCount === 1;
    await EconomicActor.updateOne(
      { _id: actor._id, collectivities: { $elemMatch: { id: collectivityId, aggregation_excel_file_id: { $in: [null, ''] } } } },
      { $set: { 'collectivities.$.aggregation_excel_file_id': aggregation_excel_file_id } }
    );
  }

  // Écritures atomiques sur les membres : une modification simultanée de leur compte n'est pas écrasée
  const members = { economic_actor_id: actor._id.toString(), role: 'economic_actor' };
  await UserObject.updateMany(members, { $pull: { collectivities: { id: collectivityId, status: { $ne: 'approved' } } } });
  await UserObject.updateMany(
    { ...members, 'collectivities.id': { $ne: collectivityId } },
    { $push: { collectivities: { id: collectivityId, name: collectivity.name, role: 'economic_actor', status: 'approved' } } }
  );
  return joined;
}

module.exports = router;
