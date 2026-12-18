// Comptes inactifs (obligation RGPD inscrite dans les CGU) : un compte sans connexion depuis 24 mois est anonymisé.
//
// Règles :
// - Dernière activité = la plus récente des dates last_login_at, invitation_accepted_at, invitation_sent_at (une
//   invitation renvoyée compte) et createdAt. Les super admins (role « admin ») ne sont jamais concernés.
// - Un mail d'avertissement part 21 jours avant l'échéance, une seule fois (date mémorisée dans inactive_warning_sent_at).
//   Un avertissement antérieur à la dernière activité ne compte plus : une connexion annule tout, et un nouvel
//   avertissement repartira à la prochaine échéance. Aucune modification des routes de connexion n'est nécessaire.
//   inactive_warning_email_sent indique si le mail est vraiment parti : un compte désactivé n'en reçoit pas ; s'il est
//   réactivé avant l'anonymisation, il repasse par l'avertissement.
// - Suppression = max(échéance des 24 mois, avertissement + 21 jours) : personne n'est anonymisé sans avoir été averti
//   21 jours avant (cas du premier lancement, ou d'un traitement resté désactivé un temps).
// - Anonymisation (et non suppression) : les actions et valeurs saisies appartiennent à la collectivité et servent au
//   calcul des valeurs par défaut. On efface nom, email (remplacé par une adresse unique non routable en .invalid),
//   mot de passe, jetons de réinitialisation et d'invitation ; le compte passe au statut « inactive » (connexion
//   refusée). On garde le rôle, le rattachement aux collectivités et à l'acteur économique, pour les statistiques.
//   Le modèle utilisateur ne contient pas de téléphone. Les copies du nom et de l'email ailleurs sont remplacées :
//   logs (user_name, user_email, et valeurs journalisées des champs last_modif_by_email / last_modif_by_name), actions
//   et réponses d'acteur économique (last_modif_by_*), droits par action et notifications reçues (user_name, user_email).
// - Anonymisation en deux temps pour pouvoir reprendre après une erreur : le compte est d'abord verrouillé (statut
//   « inactive », numéro réservé), puis les copies sont remplacées, puis seulement le compte est effacé (anonymized_at).
// - Chaque écriture sur le compte exige que la dernière activité et le rôle lus n'aient pas changé entre-temps.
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

const ACTIVITY_FIELDS = ['last_login_at', 'invitation_accepted_at', 'invitation_sent_at'];

const lastActivityAt = (user) => {
  const dates = [...ACTIVITY_FIELDS, 'createdAt'].map((field) => user[field]).filter(Boolean);
  if (!dates.length) return undefined;
  return new Date(Math.max(...dates.map((date) => new Date(date).getTime())));
};

// Filtre d'écriture : l'écriture échoue si le compte s'est connecté, a été réinvité ou est devenu super admin depuis la lecture
const unchangedFilter = (user) => ({
  _id: user._id,
  anonymized_at: null,
  role: { $ne: 'admin' },
  ...Object.fromEntries(ACTIVITY_FIELDS.map((field) => [field, user[field] || null])),
});

