/* eslint-env node */
// Tests SEC-07 (audit Adacis) : les identifiants utilisés comme filtres de recherche n'acceptent que des chaînes d'ObjectId.
// Un objet ({ $ne: null }), un tableau ou un nombre est refusé avec 400 INVALID_BODY, sans aucune lecture en base.
// Lancer : npm test (aucune connexion MongoDB nécessaire, les modèles sont simulés en mémoire).
process.env.SECRET = 'test-secret';

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

const User = require('../src/models/user');
const Action = require('../src/models/action');
const EconomicActor = require('../src/models/economic_actor');
const IndicatorValue = require('../src/models/indicator_value');
const Log = require('../src/models/log');
const UserActionRight = require('../src/models/user_action_right');
const Notification = require('../src/models/notification');
const Indicator = require('../src/models/indicator');
const { isInvalidId, isInvalidIdList } = require('../src/utils/search');
const ERROR_CODES = require('../src/utils/errorCodes');

const ID = '64b7f0c2a1b2c3d4e5f60718';
const admin = { _id: 'u-admin', name: 'Admin', role: 'admin', collectivities: [] };

// Requêtes reçues par les modèles simulés : vide tant que rien n'a été lu
let reads;

const chain = () => {
  const query = {
    sort: () => query,
    skip: () => query,
    limit: () => query,
    collation: () => query,
    then: (resolve, reject) => Promise.resolve([]).then(resolve, reject),
  };
  return query;
};

for (const Model of [Action, EconomicActor, IndicatorValue, Log, UserActionRight, Notification, Indicator]) {
  Model.find = (query) => {
    reads.push(query);
    return chain();
  };
  Model.countDocuments = async (query) => {
    reads.push(query);
    return 0;
  };
}
Action.findById = async (id) => {
  reads.push({ _id: id });
  return null;
};
User.findOne = async (query) => (query._id === admin._id ? admin : null);
User.find = (query) => {
  reads.push(query);
  return chain();
};
User.countDocuments = async (query) => {
  reads.push(query);
  return 0;
};

let server;
let baseUrl;

const post = async (path, body) => {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `JWT ${jwt.sign({ _id: admin._id }, process.env.SECRET)}` },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
};

