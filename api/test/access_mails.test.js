/* eslint-env node */
// Mails du parcours d'accès à une collectivité : « votre accès est ouvert » à l'approbation (pas au rejet),
// et alerte des administrateurs de la plateforme à chaque demande. Un échec d'envoi ne bloque jamais le parcours.
// Rôle accordé à l'ouverture de l'accès : le premier utilisateur d'une collectivité en devient administrateur.
// Lancer : npm test (aucune connexion MongoDB, Brevo ni Microsoft Graph nécessaire, tout est simulé en mémoire).
process.env.SECRET = 'test-secret';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

const User = require('../src/models/user');
const Collectivity = require('../src/models/collectivity');
const EconomicActor = require('../src/models/economic_actor');
const Notification = require('../src/models/notification');
const brevo = require('../src/services/brevo');
const microsoftGraph = require('../src/services/microsoftGraph');
const config = require('../src/config');

const COL_A = '64b000000000000000000001';
const COL_B = '64b000000000000000000002';
const EA_1 = '64e000000000000000000001';

// ---------- Modèles simulés ----------
let users;
let actors;
let emails;
let brevoFailure;
let brevoHang;
let selects;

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

beforeEach(() => {
  users = [
    makeUser({ _id: 'u-demandeur', name: 'Léa <b>Martin</b>', email: 'lea@exemple.fr', role: 'user' }),
    makeUser({ _id: 'u-ae', name: 'AE', email: 'ae@exemple.fr', role: 'economic_actor', economic_actor_id: EA_1 }),
    makeUser({ _id: 'u-admin-col', name: 'Admin collectivité', email: 'admin-col@exemple.fr', role: 'user', collectivities: [{ id: COL_A, role: 'admin', status: 'approved' }] }),
    makeUser({ _id: 'u-admin-1', name: 'Admin plateforme', email: 'admin1@exemple.fr', role: 'admin' }),
    makeUser({ _id: 'u-admin-2', name: 'Admin muet', email: 'admin2@exemple.fr', role: 'admin', notifications_email: false }),
    makeUser({ _id: 'u-admin-demandeur', name: 'Admin qui demande', email: 'admin3@exemple.fr', role: 'admin' }),
  ];
  actors = [{ _id: EA_1, name: 'Transporteur & Cie', collectivities: [] }];
  emails = [];
  brevoFailure = false;
  brevoHang = false;
  selects = [];
  config.ADMIN_ALERT_RECIPIENTS = [];
});

const collectivities = [{ _id: COL_A, name: 'Territoire <A>', sharepoint_folder_id: 'folder-a' }, { _id: COL_B, name: 'Territoire B' }];

User.findById = async (id) => users.find((u) => u._id === String(id)) || null;
User.findOne = async (query) => users.find((u) => (query.email ? u.email === query.email : u._id === String(query._id))) || null;
User.create = async (data) => {
  users.push(makeUser({ _id: `u-${data.email}`, role: 'user', ...data }));
};
const findUsers = (query) => {
  if (query.role && !query.collectivities) return users.filter((u) => u.role === query.role);
  if (query.collectivities) {
    const { id, role, status } = query.collectivities.$elemMatch;
    return users.filter((u) => u.role !== query.role?.$ne && (!query.status?.$ne || u.status !== query.status.$ne) && u.collectivities.some((c) => c.id === id && c.role === role && (!status || c.status === status)));
  }
  return users.filter((u) => u.economic_actor_id === query.economic_actor_id && (!query.role || u.role === query.role));
};
// Requête Mongoose simulée : attendable directement ou après .select()
User.find = (query) => {
  const result = Promise.resolve(findUsers(query));
  result.select = (fields) => {
    selects.push(fields);
    return result;
  };
  return result;
};
User.updateMany = async (filter, update) => {
  for (const u of users.filter((x) => x.economic_actor_id === filter.economic_actor_id && x.role === filter.role)) {
    if (update.$pull) u.collectivities = u.collectivities.filter((c) => !(c.id === update.$pull.collectivities.id && c.status !== 'approved'));
    if (update.$push && !u.collectivities.some((c) => c.id === filter['collectivities.id'].$ne)) u.collectivities.push(update.$push.collectivities);
  }
};
Collectivity.findById = async (id) => collectivities.find((c) => c._id === String(id)) || null;
EconomicActor.findById = async (id) => actors.find((a) => a._id === String(id)) || null;
EconomicActor.updateOne = async (filter, update) => {
  const actor = actors.find((a) => a._id === String(filter._id));
  if (update.$push) {
    if (actor.collectivities.some((c) => c.id === filter['collectivities.id'].$ne)) return { modifiedCount: 0 };
    actor.collectivities.push(update.$push.collectivities);
    return { modifiedCount: 1 };
  }
  return { modifiedCount: 0 };
};
Notification.create = async () => {};
microsoftGraph.duplicateExcelFile = async () => 'agg-1';
brevo.sendEmail = async (html, options) => {
  if (brevoHang) return new Promise(() => {});
  if (brevoFailure) throw new Error('Brevo indisponible');
  emails.push({ html, ...options });
};

