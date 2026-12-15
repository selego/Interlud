// Comptes inactifs (obligation RGPD inscrite dans les CGU) : un compte sans connexion depuis 24 mois est anonymisé.
//
// Règles :
// - Dernière activité = last_login_at, à défaut invitation_accepted_at, à défaut createdAt (une invitation jamais
//   acceptée suit donc la même règle à partir de sa création). Les super admins (role « admin ») ne sont jamais concernés.
// - Un mail d'avertissement part 21 jours avant l'échéance, une seule fois (date mémorisée dans inactive_warning_sent_at).
//   Un avertissement antérieur à la dernière activité ne compte plus : une connexion annule tout, et un nouvel
//   avertissement repartira à la prochaine échéance. Aucune modification des routes de connexion n'est nécessaire.
// - Suppression = max(échéance des 24 mois, avertissement + 21 jours) : personne n'est anonymisé sans avoir été averti
//   21 jours avant (cas du premier lancement, ou d'un traitement resté désactivé un temps).
// - Anonymisation (et non suppression) : les actions et valeurs saisies appartiennent à la collectivité et servent au
//   calcul des valeurs par défaut. On efface nom, email (remplacé par une adresse unique non routable en .invalid),
//   mot de passe, jetons de réinitialisation et d'invitation ; le compte passe au statut « inactive » (connexion
//   refusée). On garde le rôle, le rattachement aux collectivités et à l'acteur économique, pour les statistiques.
//   Le modèle utilisateur ne contient pas de téléphone. Les copies du nom et de l'email ailleurs sont remplacées :
//   logs (user_name, user_email), actions et réponses d'acteur économique (last_modif_by_*), droits par action et
//   notifications reçues (user_name, user_email).
// - Dernier administrateur d'une collectivité : le compte est anonymisé quand même, la collectivité est signalée
//   dans le résumé du traitement (last_admin_of) pour qu'un nouvel administrateur soit désigné.
// - Les messages libres des notifications envoyées à d'autres utilisateurs (« X a demandé à rejoindre… ») ne sont pas
//   réécrits : ils ne portent pas l'identifiant du compte concerné.
// - Activer le traitement sur une seule instance de l'API (INACTIVE_ACCOUNTS_JOB=enabled) : chaque écriture est
//   conditionnelle pour éviter les doublons, mais la numérotation « Compte supprimé N » suppose un seul traitement à la fois.
const moment = require('moment');

const User = require('../models/user');
const Log = require('../models/log');
const Action = require('../models/action');
const EconomicActorAnswer = require('../models/economic_actor_answer');
const UserActionRight = require('../models/user_action_right');
const Notification = require('../models/notification');
const config = require('../config');
const brevo = require('./brevo');
const { capture } = require('./sentry');
const { escapeHtml, accessEmailHTML } = require('../utils/email');

const INACTIVITY_MONTHS = 24;
const WARNING_DAYS = 21;
const JOB_INTERVAL_MS = 24 * 60 * 60 * 1000;
const JOB_FIRST_RUN_DELAY_MS = 5 * 60 * 1000;

const lastActivityAt = (user) => user.last_login_at || user.invitation_accepted_at || user.createdAt;

// Avertissement encore valable : envoyé après la dernière activité (une connexion depuis l'annule)
const validWarningAt = (user) => {
  if (!user.inactive_warning_sent_at) return null;
  if (new Date(user.inactive_warning_sent_at) < new Date(lastActivityAt(user))) return null;
  return user.inactive_warning_sent_at;
};

// Étape à appliquer à un compte à la date « now » : { step: 'warn' | 'anonymize', deletion_date } ou null
const getAccountStep = (user, now) => {
  if (user.role === 'admin' || user.anonymized_at || !lastActivityAt(user)) return null;
  const deadline = moment(lastActivityAt(user)).add(INACTIVITY_MONTHS, 'months').toDate();
  const warnedAt = validWarningAt(user);
  if (!warnedAt) {
    if (moment(now).isBefore(moment(deadline).subtract(WARNING_DAYS, 'days'))) return null;
    return { step: 'warn', deletion_date: new Date(Math.max(deadline.getTime(), moment(now).add(WARNING_DAYS, 'days').valueOf())) };
  }
  const deletionDate = new Date(Math.max(deadline.getTime(), moment(warnedAt).add(WARNING_DAYS, 'days').valueOf()));
  if (moment(now).isBefore(deletionDate)) return null;
  return { step: 'anonymize', deletion_date: deletionDate };
};

const anonymizedEmail = (user) => `compte-supprime-${user._id}@anonyme.invalid`;

const sendWarningEmail = (user, deletionDate) =>
  brevo.sendEmail(
    accessEmailHTML({
      title: 'Votre compte va être supprimé',
      greetingName: user.name,
      paragraphs: [
        `Vous ne vous êtes pas connecté à la plateforme <strong>Evalud</strong> depuis bientôt ${INACTIVITY_MONTHS} mois. Conformément aux conditions générales d'utilisation, votre compte (<strong>${escapeHtml(user.email)}</strong>) sera supprimé le <strong>${moment(deletionDate).format('DD/MM/YYYY')}</strong>.`,
        'Vos données personnelles (nom, adresse email, mot de passe) seront alors effacées. Les actions et valeurs que vous avez saisies restent disponibles pour votre collectivité, sans être rattachées à votre nom.',
        'Pour conserver votre compte, il vous suffit de vous connecter avant cette date.',
      ],
      ctaUrl: config.APP_URL,
      ctaLabel: 'Se connecter à Evalud',
    }),
    {
      subject: 'Votre compte Evalud va être supprimé faute de connexion',
      sender: { name: 'Evalud', email: 'interlud@selego.co' },
      to: [{ email: user.email }],
    },
  );