before(async () => {
  const app = express();
  app.set('env', 'test');
  app.use(cookieParser());
  app.use(express.json());
  require('../src/services/passport')(app);
  app.use('/user', require('../src/controllers/user'));
  app.use('/action', require('../src/controllers/action'));
  app.use('/economic_actor', require('../src/controllers/economic_actor'));
  app.use('/indicator_value', require('../src/controllers/indicator_value'));
  app.use('/log', require('../src/controllers/log'));
  app.use('/user_action_right', require('../src/controllers/user_action_right'));
  app.use('/notification', require('../src/controllers/notification'));
  app.use('/indicator', require('../src/controllers/indicator'));
  app.use('/excel', require('../src/controllers/excel'));
  app.use('/dashboard', require('../src/controllers/dashboard'));
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

beforeEach(() => {
  reads = [];
});

describe('SEC-07 : validation des identifiants', () => {
  test('isInvalidId : chaîne d\'ObjectId ou absent uniquement', () => {
    for (const ok of [undefined, null, '', ID]) assert.equal(isInvalidId(ok), false);
    for (const ko of [{ $ne: null }, [ID], 12, true, 'pas-un-id', { $gt: '' }]) assert.equal(isInvalidId(ko), true);
  });

  test('isInvalidIdList : tableau de chaînes d\'ObjectId ou absent uniquement', () => {
    for (const ok of [undefined, null, [], [ID]]) assert.equal(isInvalidIdList(ok), false);
    for (const ko of [{ $ne: null }, ID, [{ $ne: null }], [ID, 3], { $exists: true }]) assert.equal(isInvalidIdList(ko), true);
  });
});

// Chaque route, avec ses champs d'identifiant et le corps minimal attendu par ailleurs
const routes = [
  { path: '/action/search', fields: ['collectivity_id', 'action_parent_id'], lists: ['collectivity_ids'] },
  { path: '/indicator_value/search', fields: ['indicator_id', 'action_id', 'collectivity_id', 'indicator_value_collectivity_id', 'economic_actor_id'], lists: ['indicator_ids', 'indicator_value_collectivity_ids'] },
  { path: '/indicator_value/stats', fields: ['action_id', 'economic_actor_id'], base: { action_id: ID } },
  { path: '/indicator_value/condition_values', fields: ['collectivity_id', 'economic_actor_id'], base: { collectivity_id: ID, excel_indicator_ids: ['A1'] } },
  { path: '/indicator_value/check-general-data-completion', fields: ['collectivity_id', 'economic_actor_id'], base: { collectivity_id: ID } },
  { path: '/economic_actor/search', fields: ['collectivity_id'] },
  { path: '/user/search', fields: ['collectivity_id', 'economic_actor_id'] },
  { path: '/log/search', fields: ['action_id'] },
  { path: '/user_action_right/search', fields: ['user_id'] },
  { path: '/notification/search', fields: ['user_id'] },
];

describe('SEC-07 : routes de recherche et de lecture', () => {
  for (const { path, fields, lists = [], base = {} } of routes) {
    for (const field of fields) {
      test(`${path} : ${field} = { $ne: null } est refusé sans lecture`, async () => {
        const res = await post(path, { ...base, [field]: { $ne: null } });
        assert.equal(res.status, 400);
        assert.equal(res.body.code, ERROR_CODES.INVALID_BODY);
        assert.deepEqual(reads, []);
      });

      test(`${path} : ${field} en tableau est refusé sans lecture`, async () => {
        const res = await post(path, { ...base, [field]: [ID] });
        assert.equal(res.status, 400);
        assert.deepEqual(reads, []);
      });
    }

    for (const field of lists) {
      test(`${path} : ${field} contenant un objet est refusé sans lecture`, async () => {
        const res = await post(path, { ...base, [field]: [ID, { $ne: null }] });
        assert.equal(res.status, 400);
        assert.deepEqual(reads, []);
      });

      test(`${path} : ${field} sous forme d'objet est refusé sans lecture`, async () => {
        const res = await post(path, { ...base, [field]: { $exists: true } });
        assert.equal(res.status, 400);
        assert.deepEqual(reads, []);
      });
    }
  }

  test('/action/search : un identifiant valide reste un filtre exact', async () => {
    const res = await post('/action/search', { collectivity_id: ID, collectivity_ids: [ID] });
    assert.equal(res.status, 200);
    assert.deepEqual(reads[0].collectivity_id, { $in: [ID] });
  });

  test('/indicator_value/search : les appels de l\'application restent acceptés', async () => {
    const res = await post('/indicator_value/search', { action_id: ID, situation: 'init', limit: 10000 });
    assert.equal(res.status, 200);
    assert.equal(reads[0].action_id, ID);
  });

  test('/user/search : economic_actor_id valide accepté', async () => {
    const res = await post('/user/search', { economic_actor_id: ID });
    assert.equal(res.status, 200);
    assert.equal(reads[0].economic_actor_id, ID);
  });
});

// Corps refusés avec 400 INVALID_BODY, sans aucune lecture en base
const rejected = [
  { path: '/indicator/search', body: { _id: { $ne: null } } },
  { path: '/indicator/search', body: { _id: [ID] } },
  { path: '/indicator/search', body: { _id: 'pas-un-id' } },
  { path: '/indicator/search', body: { _id: { $in: [ID, { $ne: null }] } } },
  { path: '/indicator/search', body: { _id: { $in: ID } } },
  { path: '/indicator/search', body: { _id: { $in: [ID], $nin: [] } } },
  { path: '/excel/compare_actions', body: { collectivity: { _id: ID }, action_ids: [ID, { $ne: null }] } },
  { path: '/excel/compare_actions', body: { collectivity: { _id: ID }, action_ids: ['pas-un-id'] } },
  { path: '/indicator_value/condition_values', body: { collectivity_id: ID, excel_indicator_ids: ['A1', { $ne: null }] } },
  { path: '/indicator_value/condition_values', body: { collectivity_id: ID, excel_indicator_ids: 'A1' } },
  { path: '/dashboard/synthese', body: { collectivity_id: { $ne: null } } },
  { path: '/dashboard/synthese', body: { collectivity_id: [ID] } },
  { path: '/indicator_value/export_indicator_values_excel', body: { action_id: { $ne: null } } },
  { path: '/indicator_value/export_indicator_values_excel', body: { action_id: 'pas-un-id' } },
];

describe('SEC-07 : identifiants des autres routes', () => {
  for (const { path, body } of rejected) {
    test(`${path} : ${JSON.stringify(body)} est refusé sans lecture`, async () => {
      const res = await post(path, body);
      assert.equal(res.status, 400);
      assert.equal(res.body.code, ERROR_CODES.INVALID_BODY);
      assert.deepEqual(reads, []);
    });
  }

  test('/indicator/search : la liste d\'indicateurs d\'une fiche reste acceptée', async () => {
    const res = await post('/indicator/search', { _id: { $in: [ID] }, page: 0, limit: 10 });
    assert.equal(res.status, 200);
    assert.deepEqual(reads[0]._id, { $in: [ID] });
  });

  test('/indicator/search : identifiant seul ou absent accepté', async () => {
    assert.equal((await post('/indicator/search', { _id: ID, page: 0 })).status, 200);
    assert.equal((await post('/indicator/search', { page: 0, limit: 10 })).status, 200);
  });

  test('/excel/compare_actions : des identifiants valides sont recherchés', async () => {
    const res = await post('/excel/compare_actions', { collectivity: { _id: ID }, action_ids: [ID] });
    assert.equal(res.status, 200);
    assert.deepEqual(reads[0], { _id: { $in: [ID] } });
  });

  test('/indicator_value/condition_values : identifiants Excel acceptés', async () => {
    const res = await post('/indicator_value/condition_values', { collectivity_id: ID, excel_indicator_ids: ['A1', 'B2'] });
    assert.equal(res.status, 200);
    assert.deepEqual(reads[0].indicator_excel_id, { $in: ['A1', 'B2'] });
  });

  test('/dashboard/synthese : identifiant valide accepté', async () => {
    const res = await post('/dashboard/synthese', { collectivity_id: ID });
    assert.equal(res.status, 200);
    assert.equal(reads[0].collectivity_id, ID);
  });
});
