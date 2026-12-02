/* eslint-env node */
// Page « Ressources » : lecture pour tout utilisateur connecté, écriture réservée à l'administrateur, liens http(s) uniquement.
// Lancer : npm test (aucune connexion MongoDB nécessaire, le modèle est simulé en mémoire).
process.env.SECRET = 'test-secret';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

const User = require('../src/models/user');
const Resource = require('../src/models/resource');

const RES_1 = '64f000000000000000000001';
const RES_2 = '64f000000000000000000002';
const RES_3 = '64f000000000000000000003';

// ---------- Utilisateurs simulés ----------
const users = {
  admin: { _id: 'u-admin', name: 'Admin', role: 'admin', collectivities: [] },
  member: { _id: 'u-member', name: 'Membre A', role: 'user', collectivities: [] },
  ae: { _id: 'u-ae', name: 'AE', role: 'economic_actor', collectivities: [] },
};

// ---------- Modèle simulé ----------
let resources;

const makeResource = (data) => {
  const doc = { ...data };
  doc.set = (values) => Object.assign(doc, values);
  doc.save = async () => doc;
  return doc;
};

User.findOne = async (query) => Object.values(users).find((u) => u._id === query._id) || null;
// Tri par ordre comme la vraie requête ; find() est attendu directement (ids seuls) ou suivi de sort()
const sortedResources = () => [...resources].sort((a, b) => a.order - b.order);
Resource.find = () => {
  const query = Promise.resolve(sortedResources());
  query.sort = async () => sortedResources();
  return query;
};
Resource.bulkWrite = async (operations) => {
  for (const { updateOne } of operations) {
    const resource = resources.find((r) => r._id === updateOne.filter._id);
    if (resource) Object.assign(resource, updateOne.update.$set);
  }
};
Resource.findOne = () => ({ sort: async () => resources[resources.length - 1] || null });
Resource.findById = async (id) => resources.find((r) => r._id === id) || null;
Resource.findByIdAndDelete = async (id) => {
  const resource = resources.find((r) => r._id === id) || null;
  resources = resources.filter((r) => r._id !== id);
  return resource;
};
Resource.create = async (values) => {
  const resource = makeResource({ _id: `new-${resources.length}`, ...values });
  resources.push(resource);
  return resource;
};

// ---------- Serveur de test ----------
let server;
let baseUrl;

