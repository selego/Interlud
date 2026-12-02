/* eslint-env node */
// Fiche d'une collectivité (GET /collectivity/:id) : réservée aux admins de la plateforme
// et aux membres approuvés de la collectivité (acteurs économiques rattachés compris).
// Lancer : npm test (aucune connexion MongoDB ni Microsoft Graph nécessaire, les modèles sont simulés en mémoire).
process.env.SECRET = 'test-secret';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

const User = require('../src/models/user');
const Collectivity = require('../src/models/collectivity');
const ERROR_CODES = require('../src/utils/errorCodes');

const users = {
  admin: { _id: 'u-admin', name: 'Admin', role: 'admin', collectivities: [] },
  memberA: { _id: 'u-member-a', name: 'Membre A', role: 'user', collectivities: [{ id: 'col-a', role: 'user', status: 'approved' }] },
  adminA: { _id: 'u-admin-a', name: 'Admin A', role: 'user', collectivities: [{ id: 'col-a', role: 'admin', status: 'approved' }] },
  pendingA: { _id: 'u-pending-a', name: 'En attente A', role: 'user', collectivities: [{ id: 'col-a', role: 'user', status: 'pending' }] },
  rejectedA: { _id: 'u-rejected-a', name: 'Refusé A', role: 'user', collectivities: [{ id: 'col-a', role: 'user', status: 'rejected' }] },
  memberB: { _id: 'u-member-b', name: 'Membre B', role: 'user', collectivities: [{ id: 'col-b', role: 'user', status: 'approved' }] },
  noCollectivity: { _id: 'u-none', name: 'Sans collectivité', role: 'user', collectivities: [] },
  aeA: { _id: 'u-ae-a', name: 'AE A', role: 'economic_actor', economic_actor_id: 'ea-1', collectivities: [{ id: 'col-a', role: 'economic_actor', status: 'approved' }] },
  aeB: { _id: 'u-ae-b', name: 'AE B', role: 'economic_actor', economic_actor_id: 'ea-2', collectivities: [{ id: 'col-b', role: 'economic_actor', status: 'approved' }] },
};

const collectivities = [
  { _id: 'col-a', name: 'Collectivité A' },
  { _id: 'col-b', name: 'Collectivité B' },
];

User.findOne = async (query) => Object.values(users).find((u) => u._id === query._id) || null;
Collectivity.findById = async (id) => collectivities.find((c) => c._id === id) || null;

let server;
let baseUrl;

const get = async (path, who) => {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: who ? { Authorization: `JWT ${jwt.sign({ _id: users[who]._id }, process.env.SECRET)}` } : {},
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (e) {
    json = null;
  }
  return { status: response.status, body: json };
};

before(async () => {
  const app = express();
  app.set('env', 'test');
  app.use(cookieParser());
  app.use(express.json());
  require('../src/services/passport')(app);
  app.use('/collectivity', require('../src/controllers/collectivity'));
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

describe('GET /collectivity/:id', () => {
  for (const who of ['admin', 'memberA', 'adminA', 'aeA']) {
    test(`fiche renvoyée pour ${who}`, async () => {
      const res = await get('/collectivity/col-a', who);
      assert.equal(res.status, 200);
      assert.equal(res.body.ok, true);
      assert.equal(res.body.data.name, 'Collectivité A');
    });
  }

  for (const who of ['memberB', 'aeB', 'pendingA', 'rejectedA', 'noCollectivity']) {
    test(`refusé pour ${who}`, async () => {
      const res = await get('/collectivity/col-a', who);
      assert.equal(res.status, 403);
      assert.deepEqual(res.body, { ok: false, code: ERROR_CODES.FORBIDDEN });
    });
  }

  test('id inconnu : 404 pour un admin', async () => {
    const res = await get('/collectivity/col-inconnue', 'admin');
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { ok: false, code: ERROR_CODES.NOT_FOUND });
  });

  test("id inconnu : 403 pour un compte qui n'en est pas membre", async () => {
    const res = await get('/collectivity/col-inconnue', 'memberA');
    assert.equal(res.status, 403);
  });

  test('refusé sans authentification', async () => {
    assert.equal((await get('/collectivity/col-a', null)).status, 401);
  });
});
