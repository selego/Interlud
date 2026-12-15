/* eslint-env node */
// Tests SEC-10 (audit Adacis) : les notifications sont créées par le serveur (ou l'admin plateforme, avec un lien interne),
// et chacun ne lit, ne modifie et ne supprime que ses propres notifications.
// Lancer : npm test (aucune connexion MongoDB nécessaire, les modèles sont simulés en mémoire).
process.env.SECRET = 'test-secret';

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

const User = require('../src/models/user');
const Notification = require('../src/models/notification');
const ERROR_CODES = require('../src/utils/errorCodes');

const ALICE_ID = '64b7f0c2a1b2c3d4e5f60001';
const BOB_ID = '64b7f0c2a1b2c3d4e5f60002';
const NOTIF_BOB = '64b7f0c2a1b2c3d4e5f60100';
const users = {
  admin: { _id: 'u-admin', name: 'Admin', role: 'admin', collectivities: [] },
  alice: { _id: ALICE_ID, name: 'Alice', role: 'user', collectivities: [] },
};

let created;
let deleted;
let searched;
let bobNotification;

User.findOne = async (query) => Object.values(users).find((u) => u._id === query._id) || null;
Notification.create = async (payload) => {
  created.push(payload);
  return payload;
};
Notification.findById = async (id) => (id === NOTIF_BOB ? bobNotification : null);
Notification.deleteOne = async (query) => {
  deleted.push(query);
};
Notification.countDocuments = async () => 0;
Notification.find = (query) => {
  searched.push(query);
  const chain = { sort: () => chain, skip: () => chain, limit: () => chain, then: (resolve, reject) => Promise.resolve([]).then(resolve, reject) };
  return chain;
};

let server;
let baseUrl;

const call = async (method, path, who, body) => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `JWT ${jwt.sign({ _id: users[who]._id }, process.env.SECRET)}` },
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
  app.use('/notification', require('../src/controllers/notification'));
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

beforeEach(() => {
  created = [];
  deleted = [];
  searched = [];
  bobNotification = {
    _id: NOTIF_BOB,
    user_id: BOB_ID,
    message: 'Demande d\'accès',
    redirect: '/collectivity',
    set(values) {
      Object.assign(this, values);
    },
    async save() {},
  };
});

describe('SEC-10 : création des notifications', () => {
  test('un utilisateur ne peut pas créer de notification', async () => {
    const res = await call('POST', '/notification', 'alice', { title: 'x', message: 'Cliquez ici', user_id: BOB_ID, redirect: 'https://exemple.com' });
    assert.equal(res.status, 401);
    assert.deepEqual(created, []);
  });

  for (const redirect of ['https://exemple.com/connexion', '//exemple.com', '/\\exemple.com', 'javascript:alert(1)', { $ne: null }, '/\t/exemple.com', '/\n/exemple.com', '/\r/exemple.com', '/\x00/exemple.com', '/\x7f/exemple.com', '/collectivity\\x', '/.//exemple.com']) {
    test(`l'admin plateforme ne peut pas créer de lien externe (${JSON.stringify(redirect)})`, async () => {
      const res = await call('POST', '/notification', 'admin', { message: 'Bonjour', user_id: BOB_ID, redirect });
      assert.equal(res.status, 400);
      assert.equal(res.body.code, ERROR_CODES.INVALID_BODY);
      assert.deepEqual(created, []);
    });
  }

  test('l\'admin plateforme crée une notification avec un lien interne, champs filtrés', async () => {
    const res = await call('POST', '/notification', 'admin', { message: 'Bonjour', user_id: BOB_ID, redirect: '/collectivity?collectivityId=1', user_name: 'Usurpé', read_at: '2026-01-01' });
    assert.equal(res.status, 200);
    assert.deepEqual(created, [{ message: 'Bonjour', user_id: BOB_ID, redirect: '/collectivity?collectivityId=1' }]);
  });

  test('message ou destinataire invalide : refusé', async () => {
    assert.equal((await call('POST', '/notification', 'admin', { message: { $ne: null }, user_id: BOB_ID })).status, 400);
    assert.equal((await call('POST', '/notification', 'admin', { message: 'Bonjour', user_id: { $ne: null } })).status, 400);
    assert.deepEqual(created, []);
  });
});

describe('SEC-10 : accès aux notifications des autres', () => {
  test('la recherche d\'un utilisateur est limitée à ses notifications', async () => {
    const res = await call('POST', '/notification/search', 'alice', { user_id: BOB_ID });
    assert.equal(res.status, 200);
    assert.equal(searched[0].user_id, ALICE_ID);
  });

  test('la recherche sans destinataire est aussi limitée à ses notifications', async () => {
    await call('POST', '/notification/search', 'alice', {});
    assert.equal(searched[0].user_id, ALICE_ID);
  });

  test('lecture de la notification d\'un autre : refusée', async () => {
    assert.equal((await call('GET', `/notification/${NOTIF_BOB}`, 'alice')).status, 403);
  });

  test('suppression de la notification d\'un autre : refusée', async () => {
    assert.equal((await call('DELETE', `/notification/${NOTIF_BOB}`, 'alice')).status, 403);
    assert.deepEqual(deleted, []);
  });

  test('modification par l\'admin : seule la date de lecture change', async () => {
    const res = await call('PUT', `/notification/${NOTIF_BOB}`, 'admin', { read_at: '2026-01-01', redirect: 'https://exemple.com', message: 'Autre' });
    assert.equal(res.status, 200);
    assert.equal(bobNotification.redirect, '/collectivity');
    assert.equal(bobNotification.message, 'Demande d\'accès');
  });
});
