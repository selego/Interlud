/* eslint-disable no-undef */
const ENVIRONMENT = process.env.ENVIRONMENT || 'development';
const PORT = process.env.PORT || 8080;
const MONGODB_ENDPOINT = process.env.MONGODB_ENDPOINT;
const SECRET = process.env.SECRET;
const APP_URL = process.env.APP_URL || 'http://localhost:3000';
const SENTRY_DSN = process.env.SENTRY_DSN;

const BREVO_KEY = process.env.BREVO_KEY;
// Destinataires du formulaire « Contactez-nous » : adresses séparées par des virgules (ou des points-virgules)
const CONTACT_RECIPIENTS = (process.env.CONTACT_RECIPIENTS || '')
  .split(/[,;]/)
  .map((email) => email.trim())
  .filter(Boolean);
// Destinataires des alertes « nouvelle demande d'accès » / « nouvel inscrit » : si défini, remplace l'envoi à tous les admins de la plateforme
const ADMIN_ALERT_RECIPIENTS = (process.env.ADMIN_ALERT_RECIPIENTS || '')
  .split(/[,;]/)
  .map((email) => email.trim())
  .filter(Boolean);

// Traitement quotidien des comptes inactifs (avertissement puis anonymisation) : ne tourne que si « enabled »
const INACTIVE_ACCOUNTS_JOB = process.env.INACTIVE_ACCOUNTS_JOB || 'disabled';

// SSO Joptimiz (OAuth 2.0) — préprod par défaut, prod : JOPTIMIZ_URL=https://login.joptimiz.green
const JOPTIMIZ_URL = process.env.JOPTIMIZ_URL || 'https://account.joptimiz.preprod.allohouston.fr';
const JOPTIMIZ_CLIENT_ID = process.env.JOPTIMIZ_CLIENT_ID || 'evalud';
const JOPTIMIZ_CLIENT_SECRET = process.env.JOPTIMIZ_CLIENT_SECRET;
const JOPTIMIZ_REDIRECT_URI = process.env.JOPTIMIZ_REDIRECT_URI || 'http://localhost:8080/user/sso/joptimiz';

const CONFIG = {
  ENVIRONMENT,
  PORT,
  MONGODB_ENDPOINT,
  SECRET,
  APP_URL,
  SENTRY_DSN,
  BREVO_KEY,
  CONTACT_RECIPIENTS,
  ADMIN_ALERT_RECIPIENTS,
  INACTIVE_ACCOUNTS_JOB,
  JOPTIMIZ_URL,
  JOPTIMIZ_CLIENT_ID,
  JOPTIMIZ_CLIENT_SECRET,
  JOPTIMIZ_REDIRECT_URI,
};

if (ENVIRONMENT === 'development');

module.exports = CONFIG;
