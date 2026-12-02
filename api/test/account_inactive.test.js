/* eslint-env node */
// Compte au statut « inactive » : connexion refusée et jetons déjà émis rejetés. Un compte sans statut reste actif.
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
const UserActionRight = require('../src/models/user_action_right');
const Collectivity = require('../src/models/collectivity');
const EconomicActor = require('../src/models/economic_actor');
const ERROR_CODES = require('../src/utils/errorCodes');
const config = require('../src/config');
const { errorHandler } = require('../src/services/errorHandler');

const PASSWORD = 'MotDePasse-Correct-123!';
const PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 4);

// ---------- Modèles simulés ----------
let users;

const makeUser = (fields) => {
  const doc = {
    password: PASSWORD_HASH,
    collectivities: [],
    comparePassword(p) {
      return bcrypt.compare(p, this.password);
    },
    set(values) {
      Object.assign(this, values);
    },
    save: async () => doc,
    toJSON() {
      return { _id: this._id, email: this.email, role: this.role, status: this.status };
    },
    ...fields,
  };
  return doc;
};

User.findOne = async (query) => users.find((u) => (query.email ? u.email === query.email : u._id === String(query._id))) || null;
UserActionRight.find = async () => [];
Collectivity.findById = async () => null;
Collectivity.findOne = async () => null;
EconomicActor.findById = async () => null;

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
  users = [
    makeUser({ _id: 'u-inactif', email: 'inactif@exemple.fr', role: 'user', status: 'inactive' }),
    makeUser({ _id: 'u-sans-statut', email: 'sans-statut@exemple.fr', role: 'user' }),
    makeUser({ _id: 'u-admin-inactif', email: 'admin-inactif@exemple.fr', role: 'admin', status: 'inactive' }),
  ];
});

describe('Compte inactif', () => {
  test('la connexion est refusée avec le code dédié, après vérification du mot de passe', async () => {
    const refused = await request('POST', '/user/signin', { body: { email: 'inactif@exemple.fr', password: PASSWORD } });
    assert.equal(refused.status, 403);
    assert.deepEqual(refused.body, { ok: false, code: ERROR_CODES.ACCOUNT_INACTIVE });

    const wrongPassword = await request('POST', '/user/signin', { body: { email: 'inactif@exemple.fr', password: 'faux' } });
    assert.equal(wrongPassword.status, 401);
    assert.equal(wrongPassword.body.code, ERROR_CODES.EMAIL_OR_PASSWORD_INVALID);
  });

  test('un jeton déjà émis est rejeté (stratégies user et admin)', async () => {
    const user = await request('GET', '/user/signin_token', { token: tokenFor('u-inactif') });
    assert.equal(user.status, 401);
    assert.deepEqual(user.body, { ok: false, code: ERROR_CODES.ACCOUNT_INACTIVE });

    const admin = await request('POST', '/user/search', { token: tokenFor('u-admin-inactif'), body: {} });
    assert.equal(admin.status, 401);
    assert.deepEqual(admin.body, { ok: false, code: ERROR_CODES.ACCOUNT_INACTIVE });
  });

  test('en développement aussi, un mauvais mot de passe ne révèle pas le statut inactif', async () => {
    config.ENVIRONMENT = 'development';
    try {
      const wrongPassword = await request('POST', '/user/signin', { body: { email: 'inactif@exemple.fr', password: 'faux' } });
      assert.equal(wrongPassword.status, 401);
      assert.equal(wrongPassword.body.code, ERROR_CODES.EMAIL_OR_PASSWORD_INVALID);

      const refused = await request('POST', '/user/signin', { body: { email: 'inactif@exemple.fr', password: PASSWORD } });
      assert.equal(refused.status, 403);
      assert.deepEqual(refused.body, { ok: false, code: ERROR_CODES.ACCOUNT_INACTIVE });

      // Comportement de développement inchangé pour un compte actif : connexion sans mot de passe correct
      const devSignin = await request('POST', '/user/signin', { body: { email: 'sans-statut@exemple.fr', password: 'faux' } });
      assert.equal(devSignin.status, 200);
    } finally {
      config.ENVIRONMENT = 'production';
    }
  });

  test('le statut inactif prime sur le contrôle de rôle (stratégies user et admin)', async () => {
    // Compte rétrogradé (plus admin) et désactivé : la stratégie admin renvoie le code dédié, pas un 401 générique
    const demoted = await request('DELETE', '/user/u-sans-statut', { token: tokenFor('u-inactif') });
    assert.equal(demoted.status, 401);
    assert.deepEqual(demoted.body, { ok: false, code: ERROR_CODES.ACCOUNT_INACTIVE });

    // Admin désactivé sur une route de la seule stratégie user
    const adminOnUserRoute = await request('POST', '/user/reset_password', { token: tokenFor('u-admin-inactif'), body: {} });
    assert.equal(adminOnUserRoute.status, 401);
    assert.deepEqual(adminOnUserRoute.body, { ok: false, code: ERROR_CODES.ACCOUNT_INACTIVE });
  });

  test('un compte sans statut en base reste actif', async () => {
    const signin = await request('POST', '/user/signin', { body: { email: 'sans-statut@exemple.fr', password: PASSWORD } });
    assert.equal(signin.status, 200);
    const session = await request('GET', '/user/signin_token', { token: tokenFor('u-sans-statut') });
    assert.equal(session.status, 200);
    assert.equal(session.body.ok, true);
  });
});