// Avertissement encore valable : envoyé après la dernière activité (une connexion depuis l'annule)
const validWarningAt = (user) => {
  if (!user.inactive_warning_sent_at) return null;
  // Aucun mail parti (compte alors désactivé) et compte de nouveau actif : il doit être prévenu (sauf anonymisation déjà engagée)
  if (!user.inactive_warning_email_sent && user.status !== 'inactive' && !user.anonymized_number) return null;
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
// puis retirée si l'envoi échoue pour réessayer le lendemain (l'erreur remonte dans le résumé). Pas de mail à un compte
// déjà désactivé (il ne peut pas se connecter) : inactive_warning_email_sent reste alors à false.
const warnUser = async (user, deletionDate, now) => {
  const emailSent = user.status !== 'inactive';
  const claim = await User.updateOne(
    { ...unchangedFilter(user), inactive_warning_sent_at: user.inactive_warning_sent_at || null },
    { $set: { inactive_warning_sent_at: now, inactive_warning_email_sent: emailSent } },
  );
  if (claim.modifiedCount !== 1) return false;
  if (!emailSent) return true;
  try {
    await sendWarningEmail(user, deletionDate);
    return true;
  } catch (error) {
    await User.updateOne(
      { _id: user._id, inactive_warning_sent_at: now },
      { $set: { inactive_warning_sent_at: user.inactive_warning_sent_at || null, inactive_warning_email_sent: user.inactive_warning_email_sent || false } },
    );
    throw error;
  }
};

// Collectivités dont le compte est le dernier administrateur approuvé encore actif.
// excludedIds : comptes déjà prévus à l'anonymisation dans ce passage (passage à blanc, où rien n'est écrit).
const lastAdminOf = async (user, excludedIds = []) => {
  const adminOf = (user.collectivities || []).filter((c) => c.role === 'admin' && c.status === 'approved');
  const result = [];
  for (const collectivity of adminOf) {
    const others = await User.countDocuments({
      _id: { $nin: [user._id, ...excludedIds] },
      status: { $ne: 'inactive' },
      collectivities: { $elemMatch: { id: collectivity.id, role: 'admin', status: 'approved' } },
    });
    if (others === 0) result.push({ id: collectivity.id, name: collectivity.name });
  }
  return result;
};

const anonymizeUser = async (user, now) => {
  // Reprise d'une anonymisation interrompue : le numéro déjà réservé est conservé
  let number = user.anonymized_number;
  if (!number) {
    const last = await User.findOne({ anonymized_number: { $gt: 0 } }).sort({ anonymized_number: -1 });
    number = (last?.anonymized_number || 0) + 1;
  }
  const name = `Compte supprimé ${number}`;
  const email = anonymizedEmail(user);
  const lastAdmin = await lastAdminOf(user);

  // 1. Verrouillage : connexion refusée et numéro réservé, nom et email encore en clair pour retrouver leurs copies
  const lock = await User.updateOne(unchangedFilter(user), { $set: { status: 'inactive', anonymized_number: number } });
  if (lock.matchedCount !== 1) return null;

  // 2. Copies du nom et de l'email
  const userId = String(user._id);
  await Log.updateMany({ user_id: userId }, { $set: { user_name: name, user_email: email } });
  // Valeurs journalisées des champs last_modif_by_* (modification d'une action par un autre utilisateur)
  for (const [field, oldValue, newValue] of [
    ['last_modif_by_email', user.email, email],
    ['last_modif_by_name', user.name, name],
  ]) {
    if (!oldValue) continue;
    for (const side of ['previous_value', 'new_value']) {
      await Log.updateMany({ field, [`${side}.string`]: oldValue }, { $set: { [`${side}.string`]: newValue } });
    }
  }
  await Action.updateMany({ last_modif_by_id: userId }, { $set: { last_modif_by_name: name, last_modif_by_email: email } });
  await EconomicActorAnswer.updateMany({ last_modif_by_id: userId }, { $set: { last_modif_by_name: name } });
  await UserActionRight.updateMany({ user_id: userId }, { $set: { user_name: name } });
  await Notification.updateMany({ user_id: userId }, { $set: { user_name: name, user_email: email } });

  // 3. Effacement du compte, en dernier : tant qu'il n'est pas fait, le passage suivant reprend
  const result = await User.updateOne(
    { _id: user._id, anonymized_at: null, anonymized_number: number },
    {
      $set: { name, email, status: 'inactive', password_reset_token: '', invitation_token: '', notifications_email: false, notifications_push: false, anonymized_at: now },
      $unset: { password: 1, password_reset_expires: 1, invitation_token_expires: 1 },
    },
  );
  if (result.modifiedCount !== 1) return null;

  return { number, last_admin_of: lastAdmin };
};

// Traitement complet. dryRun : renvoie la liste (avertir / anonymiser) sans rien écrire ni envoyer.
async function runInactiveAccountsJob({ now = new Date(), dryRun = false } = {}) {
  const users = await User.find({ role: { $ne: 'admin' }, anonymized_at: null });
  const summary = { dry_run: dryRun, now, warned: [], anonymized: [], errors: [] };
  const plannedForAnonymization = [];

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
        summary.anonymized.push({ ...entry, last_admin_of: await lastAdminOf(user, plannedForAnonymization) });
        plannedForAnonymization.push(user._id);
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