// ---------- Serveur de test ----------
let server;
let baseUrl;

const call = async (method, path, who, body) => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `JWT ${jwt.sign({ _id: who }, process.env.SECRET)}` },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
};

const userById = (id) => users.find((u) => u._id === id);
// Les mails partent après la réponse HTTP : on laisse les envois simulés (instantanés) se terminer
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
const recipients = () => emails.map((e) => e.to[0].email).sort();

// L'admin de la collectivité change le statut de la demande comme l'écran « Collectivité »
const setStatus = (status, by = 'u-admin-col') =>
  call('PUT', '/user/u-demandeur', by, { collectivities: userById('u-demandeur').collectivities.map((c) => (c.id === COL_A ? { ...c, status } : c)) });

before(async () => {
  const app = express();
  app.use(cookieParser());
  app.use(express.json());
  require('../src/services/passport')(app);
  app.use('/user', require('../src/controllers/user'));
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

// ---------- Approbation ----------
test("approbation d'une demande en attente : l'utilisateur reçoit « votre accès est ouvert »", async () => {
  userById('u-demandeur').collectivities = [{ id: COL_A, name: 'Territoire <A>', role: 'user', status: 'pending' }];

  const res = await setStatus('approved');
  await settle();

  assert.equal(res.status, 200);
  assert.equal(userById('u-demandeur').collectivities[0].status, 'approved');
  assert.equal(emails.length, 1);
  const [mail] = emails;
  assert.deepEqual(mail.to, [{ email: 'lea@exemple.fr' }]);
  assert.deepEqual(mail.sender, { name: 'Evalud', email: 'interlud@selego.co' });
  assert.equal(mail.subject, 'Votre accès à Territoire <A> est ouvert sur Evalud');
  assert.match(mail.html, /Votre accès est ouvert/);
  assert.ok(mail.html.includes(`href="${config.APP_URL}"`));
  // Noms échappés dans le HTML
  assert.ok(mail.html.includes('Bonjour Léa &lt;b&gt;Martin&lt;/b&gt;,'));
  assert.ok(mail.html.includes('<strong>Territoire &lt;A&gt;</strong>'));
  assert.ok(!mail.html.includes('<b>Martin</b>'));
  // Gabarit commun : version texte et étiquette Brevo
  assert.deepEqual(mail.tags, ['acces-ouvert']);
  assert.match(mail.textContent, /Bonjour Léa <b>Martin<\/b>,/);
  assert.ok(mail.textContent.includes(`Se connecter à Evalud :\n${config.APP_URL}`));
});

test("approbation par un admin plateforme : même mail", async () => {
  userById('u-demandeur').collectivities = [{ id: COL_A, name: 'Territoire <A>', role: 'user', status: 'pending' }];

  const res = await setStatus('approved', 'u-admin-1');
  await settle();

  assert.equal(res.status, 200);
  assert.deepEqual(recipients(), ['lea@exemple.fr']);
});

test('rejet : aucun mail', async () => {
  userById('u-demandeur').collectivities = [{ id: COL_A, name: 'Territoire <A>', role: 'user', status: 'pending' }];

  const res = await setStatus('rejected');
  await settle();

  assert.equal(res.status, 200);
  assert.equal(userById('u-demandeur').collectivities[0].status, 'rejected');
  assert.equal(emails.length, 0);
});

test("accès déjà approuvé et réenregistré (ex. changement de rôle) : aucun nouveau mail", async () => {
  userById('u-demandeur').collectivities = [{ id: COL_A, name: 'Territoire <A>', role: 'user', status: 'approved' }];

  const res = await setStatus('approved');
  await settle();

  assert.equal(res.status, 200);
  assert.equal(emails.length, 0);
});

test("un échec d'envoi Brevo n'empêche pas l'approbation", async () => {
  userById('u-demandeur').collectivities = [{ id: COL_A, name: 'Territoire <A>', role: 'user', status: 'pending' }];
  brevoFailure = true;

  const res = await setStatus('approved');

  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(userById('u-demandeur').collectivities[0].status, 'approved');
});

// ---------- Le premier utilisateur d'une collectivité en devient administrateur ----------
// COL_B n'a aucun administrateur ; COL_A en a un (u-admin-col)
const pendingB = (role = 'user') => [{ id: COL_B, name: 'Territoire B', role, status: 'pending' }];
const putCollectivities = (id, by, collectivities) => call('PUT', `/user/${id}`, by, { collectivities });
const invite = (email, collectivityId = COL_B) => call('POST', '/user/invite', 'u-admin-1', { email, collectivity: { _id: collectivityId } });

test("premier utilisateur approuvé : enregistré et renvoyé comme administrateur, mail inchangé", async () => {
  const demandeur = userById('u-demandeur');
  demandeur.collectivities = pendingB();
  let savedRole;
  demandeur.save = async () => {
    savedRole = demandeur.collectivities[0].role;
  };

  const res = await putCollectivities('u-demandeur', 'u-admin-1', [{ ...pendingB()[0], status: 'approved' }]);
  await settle();

  assert.equal(res.status, 200);
  assert.equal(savedRole, 'admin');
  assert.equal(res.body.data.collectivities[0].role, 'admin');
  assert.equal(res.body.data.role, 'user');
  assert.deepEqual(emails.map((e) => e.subject), ['Votre accès à Territoire B est ouvert sur Evalud']);
});

test("utilisateur approuvé quand la collectivité a déjà un administrateur : reste « user »", async () => {
  userById('u-demandeur').collectivities = [{ id: COL_A, name: 'Territoire <A>', role: 'user', status: 'pending' }];

  const res = await setStatus('approved', 'u-admin-1');

  assert.equal(res.body.data.collectivities[0].role, 'user');
});

test("un super admin membre ou un administrateur non approuvé ne comptent pas : le premier approuvé devient administrateur", async () => {
  userById('u-admin-2').collectivities = [{ id: COL_B, role: 'admin', status: 'approved' }];
  userById('u-admin-col').collectivities.push({ id: COL_B, role: 'admin', status: 'pending' });
  userById('u-demandeur').collectivities = pendingB();

  const res = await putCollectivities('u-demandeur', 'u-admin-1', [{ ...pendingB()[0], status: 'approved' }]);

  assert.equal(res.body.data.collectivities[0].role, 'admin');
});

test("un administrateur désactivé (ex. compte anonymisé) ne compte pas : le premier approuvé devient administrateur", async () => {
  const inactiveAdmin = userById('u-admin-col');
  inactiveAdmin.status = 'inactive';
  inactiveAdmin.collectivities.push({ id: COL_B, role: 'admin', status: 'approved' });
  userById('u-demandeur').collectivities = pendingB();

  const res = await putCollectivities('u-demandeur', 'u-admin-1', [{ ...pendingB()[0], status: 'approved' }]);

  assert.equal(res.body.data.collectivities[0].role, 'admin');
});

test("approbation d'une adhésion d'acteur économique, ou d'un compte qui n'est pas de rôle « user » : rôle inchangé", async () => {
  for (const [id, role] of [
    ['u-ae', 'economic_actor'],
    ['u-demandeur', 'economic_actor'],
    ['u-ae', 'user'],
    ['u-admin-2', 'user'],
  ]) {
    userById(id).collectivities = pendingB(role);
    const res = await putCollectivities(id, 'u-admin-1', [{ ...pendingB(role)[0], status: 'approved' }]);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.collectivities[0].role, role, `${id} / ${role}`);
  }
});

test("demande d'accès à une collectivité sans administrateur : en attente, avec le rôle « user »", async () => {
  const res = await call('POST', '/user/request-collectivity-access', 'u-demandeur', { collectivityId: COL_B });

  assert.equal(res.status, 200);
  assert.equal(userById('u-demandeur').collectivities[0].status, 'pending');
  assert.equal(userById('u-demandeur').collectivities[0].role, 'user');
});

test("demande rejetée sur une collectivité sans administrateur : le rôle reste « user »", async () => {
  userById('u-demandeur').collectivities = pendingB();

  const res = await putCollectivities('u-demandeur', 'u-admin-1', [{ ...pendingB()[0], status: 'rejected' }]);

  assert.equal(res.body.data.collectivities[0].role, 'user');
});

test("adhésion déjà approuvée repassée en « user », ou ajoutée directement approuvée : rôle choisi conservé", async () => {
  userById('u-demandeur').collectivities = [{ id: COL_B, role: 'admin', status: 'approved' }];
  const demoted = await putCollectivities('u-demandeur', 'u-admin-1', [{ id: COL_B, role: 'user', status: 'approved' }]);
  assert.equal(demoted.body.data.collectivities[0].role, 'user');

  userById('u-demandeur').collectivities = [];
  const added = await putCollectivities('u-demandeur', 'u-admin-1', [{ id: COL_B, role: 'user', status: 'approved' }]);
  assert.equal(added.body.data.collectivities[0].role, 'user');
});

test("personne n'approuve sa propre demande, même administrateur d'une autre collectivité : ni accès ni rôle", async () => {
  const own = userById('u-admin-col').collectivities[0];
  userById('u-demandeur').collectivities = pendingB();
  userById('u-admin-col').collectivities = [own, ...pendingB()];

  for (const id of ['u-demandeur', 'u-admin-col']) {
    for (const role of ['user', 'admin']) {
      const others = userById(id).collectivities.filter((c) => c.id !== COL_B);
      await putCollectivities(id, id, [...others, { id: COL_B, role, status: 'approved' }]);
      const entries = userById(id).collectivities.filter((c) => c.id === COL_B);
      assert.deepEqual(entries, pendingB(), `${id} / ${role}`);
    }
  }
  // Un administrateur d'une autre collectivité n'approuve pas non plus la demande d'un tiers
  assert.equal((await putCollectivities('u-demandeur', 'u-admin-col', [{ ...pendingB()[0], status: 'approved' }])).status, 403);
  await settle();
  assert.equal(emails.length, 0);
});

test("invitations d'un nouveau compte : le premier est administrateur, le suivant « user »", async () => {
  assert.equal((await invite('premier@exemple.fr')).status, 200);
  assert.equal((await invite('second@exemple.fr')).status, 200);

  assert.equal(userById('u-premier@exemple.fr').collectivities[0].role, 'admin');
  assert.equal(userById('u-second@exemple.fr').collectivities[0].role, 'user');
});

test("invitations d'un compte existant : le premier est administrateur, le suivant « user », super admin et acteur économique inchangés", async () => {
  for (const [id, role] of [
    ['u-admin-2', 'user'],
    ['u-ae', 'user'],
    ['u-demandeur', 'admin'],
    ['u-admin-col', 'user'],
  ]) {
    assert.equal((await invite(userById(id).email)).status, 200);
    const entry = userById(id).collectivities.find((c) => c.id === COL_B);
    assert.equal(entry.role, role, id);
    assert.equal(entry.status, 'approved');
  }
});

// ---------- Alerte des administrateurs de la plateforme ----------
test('nouvelle demande : alerte aux admins plateforme, en plus du mail aux admins de la collectivité', async () => {
  const res = await call('POST', '/user/request-collectivity-access', 'u-demandeur', { collectivityId: COL_A });
  await settle();

  assert.equal(res.status, 200);
  assert.equal(userById('u-demandeur').collectivities[0].status, 'pending');
  // Admin de la collectivité (mail existant) + admins plateforme, sauf celui qui a coupé les mails
  assert.deepEqual(recipients(), ['admin-col@exemple.fr', 'admin1@exemple.fr', 'admin3@exemple.fr']);

  const alert = emails.find((e) => e.to[0].email === 'admin1@exemple.fr');
  assert.equal(alert.subject, "Nouvelle demande d'accès à Territoire <A> (Evalud)");
  assert.deepEqual(alert.sender, { name: 'Evalud', email: 'interlud@selego.co' });
  assert.ok(alert.html.includes('<strong>Léa &lt;b&gt;Martin&lt;/b&gt;</strong> a demandé à rejoindre la collectivité <strong>Territoire &lt;A&gt;</strong>'));
  assert.ok(alert.html.includes(`${config.APP_URL}/collectivity?collectivityId=${COL_A}`));
});

test('un acteur économique qui rejoint immédiatement : alerte « nouvel inscrit » aux admins plateforme', async () => {
  const res = await call('POST', '/user/request-collectivity-access', 'u-ae', { collectivityId: COL_A });
  await settle();

  assert.equal(res.status, 200);
  assert.deepEqual(recipients(), ['admin1@exemple.fr', 'admin3@exemple.fr']);
  const alert = emails[0];
  assert.equal(alert.subject, 'Nouvel inscrit sur Territoire <A> (Evalud)');
  assert.ok(alert.html.includes('<strong>AE</strong> (Transporteur &amp; Cie) a rejoint la collectivité <strong>Territoire &lt;A&gt;</strong>'));
});

test("un échec d'envoi Brevo n'empêche pas la demande d'accès de l'acteur économique", async () => {
  brevoFailure = true;

  const res = await call('POST', '/user/request-collectivity-access', 'u-ae', { collectivityId: COL_A });

  assert.equal(res.status, 200);
  assert.equal(userById('u-ae').collectivities[0].status, 'approved');
});

// ---------- Robustesse et destinataires ----------
test("un échec d'envoi Brevo n'empêche pas la demande d'accès d'un utilisateur standard", async () => {
  brevoFailure = true;

  const res = await call('POST', '/user/request-collectivity-access', 'u-demandeur', { collectivityId: COL_A });
  await settle();

  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(userById('u-demandeur').collectivities[0].status, 'pending');
});

test("un admin plateforme qui est aussi admin de la collectivité ne reçoit qu'un mail par demande", async () => {
  userById('u-admin-1').collectivities = [{ id: COL_A, role: 'admin', status: 'approved' }];

  const res = await call('POST', '/user/request-collectivity-access', 'u-demandeur', { collectivityId: COL_A });
  await settle();

  assert.equal(res.status, 200);
  assert.deepEqual(recipients(), ['admin-col@exemple.fr', 'admin1@exemple.fr', 'admin3@exemple.fr']);
  const toAdmin1 = emails.filter((e) => e.to[0].email === 'admin1@exemple.fr');
  assert.equal(toAdmin1.length, 1);
  assert.equal(toAdmin1[0].subject, "Nouvelle demande d'accès à votre collectivité");
});

test("les admins plateforme désactivés ne sont pas alertés (documents complets, sans .select(), QUAL-01)", async () => {
  userById('u-admin-1').status = 'inactive';

  const res = await call('POST', '/user/request-collectivity-access', 'u-demandeur', { collectivityId: COL_A });
  await settle();

  assert.equal(res.status, 200);
  assert.deepEqual(recipients(), ['admin-col@exemple.fr', 'admin3@exemple.fr']);
  assert.deepEqual(selects, []);
});

test("approbation d'un compte désactivé : pas de mail « accès ouvert »", async () => {
  userById('u-demandeur').status = 'inactive';
  userById('u-demandeur').collectivities = [{ id: COL_A, name: 'Territoire <A>', role: 'user', status: 'pending' }];

  const res = await setStatus('approved');
  await settle();

  assert.equal(res.status, 200);
  assert.equal(emails.length, 0);
});

test("les envois ne retardent pas la réponse HTTP (Brevo qui ne répond pas)", async () => {
  brevoHang = true;
  const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error('réponse retardée par les envois')), ms));

  userById('u-demandeur').collectivities = [{ id: COL_A, name: 'Territoire <A>', role: 'user', status: 'pending' }];
  const approval = await Promise.race([setStatus('approved'), timeout(1000)]);
  assert.equal(approval.status, 200);

  userById('u-demandeur').collectivities = [];
  const request = await Promise.race([call('POST', '/user/request-collectivity-access', 'u-demandeur', { collectivityId: COL_A }), timeout(1000)]);
  assert.equal(request.status, 200);
  assert.equal(userById('u-demandeur').collectivities[0].status, 'pending');

  const joined = await Promise.race([call('POST', '/user/request-collectivity-access', 'u-ae', { collectivityId: COL_A }), timeout(1000)]);
  assert.equal(joined.status, 200);
});