const call = async (method, path, who, body) => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: `JWT ${jwt.sign({ _id: users[who]._id }, process.env.SECRET)}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json().catch(() => null) };
};

before(async () => {
  const app = express();
  app.set('env', 'test');
  app.use(cookieParser());
  app.use(express.json());
  require('../src/services/passport')(app);
  app.use('/resource', require('../src/controllers/resource'));
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

beforeEach(() => {
  resources = [makeResource({ _id: RES_1, title: 'Replay', url: 'https://example.org/replay', order: 0 })];
});

test('Lecture : collectivité, acteur économique et admin voient la liste ; sans connexion, refus', async () => {
  for (const who of ['member', 'ae', 'admin']) {
    const res = await call('POST', '/resource/search', who, {});
    assert.equal(res.status, 200, who);
    assert.equal(res.body.data.length, 1, who);
  }
  assert.equal((await call('POST', '/resource/search', null, {})).status, 401);
});

test('Écriture refusée aux non-admins (création, modification, suppression)', async () => {
  for (const who of ['member', 'ae', null]) {
    assert.equal((await call('POST', '/resource', who, { title: 'x', url: 'https://example.org' })).status, 401, `création ${who}`);
    assert.equal((await call('PUT', `/resource/${RES_1}`, who, { title: 'pirate' })).status, 401, `modification ${who}`);
    assert.equal((await call('DELETE', `/resource/${RES_1}`, who)).status, 401, `suppression ${who}`);
  }
  assert.equal(resources.length, 1);
  assert.equal(resources[0].title, 'Replay');
});

test('Admin : création en fin de liste, modification, suppression', async () => {
  const created = await call('POST', '/resource', 'admin', { title: 'Guide', url: 'https://example.org/guide.pdf', role: 'admin' });
  assert.equal(created.status, 200);
  assert.equal(created.body.data.order, 1);
  assert.equal(created.body.data.role, undefined);

  // L'ordre envoyé à la modification est ignoré (il ne change que par /reorder)
  const updated = await call('PUT', `/resource/${RES_1}`, 'admin', { title: 'Replay du webinaire', order: 2 });
  assert.equal(updated.status, 200);
  assert.equal(resources[0].title, 'Replay du webinaire');
  assert.equal(resources[0].order, 0);

  assert.equal((await call('DELETE', `/resource/${RES_1}`, 'admin')).status, 200);
  assert.equal(resources.some((r) => r._id === RES_1), false);
});

test('Lien invalide refusé (autre protocole, casse, espaces, data:, sans protocole, texte, sans « // »), titre obligatoire', async () => {
  for (const url of [
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    '  javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    '//exemple.fr',
    'https:// exemple.fr',
    'ftp://example.org',
    'pas une url',
    'https:example.org',
  ]) {
    const res = await call('POST', '/resource', 'admin', { title: 'x', url });
    assert.equal(res.status, 400, url);
    assert.match(res.body.code, /Lien invalide/, url);
    assert.equal((await call('PUT', `/resource/${RES_1}`, 'admin', { url })).status, 400, url);
  }
  assert.equal((await call('POST', '/resource', 'admin', { url: 'https://example.org' })).status, 400);
  assert.equal(resources[0].url, 'https://example.org/replay');
});

const threeResources = () => {
  resources = [
    makeResource({ _id: RES_1, title: 'A', url: 'https://example.org/a', order: 0 }),
    makeResource({ _id: RES_2, title: 'B', url: 'https://example.org/b', order: 1 }),
    makeResource({ _id: RES_3, title: 'C', url: 'https://example.org/c', order: 2 }),
  ];
};

test('Réordonnancement réservé à l\'administrateur', async () => {
  threeResources();
  for (const who of ['member', 'ae', null]) {
    assert.equal((await call('PUT', '/resource/reorder', who, { ids: [RES_3, RES_2, RES_1] })).status, 401, `${who}`);
  }
  assert.deepEqual(sortedResources().map((r) => r._id), [RES_1, RES_2, RES_3]);
});

test('Réordonnancement : une seule requête, ordre renvoyé et enregistré', async () => {
  threeResources();
  const res = await call('PUT', '/resource/reorder', 'admin', { ids: [RES_2, RES_1, RES_3] });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data.map((r) => r._id), [RES_2, RES_1, RES_3]);
  assert.deepEqual(res.body.data.map((r) => r.order), [0, 1, 2]);
  assert.deepEqual(sortedResources().map((r) => r._id), [RES_2, RES_1, RES_3]);
});

test('Réordonnancement : liste périmée ou invalide refusée, aucun rang modifié', async () => {
  threeResources();
  const outdated = [
    [RES_2, RES_1], // ressource manquante (ajoutée entre-temps)
    [RES_2, RES_1, RES_3, '64f000000000000000000009'], // ressource en trop (supprimée entre-temps)
    [RES_2, RES_1, '64f000000000000000000009'], // ressource inconnue
  ];
  for (const ids of outdated) {
    const res = await call('PUT', '/resource/reorder', 'admin', { ids });
    assert.equal(res.status, 409, ids.join(','));
    assert.match(res.body.code, /a changé entre-temps/);
  }
  for (const ids of [[RES_1, RES_1, RES_2], [RES_1, 'pas-un-id', RES_3], 'RES_1', undefined]) {
    assert.equal((await call('PUT', '/resource/reorder', 'admin', { ids })).status, 400, String(ids));
  }
  assert.deepEqual(resources.map((r) => r.order), [0, 1, 2]);
});
