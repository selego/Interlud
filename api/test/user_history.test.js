/* eslint-env node */
// Date de première connexion (posée une seule fois) et historique d'un utilisateur réservé au super admin.
// Lancer : npm test (aucune connexion MongoDB nécessaire, les modèles sont simulés en mémoire).
process.env.SECRET = 'test-secret';
process.env.ENVIRONMENT = 'production';

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const User = require('../src/models/user');
const Log = require('../src/models/log');
const UserActionRight = require('../src/models/user_action_right');
const Collectivity = require('../src/models/collectivity');
const EconomicActor = require('../src/models/economic_actor');
const { errorHandler } = require('../src/services/errorHandler');
const { backfillFirstLoginAt, firstLoginAt } = require('../src/utils/firstLogin');

const PASSWORD = 'MotDePasse-Correct-123!';
const PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 4);
const ADMIN_ID = '64b000000000000000000001';
const USER_ID = '64b000000000000000000002';
const LEGACY_ID = '64b000000000000000000003';
const INVITED_ID = '64b000000000000000000004';
const CREATED = new Date('2024-01-10T08:00:00Z');
const ACCEPTED = new Date('2024-02-01T09:00:00Z');
const FIRST = new Date('2024-03-01T10:00:00Z');

// ---------- Modèles simulés ----------
let users;
let logQueries;

const makeUser = (fields) => {
  const doc = {
    password: PASSWORD_HASH,
    collectivities: [],
    createdAt: CREATED,
    comparePassword(p) {
      return bcrypt.compare(p, this.password);
    },
    set(values) {
      Object.assign(this, values);
    },
    save: async () => doc,
    toJSON() {
      return { _id: this._id, email: this.email, role: this.role };
    },
    ...fields,
  };
  return doc;
};

const findUser = (query) => users.find((u) => (query.email ? u.email === query.email && (query.invitation_token === undefined || u.invitation_token === query.invitation_token) : u._id === String(query._id))) || null;
User.findOne = async (query) => findUser(query);
User.findById = async (id) => findUser({ _id: id });
UserActionRight.find = async () => [];
Collectivity.findById = async () => null;
Collectivity.findOne = async () => null;
EconomicActor.findById = async () => null;

Log.countDocuments = async (query) => {
  logQueries.push({ count: query });
  return 45;
};
Log.find = (query) => {
  const chain = { query };
  logQueries.push(chain);
  chain.sort = (sort) => Object.assign(chain, { sortArg: sort });
  chain.skip = (skip) => Object.assign(chain, { skipArg: skip });
  chain.limit = async (limit) => {
    chain.limitArg = limit;
    return [{ _id: 'log-1', user_id: query.user_id, field: 'value', operation: 'update' }];
  };
  return chain;
};

// ---------- Serveur de test ----------
let server;
let baseUrl;

