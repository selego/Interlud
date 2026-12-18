/* eslint-env node */
// La « Collectivité de démonstration » est toujours proposée en fin de liste (POST /collectivity/search),
// quels que soient le tri, la recherche et la page ; les autres collectivités gardent leur ordre.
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

const admin = { _id: 'u-admin', name: 'Admin', role: 'admin', collectivities: [] };

// La démo est la plus récente et la plus riche en actions : sans traitement, elle serait en tête
const collectivities = [
  { _id: 'c1', name: 'Alpha', createdAt: 1, actions: 3 },
  { _id: 'c2', name: 'Bravo', createdAt: 2, actions: 1 },
  { _id: 'c3', name: 'Charlie', createdAt: 3, actions: 2 },
  { _id: 'demo', name: DEMO_COLLECTIVITY_NAME, createdAt: 4, actions: 10 },
].map((c) => ({ ...c, toObject: () => ({ _id: c._id, name: c.name, createdAt: c.createdAt }) }));

// Interprète le sous-ensemble de requêtes Mongo utilisé par le contrôleur
const matches = (c, query) => {
  if (query.name && !new RegExp(query.name.$regex, query.name.$options).test(c.name)) return false;
  if (query.$nor && query.$nor.some((q) => q.name === c.name)) return false;
  if (query.name && typeof query.name === 'string' && query.name !== c.name) return false;
  return true;
};

Collectivity.countDocuments = async (query) => collectivities.filter((c) => matches(c, query)).length;
Collectivity.findOne = async (query) => collectivities.find((c) => matches(c, query)) || null;
Collectivity.find = (query) => {
  let result = collectivities.filter((c) => matches(c, query));
  let skip = 0;
  let limit = Infinity;
  const chain = {
    collation: () => chain,
    sort: (s) => {
      const [field, order] = Object.entries(s)[0];
      result = [...result].sort((a, b) => order * (a[field] > b[field] ? 1 : a[field] < b[field] ? -1 : 0));
      return chain;
    },
    skip: (n) => {
      skip = n;
      return chain;
    },
    limit: (n) => {
      limit = n;
      return chain;
    },
    then: (resolve, reject) => Promise.resolve(result.slice(skip, skip + limit)).then(resolve, reject),
  };
  return chain;
};
Action.aggregate = async () => collectivities.map((c) => ({ _id: c._id, count: c.actions }));
User.findOne = async (query) => (query._id === admin._id ? admin : null);

let server;
let baseUrl;

const search = async (body) => {
  const response = await fetch(`${baseUrl}/collectivity/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `JWT ${jwt.sign({ _id: admin._id }, process.env.SECRET)}` },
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

describe('POST /collectivity/search : collectivité de démonstration en fin de liste', () => {
  test('tri par défaut (ordre alphabétique) : la démo passe en dernier', async () => {
    const res = await search({});
    assert.equal(res.status, 200);
    assert.deepEqual(res.names, ['Alpha', 'Bravo', 'Charlie', DEMO_COLLECTIVITY_NAME]);
    assert.equal(res.total, 4);
  });

  test('tri par date de création : plus récentes en premier, démo en dernier', async () => {
    assert.deepEqual((await search({ sortBy: 'createdAt', sortOrder: 'desc' })).names, ['Charlie', 'Bravo', 'Alpha', DEMO_COLLECTIVITY_NAME]);
  });

  test('tri par nom : ordre alphabétique conservé, démo en dernier', async () => {
    assert.deepEqual((await search({ sortBy: 'name', sortOrder: 'asc' })).names, ['Alpha', 'Bravo', 'Charlie', DEMO_COLLECTIVITY_NAME]);
    assert.deepEqual((await search({ sortBy: 'name', sortOrder: 'desc' })).names, ['Charlie', 'Bravo', 'Alpha', DEMO_COLLECTIVITY_NAME]);
  });

  test('tri par nombre d’actions (liste admin) : la démo passe en dernier', async () => {
    const res = await search({ sortBy: 'action_count', sortOrder: 'desc', limit: 50, offset: 0 });
    assert.deepEqual(res.names, ['Alpha', 'Charlie', 'Bravo', DEMO_COLLECTIVITY_NAME]);
  });

  test('pagination : la démo n’apparaît que sur la dernière page, total inchangé', async () => {
    const page1 = await search({ sortBy: 'name', sortOrder: 'asc', limit: 2, offset: 0 });
    const page2 = await search({ sortBy: 'name', sortOrder: 'asc', limit: 2, offset: 2 });
    const page3 = await search({ sortBy: 'name', sortOrder: 'asc', limit: 2, offset: 4 });
    assert.deepEqual(page1.names, ['Alpha', 'Bravo']);
    assert.deepEqual(page2.names, ['Charlie', DEMO_COLLECTIVITY_NAME]);
    assert.deepEqual(page3.names, []);
    assert.equal(page1.total, 4);
    assert.equal(page2.total, 4);
  });

  test('pagination : la démo seule sur une page quand la précédente est pleine', async () => {
    const res = await search({ sortBy: 'name', sortOrder: 'asc', limit: 3, offset: 3 });
    assert.deepEqual(res.names, [DEMO_COLLECTIVITY_NAME]);
  });

  test('recherche : la démo reste en dernier si elle correspond, absente sinon', async () => {
    assert.deepEqual((await search({ search: 'a', sortBy: 'name', sortOrder: 'asc' })).names, ['Alpha', 'Bravo', 'Charlie', DEMO_COLLECTIVITY_NAME]);
    assert.deepEqual((await search({ search: 'char' })).names, ['Charlie']);
    assert.deepEqual((await search({ search: 'démonstration' })).names, [DEMO_COLLECTIVITY_NAME]);
  });
});
