/* eslint-env node */
// Aperçu des mails envoyés par l'API : chaque mail est produit par les vraies routes, avec des données fictives,
// puis écrit (HTML + version texte) dans un dossier temporaire hors du dépôt.
// Aucun envoi (brevo.sendEmail est remplacé), aucun accès à la base (modèles simulés en mémoire), aucun .env lu.
// Lancer : node script/preview_emails.js [dossier de sortie]
const fs = require('fs');
const os = require('os');
const path = require('path');

// Valeurs fictives : jamais de base ni de clé réelle, même si l'environnement en contient
delete process.env.MONGODB_ENDPOINT;
delete process.env.BREVO_KEY;
delete process.env.SENTRY_DSN;
process.env.SECRET = 'apercu-mails';
process.env.APP_URL = 'https://app.exemple.fr';
process.env.CONTACT_RECIPIENTS = 'contact@exemple.fr';
process.env.ADMIN_ALERT_RECIPIENTS = '';

const express = require('express');
const jwt = require('jsonwebtoken');

const brevo = require('../src/services/brevo');
const sentry = require('../src/services/sentry');
const microsoftGraph = require('../src/services/microsoftGraph');
const User = require('../src/models/user');
const Collectivity = require('../src/models/collectivity');
const EconomicActor = require('../src/models/economic_actor');
const Notification = require('../src/models/notification');

const outDir = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'evalud-mails-'));
fs.mkdirSync(outDir, { recursive: true });

const sent = [];
brevo.sendEmail = async (html, options) => sent.push({ html, ...options });
brevo.sync = async () => {};
brevo.unsync = async () => {};
sentry.capture = (error) => console.error('Erreur :', error);
microsoftGraph.duplicateExcelFile = async () => 'fichier-fictif';

// ---------- Données fictives ----------
const ids = {
  admin: '64a000000000000000000001',
  adminCol: '64a000000000000000000002',
  demandeur: '64a000000000000000000003',
  existant: '64a000000000000000000004',
  invite: '64a000000000000000000005',
  sansNom: '64a000000000000000000006',
  col: '64b000000000000000000001',
  ae: '64e000000000000000000001',
};

const makeUser = (data) => {
  const doc = { collectivities: [], ...data };
  doc.set = (update) => Object.assign(doc, update);
  doc.save = async () => doc;
  doc.toJSON = () => {
    const { set, save, toJSON, ...rest } = doc;
    return rest;
  };
  return doc;
};

const users = [
  makeUser({ _id: ids.admin, name: 'Alex Admin', email: 'admin@exemple.fr', role: 'admin' }),
  makeUser({ _id: ids.adminCol, name: 'Camille Durand', email: 'camille@exemple.fr', role: 'user', collectivities: [{ id: ids.col, name: 'Métropole Exemple', role: 'admin', status: 'approved' }] }),
  makeUser({ _id: ids.demandeur, name: 'Léa Martin', email: 'lea@exemple.fr', role: 'user' }),
  makeUser({ _id: ids.existant, name: 'Sam Bernard', email: 'sam@exemple.fr', role: 'economic_actor' }),
  makeUser({ _id: ids.invite, name: 'Noé Petit', email: 'noe@exemple.fr', role: 'user', collectivities: [{ id: ids.col, name: 'Métropole Exemple', role: 'user', status: 'approved' }] }),
  makeUser({ _id: ids.sansNom, email: 'sans-nom@exemple.fr', role: 'user' }),
];
const collectivity = { _id: ids.col, name: 'Métropole Exemple' };
const actor = { _id: ids.ae, name: 'Transports Exemple', collectivities: [] };

User.findById = async (id) => users.find((u) => u._id === String(id)) || null;
User.findOne = async (query) => users.find((u) => (query.email ? u.email === query.email : u._id === String(query._id))) || null;
User.find = async (query) => {
  if (query.collectivities) {
    const { id, role, status } = query.collectivities.$elemMatch;
    return users.filter((u) => u.role !== query.role?.$ne && u.collectivities.some((c) => c.id === id && c.role === role && (!status || c.status === status)));
  }
  if (query.role) return users.filter((u) => u.role === query.role);
  return [];
};
User.create = async (data) => makeUser(data);
Collectivity.findById = async (id) => (String(id) === ids.col ? collectivity : null);
EconomicActor.findById = async (id) => (String(id) === ids.ae ? actor : null);
Notification.create = async () => {};

// ---------- Appels des routes ----------
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

const run = async () => {
  const app = express();
  app.use(express.json());
  require('../src/services/passport')(app);
  app.use('/user', require('../src/controllers/user'));
  app.use('/contact', require('../src/controllers/contact'));
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const call = async (name, method, route, who, body) => {
    const before = sent.length;
    const response = await fetch(`${baseUrl}${route}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: `JWT ${jwt.sign({ _id: who }, process.env.SECRET)}` } : {}) },
      body: JSON.stringify(body),
    });
    await settle();
    if (response.status !== 200) console.error(`${name} : réponse ${response.status}`, await response.text());
    sent.slice(before).forEach((mail, index) => {
      mail.name = sent.length - before > 1 ? `${name}-${index + 1}` : name;
    });
  };

  // Deux mails : aux administrateurs de la collectivité (-1), puis l'alerte aux administrateurs de la plateforme (-2)
  await call('02-demande-acces', 'POST', '/user/request-collectivity-access', ids.demandeur, { collectivityId: ids.col });
  await call('01-acces-ouvert', 'PUT', `/user/${ids.demandeur}`, ids.admin, {
    collectivities: [{ id: ids.col, name: 'Métropole Exemple', role: 'user', status: 'approved' }],
  });
  await call('03-mot-de-passe-oublie', 'POST', '/user/forgot_password', null, { email: 'lea@exemple.fr' });
  await call('04-mot-de-passe-oublie-sans-nom', 'POST', '/user/forgot_password', null, { email: 'sans-nom@exemple.fr' });
  await call('05-ajout-organisation', 'POST', '/user/invite', ids.admin, { email: 'sam@exemple.fr', economic_actor: { _id: ids.ae } });
  await call('06-invitation-organisation', 'POST', '/user/invite', ids.admin, { email: 'nouveau-ae@exemple.fr', economic_actor: { _id: ids.ae } });
  await call('07-ajout-collectivite', 'POST', '/user/invite', ids.admin, { email: 'sans-nom@exemple.fr', collectivity: { _id: ids.col } });
  await call('08-invitation-collectivite', 'POST', '/user/invite', ids.admin, { email: 'nouveau@exemple.fr', collectivity: { _id: ids.col } });
  await call('09-renvoi-invitation', 'POST', `/user/send-invite/${ids.invite}`, ids.admin, {});
  await call('10-contact', 'POST', '/contact', null, {
    name: 'Dominique Leroy',
    email: 'dominique@exemple.fr',
    subject: 'Question sur les indicateurs',
    message: 'Bonjour,\n\nComment renseigner les valeurs ex-post ?\n\nMerci.',
  });

  server.close();

  for (const mail of sent) {
    const file = path.join(outDir, `${mail.name}.html`);
    fs.writeFileSync(file, mail.html);
    fs.writeFileSync(path.join(outDir, `${mail.name}.txt`), `Objet : ${mail.subject}\nDe : ${mail.sender.name} <${mail.sender.email}>\nÀ : ${mail.to.map((t) => t.email).join(', ')}\nÉtiquettes : ${(mail.tags || []).join(', ')}\n\n${mail.textContent}`);
    console.log(file);
  }
  console.log(`${sent.length} mails écrits dans ${outDir}`);
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