const request = async (method, path, { body, token } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `JWT ${token}`;
  const response = await fetch(`${baseUrl}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (e) {
    json = null;
  }
  return { status: response.status, body: json };
};

const tokenFor = (id) => jwt.sign({ _id: id }, 'test-secret', { expiresIn: '1h' });
const byId = (id) => users.find((u) => u._id === id);

before(async () => {
  const app = express();
  app.use(cookieParser());
  app.use(express.json());
  require('../src/services/passport')(app);
  app.use('/user', require('../src/controllers/user'));
  app.use(errorHandler('test'));
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

beforeEach(() => {
  logQueries = [];
  users = [
    makeUser({ _id: ADMIN_ID, email: 'admin@exemple.fr', role: 'admin', status: 'active' }),
    makeUser({ _id: USER_ID, email: 'nouveau@exemple.fr', role: 'user', status: 'active' }),
    makeUser({ _id: LEGACY_ID, email: 'ancien@exemple.fr', role: 'user', status: 'active', invitation_accepted_at: ACCEPTED, last_login_at: new Date('2024-06-01T00:00:00Z') }),
    makeUser({
      _id: INVITED_ID,
      email: 'invite@exemple.fr',
      role: 'user',
      status: 'active',
      password: '',
      invitation_token: 'jeton-invitation',
      invitation_token_expires: new Date(Date.now() + 3600000),
    }),
  ];
});

describe('Date de première connexion : logique pure', () => {
  test('reprise : acceptation de l\'invitation, sinon création, rien pour un compte jamais connecté', () => {
    const last = new Date('2024-06-01T00:00:00Z');
    assert.equal(backfillFirstLoginAt({ last_login_at: last, invitation_accepted_at: ACCEPTED, createdAt: CREATED }), ACCEPTED);
    assert.equal(backfillFirstLoginAt({ last_login_at: last, createdAt: CREATED }), CREATED);
    assert.equal(backfillFirstLoginAt({ invitation_accepted_at: ACCEPTED, createdAt: CREATED }), null);
    assert.equal(backfillFirstLoginAt({ first_login_at: FIRST, last_login_at: last, createdAt: CREATED }), null);
  });

  test('une date déjà posée n\'est jamais écrasée', () => {
    const now = new Date('2025-01-01T00:00:00Z');
    assert.equal(firstLoginAt({ first_login_at: FIRST, last_login_at: now }, now), FIRST);
    assert.equal(firstLoginAt({ createdAt: CREATED }, now), now);
  });
});

describe('Date de première connexion : routes de connexion', () => {
  test('connexion par mot de passe : posée à la première, conservée ensuite', async () => {
    const first = await request('POST', '/user/signin', { body: { email: 'nouveau@exemple.fr', password: PASSWORD } });
    assert.equal(first.status, 200);
    const firstLogin = byId(USER_ID).first_login_at;
    assert.ok(firstLogin instanceof Date);
    assert.equal(byId(USER_ID).last_login_at.getTime(), firstLogin.getTime());

    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await request('POST', '/user/signin', { body: { email: 'nouveau@exemple.fr', password: PASSWORD } });
    assert.equal(second.status, 200);
    assert.equal(byId(USER_ID).first_login_at, firstLogin);
    assert.ok(byId(USER_ID).last_login_at > firstLogin);
  });

  test('acceptation d\'une invitation : posée', async () => {
    const accepted = await request('POST', '/user/invite-accepted', {
      body: { email: 'invite@exemple.fr', password: PASSWORD, name: 'Invité', invitation_token: 'jeton-invitation' },
    });
    assert.equal(accepted.status, 200);
    assert.ok(byId(INVITED_ID).first_login_at instanceof Date);
  });

  test('reprise de session d\'un compte connecté avant le champ : date reprise, pas la date du jour', async () => {
    const session = await request('GET', '/user/signin_token', { token: tokenFor(LEGACY_ID) });
    assert.equal(session.status, 200);
    assert.equal(byId(LEGACY_ID).first_login_at, ACCEPTED);
  });
});

describe('Historique d\'un utilisateur', () => {
  test('refusé sans jeton et pour un non-admin', async () => {
    const anonymous = await request('GET', `/user/${USER_ID}/history`);
    assert.equal(anonymous.status, 401);
    const nonAdmin = await request('GET', `/user/${USER_ID}/history`, { token: tokenFor(USER_ID) });
    assert.equal(nonAdmin.status, 401);
    assert.equal(logQueries.length, 0);
  });

  test('super admin : dates du compte et modifications paginées, les plus récentes d\'abord', async () => {
    byId(LEGACY_ID).first_login_at = FIRST;
    byId(LEGACY_ID).invitation_sent_at = CREATED;
    const response = await request('GET', `/user/${LEGACY_ID}/history?page=2`, { token: tokenFor(ADMIN_ID) });
    assert.equal(response.status, 200);
    assert.equal(response.body.ok, true);
    const { dates, logs, total, page, per_page } = response.body.data;
    assert.deepEqual(dates, {
      created_at: CREATED.toISOString(),
      invitation_sent_at: CREATED.toISOString(),
      invitation_accepted_at: ACCEPTED.toISOString(),
      first_login_at: FIRST.toISOString(),
      last_login_at: '2024-06-01T00:00:00.000Z',
      status: 'active',
    });
    assert.equal(logs.length, 1);
    assert.equal(total, 45);
    assert.equal(page, 2);
    assert.equal(per_page, 20);

    const find = logQueries.find((q) => q.query);
    assert.deepEqual(find.query, { user_id: LEGACY_ID });
    assert.deepEqual(find.sortArg, { date: -1, _id: -1 });
    assert.equal(find.skipArg, 20);
    assert.equal(find.limitArg, 20);
  });

  test('utilisateur inconnu ou identifiant invalide : 404', async () => {
    const unknown = await request('GET', '/user/64b0000000000000000000ff/history', { token: tokenFor(ADMIN_ID) });
    assert.equal(unknown.status, 404);
    const invalid = await request('GET', '/user/pas-un-id/history', { token: tokenFor(ADMIN_ID) });
    assert.equal(invalid.status, 404);
  });
});

describe('Date de première connexion : jamais écrasée par une mise à jour de profil', () => {
  test('super admin : PUT /user/:id avec first_login_at et last_login_at les ignore', async () => {
    byId(LEGACY_ID).first_login_at = FIRST;
    const response = await request('PUT', `/user/${LEGACY_ID}`, {
      token: tokenFor(ADMIN_ID),
      body: { name: 'Nouveau nom', first_login_at: null, last_login_at: '2020-01-01T00:00:00Z' },
    });
    assert.equal(response.status, 200);
    assert.equal(byId(LEGACY_ID).name, 'Nouveau nom');
    assert.equal(byId(LEGACY_ID).first_login_at, FIRST);
    assert.equal(byId(LEGACY_ID).last_login_at.toISOString(), '2024-06-01T00:00:00.000Z');
  });
});
