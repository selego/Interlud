/* eslint-env node */
// Sans tri demandé, POST /collectivity/search renvoie les collectivités par ordre alphabétique (A→Z, accents français
// classés avec leur lettre de base), la « Collectivité de démonstration » restant en fin de liste, page comprise.
// Lancer : npm test (aucune connexion MongoDB nécessaire, les modèles sont simulés en mémoire).
process.env.SECRET = 'test-secret';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

const User = require('../src/models/user');
const Action = require('../src/models/action');
const Collectivity = require('../src/models/collectivity');
const { DEMO_COLLECTIVITY_NAME } = require('../src/utils/constants');

const user = { _id: 'u-user', name: 'Utilisateur', role: 'user', collectivities: [] };

// Ordre de création volontairement différent de l'ordre alphabétique ; « Évry » doit être classée avec les « E »
const collectivities = [
  { _id: 'c1', name: 'Fréjus', createdAt: 1 },
  { _id: 'c2', name: 'Évry', createdAt: 2 },
  { _id: 'c3', name: 'Angers', createdAt: 3 },
  { _id: 'demo', name: DEMO_COLLECTIVITY_NAME, createdAt: 4 },
  { _id: 'c4', name: 'Dunkerque', createdAt: 5 },
  { _id: 'c5', name: 'Brest', createdAt: 6 },
].map((c) => ({ ...c, toObject: () => ({ _id: c._id, name: c.name, createdAt: c.createdAt }) }));

const matches = (c, query) => {
  if (query.name && typeof query.name === 'object' && !new RegExp(query.name.$regex, query.name.$options).test(c.name)) return false;
  if (query.name && typeof query.name === 'string' && query.name !== c.name) return false;
  if (query.$nor && query.$nor.some((q) => q.name === c.name)) return false;
  return true;
};

// Comme MongoDB : comparaison binaire des chaînes (« É » après « Z »), sauf si une collation française est demandée
Collectivity.countDocuments = async (query) => collectivities.filter((c) => matches(c, query)).length;
Collectivity.findOne = async (query) => collectivities.find((c) => matches(c, query)) || null;
Collectivity.find = (query) => {
  const state = { sort: {}, skip: 0, limit: Infinity, locale: null };
  const chain = {
    collation: (c) => ((state.locale = c.locale), chain),
    sort: (s) => ((state.sort = s), chain),
    skip: (n) => ((state.skip = n), chain),
    limit: (n) => ((state.limit = n), chain),
    then: (resolve, reject) => {
      const [field, order] = Object.entries(state.sort)[0];
      const compare = (a, b) => (typeof a === 'string' && state.locale ? a.localeCompare(b, state.locale) : a > b ? 1 : a < b ? -1 : 0);
      const sorted = collectivities.filter((c) => matches(c, query)).sort((a, b) => order * compare(a[field], b[field]));
      return Promise.resolve(sorted.slice(state.skip, state.skip + state.limit)).then(resolve, reject);
    },
  };
  return chain;
};
Action.aggregate = async () => [];
User.findOne = async (query) => (query._id === user._id ? user : null);

let server;
let baseUrl;

const search = async (body) => {
  const response = await fetch(`${baseUrl}/collectivity/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `JWT ${jwt.sign({ _id: user._id }, process.env.SECRET)}` },
    body: JSON.stringify(body),
  });
  const json = await response.json();
  return { status: response.status, names: json.data.map((c) => c.name), total: json.total };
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

describe('POST /collectivity/search : ordre alphabétique par défaut', () => {
  test('sans tri : A→Z avec les accents français, démo en dernier', async () => {
    const res = await search({});
    assert.equal(res.status, 200);
    assert.deepEqual(res.names, ['Angers', 'Brest', 'Dunkerque', 'Évry', 'Fréjus', DEMO_COLLECTIVITY_NAME]);
    assert.equal(res.total, 6);
  });

  test('sans tri, avec recherche (sélecteur, en-tête) : ordre alphabétique', async () => {
    assert.deepEqual((await search({ search: 'r', limit: 20 })).names, ['Angers', 'Brest', 'Dunkerque', 'Évry', 'Fréjus', DEMO_COLLECTIVITY_NAME]);
  });

  test('sans tri, paginé : ordre alphabétique continu, démo sur la dernière page seulement', async () => {
    assert.deepEqual((await search({ limit: 4, offset: 0 })).names, ['Angers', 'Brest', 'Dunkerque', 'Évry']);
    assert.deepEqual((await search({ limit: 4, offset: 4 })).names, ['Fréjus', DEMO_COLLECTIVITY_NAME]);
    assert.deepEqual((await search({ limit: 4, offset: 8 })).names, []);
  });

  test('tri explicite conservé : plus récentes en premier', async () => {
    assert.deepEqual((await search({ sortBy: 'createdAt', sortOrder: 'desc' })).names, ['Brest', 'Dunkerque', 'Angers', 'Évry', 'Fréjus', DEMO_COLLECTIVITY_NAME]);
  });
});