test("l'adresse du bouton est échappée dans le HTML", async () => {
  const previous = config.APP_URL;
  config.APP_URL = 'https://app.exemple.fr/?a=1&b="2"';
  try {
    userById('u-demandeur').collectivities = [{ id: COL_A, name: 'Territoire <A>', role: 'user', status: 'pending' }];
    await setStatus('approved');
    await settle();
    assert.ok(emails[0].html.includes('href="https://app.exemple.fr/?a=1&amp;b=&quot;2&quot;"'));
  } finally {
    config.APP_URL = previous;
  }
});

test("ADMIN_ALERT_RECIPIENTS défini : l'alerte part uniquement à cette liste, plus aux admins", async () => {
  config.ADMIN_ALERT_RECIPIENTS = ['gt1@exemple.fr', 'gt2@exemple.fr'];

  await call('POST', '/user/request-collectivity-access', 'u-demandeur', { collectivityId: COL_A });
  await settle();
  // Le mail existant aux admins de la collectivité est inchangé ; l'alerte ne va plus à admin1 ni admin3
  assert.deepEqual(recipients(), ['admin-col@exemple.fr', 'gt1@exemple.fr', 'gt2@exemple.fr']);
  const alert = emails.find((e) => e.to[0].email === 'gt1@exemple.fr');
  assert.equal(alert.subject, "Nouvelle demande d'accès à Territoire <A> (Evalud)");
  assert.ok(alert.html.includes('Bonjour,</p>'));

  emails = [];
  await call('POST', '/user/request-collectivity-access', 'u-ae', { collectivityId: COL_A });
  await settle();
  assert.deepEqual(recipients(), ['gt1@exemple.fr', 'gt2@exemple.fr']);
});