// Envoi de l'avertissement : la date est posée avant l'envoi (une seule fois, même si deux traitements se croisent),
// puis retirée si l'envoi échoue pour réessayer le lendemain. Pas de mail à un compte déjà désactivé (il ne peut pas se connecter).
const warnUser = async (user, deletionDate, now) => {
  const claim = await User.updateOne({ _id: user._id, anonymized_at: null, inactive_warning_sent_at: user.inactive_warning_sent_at || null }, { $set: { inactive_warning_sent_at: now } });
  if (claim.modifiedCount !== 1) return false;
  if (user.status === 'inactive') return true;
  try {
    await sendWarningEmail(user, deletionDate);
    return true;
  } catch (error) {
    capture(error);
    await User.updateOne({ _id: user._id, inactive_warning_sent_at: now }, { $set: { inactive_warning_sent_at: user.inactive_warning_sent_at || null } });
    return false;
  }
};

// Collectivités dont le compte est le dernier administrateur approuvé encore actif
const lastAdminOf = async (user) => {
  const adminOf = (user.collectivities || []).filter((c) => c.role === 'admin' && c.status === 'approved');
  const result = [];
  for (const collectivity of adminOf) {
    const others = await User.countDocuments({
      _id: { $ne: user._id },
      status: { $ne: 'inactive' },
      collectivities: { $elemMatch: { id: collectivity.id, role: 'admin', status: 'approved' } },
    });
    if (others === 0) result.push({ id: collectivity.id, name: collectivity.name });
  }
  return result;
};

const anonymizeUser = async (user, now) => {
  const last = await User.findOne({ anonymized_number: { $gt: 0 } }).sort({ anonymized_number: -1 });
  const number = (last?.anonymized_number || 0) + 1;
  const name = `Compte supprimé ${number}`;
  const email = anonymizedEmail(user);
  const lastAdmin = await lastAdminOf(user);

  const result = await User.updateOne(
    { _id: user._id, anonymized_at: null },
    {
      $set: { name, email, status: 'inactive', password_reset_token: '', invitation_token: '', notifications_email: false, notifications_push: false, anonymized_at: now, anonymized_number: number },
      $unset: { password: 1, password_reset_expires: 1, invitation_token_expires: 1 },
    },
  );
  if (result.modifiedCount !== 1) return null;

  const userId = String(user._id);
  await Log.updateMany({ user_id: userId }, { $set: { user_name: name, user_email: email } });
  await Action.updateMany({ last_modif_by_id: userId }, { $set: { last_modif_by_name: name, last_modif_by_email: email } });
  await EconomicActorAnswer.updateMany({ last_modif_by_id: userId }, { $set: { last_modif_by_name: name } });
  await UserActionRight.updateMany({ user_id: userId }, { $set: { user_name: name } });
  await Notification.updateMany({ user_id: userId }, { $set: { user_name: name, user_email: email } });

  return { number, last_admin_of: lastAdmin };
};

// Traitement complet. dryRun : renvoie la liste (avertir / anonymiser) sans rien écrire ni envoyer.
async function runInactiveAccountsJob({ now = new Date(), dryRun = false } = {}) {
  const users = await User.find({ role: { $ne: 'admin' }, anonymized_at: null });
  const summary = { dry_run: dryRun, now, warned: [], anonymized: [], errors: [] };

  for (const user of users) {
    const plan = getAccountStep(user, now);
    if (!plan) continue;
    const entry = { _id: String(user._id), name: user.name, email: user.email, last_activity_at: lastActivityAt(user), deletion_date: plan.deletion_date };
    try {
      if (plan.step === 'warn') {
        if (dryRun || (await warnUser(user, plan.deletion_date, now))) summary.warned.push(entry);
        continue;
      }
      if (dryRun) {
        summary.anonymized.push({ ...entry, last_admin_of: await lastAdminOf(user) });
        continue;
      }
      const done = await anonymizeUser(user, now);
      if (done) summary.anonymized.push({ _id: entry._id, last_activity_at: entry.last_activity_at, ...done });
    } catch (error) {
      capture(error);
      summary.errors.push({ _id: entry._id, step: plan.step, message: error.message });
    }
  }
  return summary;
}

// Minuteur in-process : un premier passage quelques minutes après le démarrage, puis toutes les 24 heures.
// Ne fait rien tant que INACTIVE_ACCOUNTS_JOB n'est pas « enabled ».
function startInactiveAccountsJob() {
  if (config.INACTIVE_ACCOUNTS_JOB !== 'enabled') return null;
  const run = async () => {
    try {
      const summary = await runInactiveAccountsJob();
      const lastAdmins = summary.anonymized.flatMap((u) => u.last_admin_of.map((c) => c.name));
      console.log(`[comptes inactifs] ${summary.warned.length} avertissement(s), ${summary.anonymized.length} anonymisation(s), ${summary.errors.length} erreur(s)`);
      if (lastAdmins.length) console.log(`[comptes inactifs] collectivités sans administrateur actif : ${lastAdmins.join(', ')}`);
    } catch (error) {
      capture(error);
    }
  };
  setTimeout(run, JOB_FIRST_RUN_DELAY_MS).unref();
  return setInterval(run, JOB_INTERVAL_MS).unref();
}

module.exports = { runInactiveAccountsJob, startInactiveAccountsJob, getAccountStep, lastActivityAt, INACTIVITY_MONTHS, WARNING_DAYS };
