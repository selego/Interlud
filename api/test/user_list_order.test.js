/* eslint-env node */
// Liste des utilisateurs (administration) : les derniers inscrits remontent en haut, la pagination est conservée.
// Lancer : npm test (aucune connexion MongoDB nécessaire, le modèle est simulé en mémoire).
process.env.SECRET = 'test-secret';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

const User = require('../src/models/user');

const admin = {
  _id: 'u-admin',
  name: 'Admin',
  role: 'admin',
  collectivities: [],
};

// Utilisateurs dans l'ordre d'insertion (ordre naturel de la base), dates de création mélangées
const rows = [
  { _id: 'u1', name: 'Ancien', createdAt: new Date('2024-01-10') },
  { _id: 'u2', name: 'Récent', createdAt: new Date('2026-11-30') },
  { _id: 'u3', name: 'Moyen', createdAt: new Date('2025-06-01') },
  { _id: 'u4', name: 'Dernier inscrit', createdAt: new Date('2026-12-08') },
];

// Requête simulée : applique sort, skip et limit comme MongoDB (le tri avant la pagination)
const chain = () => {
  const state = { sort: {}, skip: 0, limit: Infinity };
  const query = {
    sort: (s) => ((state.sort = s), query),
    skip: (n) => ((state.skip = n), query),
    limit: (n) => ((state.limit = n), query),
    then: (resolve, reject) => {
      const sorted = [...rows];
      for (const [field, order] of Object.entries(state.sort).reverse()) sorted.sort((a, b) => (a[field] > b[field] ? order : a[field] < b[field] ? -order : 0));
      return Promise.resolve(sorted.slice(state.skip, state.skip + state.limit)).then(resolve, reject);
    },
  };
  return query;
};

User.findOne = async (query) => (query._id === admin._id ? admin : null);
User.find = () => chain();
User.countDocuments = async () => rows.length;

let server;
let baseUrl;

const post = async (body) => {
  const response = await fetch(`${baseUrl}/user/search`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `JWT ${jwt.sign({ _id: admin._id }, process.env.SECRET)}`,
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
};

before(async () => {
  const app = express();
  app.set('env', 'test');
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

describe('POST /user/search : tri par date de création décroissante', () => {
  test('les derniers inscrits remontent en haut', async () => {
    const res = await post({ sort: { createdAt: -1 } });
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.body.data.map((u) => u._id),
      ['u4', 'u2', 'u3', 'u1'],
    );
    assert.equal(res.body.total, 4);
  });

  test('la pagination suit le même ordre', async () => {
    const page1 = await post({ sort: { createdAt: -1 }, per_page: 2, page: 1 });
    const page2 = await post({ sort: { createdAt: -1 }, per_page: 2, page: 2 });
    assert.deepEqual(
      page1.body.data.map((u) => u._id),
      ['u4', 'u2'],
    );
    assert.deepEqual(
      page2.body.data.map((u) => u._id),
      ['u3', 'u1'],
    );
    assert.equal(page2.body.total, 4);
  });
});