test("ADMIN_ALERT_RECIPIENTS : pas d'alerte à l'auteur, ni à un admin de collectivité déjà prévenu, ni en double", async () => {
  config.ADMIN_ALERT_RECIPIENTS = ['ADMIN-COL@exemple.fr', 'lea@exemple.fr', 'gt1@exemple.fr', 'GT1@exemple.fr'];

  await call('POST', '/user/request-collectivity-access', 'u-demandeur', { collectivityId: COL_A });
  await settle();
  assert.deepEqual(recipients(), ['admin-col@exemple.fr', 'gt1@exemple.fr']);
});

test('ADMIN_ALERT_RECIPIENTS : liste séparée par virgules ou points-virgules, espaces ignorés', () => {
  const saved = process.env.ADMIN_ALERT_RECIPIENTS;
  process.env.ADMIN_ALERT_RECIPIENTS = ' a@exemple.fr, b@exemple.fr ;, c@exemple.fr ';
  delete require.cache[require.resolve('../src/config')];
  const fresh = require('../src/config');
  assert.deepEqual(fresh.ADMIN_ALERT_RECIPIENTS, ['a@exemple.fr', 'b@exemple.fr', 'c@exemple.fr']);
  if (saved === undefined) delete process.env.ADMIN_ALERT_RECIPIENTS;
  else process.env.ADMIN_ALERT_RECIPIENTS = saved;
  delete require.cache[require.resolve('../src/config')];
});
