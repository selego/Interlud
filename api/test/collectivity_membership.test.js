/* eslint-env node */
// Les routes de recherche ne renvoient les données d'une collectivité qu'à ses membres approuvés et à l'admin plateforme.
// Collectivité ou action d'une autre collectivité demandée : 403. Sans filtre : recherche restreinte aux collectivités de l'utilisateur.
// Lancer : npm test (aucune connexion MongoDB nécessaire, les modèles sont simulés en mémoire).
process.env.SECRET = 'test-secret';

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

const User = require('../src/models/user');
const Action = require('../src/models/action');
const IndicatorValue = require('../src/models/indicator_value');
const Log = require('../src/models/log');
const UserActionRight = require('../src/models/user_action_right');
const { memberCollectivityIds } = require('../src/utils/collectivityAccess');

const COL_A = '64b7f0c2a1b2c3d4e5f6000a';
const COL_B = '64b7f0c2a1b2c3d4e5f6000b';
const ACT_A = '64b7f0c2a1b2c3d4e5f6100a';
const ACT_B = '64b7f0c2a1b2c3d4e5f6100b';
const ACT_EA = '64b7f0c2a1b2c3d4e5f610ea';
const ACT_GLOBAL = '64b7f0c2a1b2c3d4e5f6100f';
const EA = '64b7f0c2a1b2c3d4e5f620ea';
const OTHER_EA = '64b7f0c2a1b2c3d4e5f620eb';

const users = {
  admin: { _id: '64b7f0c2a1b2c3d4e5f6300a', name: 'Admin', role: 'admin', collectivities: [] },
  member: { _id: '64b7f0c2a1b2c3d4e5f6300b', name: 'Membre A', role: 'user', collectivities: [{ id: COL_A, role: 'user', status: 'approved' }, { id: COL_B, role: 'user', status: 'pending' }] },
  outsider: { _id: '64b7f0c2a1b2c3d4e5f6300c', name: 'Membre B', role: 'user', collectivities: [{ id: COL_B, role: 'admin', status: 'approved' }] },
  actor: { _id: '64b7f0c2a1b2c3d4e5f6300d', name: 'Acteur', role: 'economic_actor', economic_actor_id: EA, collectivities: [{ id: COL_A, role: 'economic_actor', status: 'approved' }] },
};

const actions = [
  { _id: ACT_A, type: 'custom', owner: 'collectivity', collectivity_id: COL_A },
  { _id: ACT_B, type: 'custom', owner: 'collectivity', collectivity_id: COL_B },
  { _id: ACT_EA, type: 'custom', owner: 'economic_actor', economic_actor_id: EA, collectivity_id: COL_A },
  { _id: ACT_GLOBAL, type: 'global' },
];

// Requêtes reçues par les modèles simulés, par modèle
let reads;

const chain = (data = []) => {
  const query = {
    sort: () => query,
    skip: () => query,
    limit: () => query,
    collation: () => query,
    then: (resolve, reject) => Promise.resolve(data).then(resolve, reject),
  };
  return query;
};

for (const [name, Model] of Object.entries({ Action, IndicatorValue, Log, UserActionRight })) {
  Model.find = (query) => {
    reads.push({ model: name, query });
    if (name === 'Action' && query.economic_actor_id && query.owner === 'economic_actor') return chain(actions.filter((a) => a.economic_actor_id === query.economic_actor_id));
    return chain();
  };
  Model.countDocuments = async (query) => {
    reads.push({ model: name, query });
    return 0;
  };
}
Action.findById = async (id) => actions.find((a) => a._id === String(id)) || null;
User.findOne = async (query) => Object.values(users).find((u) => u._id === query._id) || null;

let server;
let baseUrl;

const call = async (path, who, body) => {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `JWT ${jwt.sign({ _id: users[who]._id }, process.env.SECRET)}` },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
};

const assertForbidden = (res) => {
  assert.equal(res.status, 403);
  assert.equal(res.body.ok, false);
  assert.equal(res.body.code, 'Accès refusé');
};

const assertOk = (res) => {
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
};

// Dernière requête de recherche (find) reçue par un modèle
const lastFind = (model) => reads.filter((r) => r.model === model).at(-1)?.query;

before(async () => {
  const app = express();
  app.set('env', 'test');
  app.use(cookieParser());
  app.use(express.json());
  require('../src/services/passport')(app);
  app.use('/action', require('../src/controllers/action'));
  app.use('/indicator_value', require('../src/controllers/indicator_value'));
  app.use('/log', require('../src/controllers/log'));
  app.use('/user_action_right', require('../src/controllers/user_action_right'));
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

beforeEach(() => {
  reads = [];
});

test('memberCollectivityIds : adhésions approuvées uniquement, aucune pour un acteur économique', () => {
  assert.deepEqual(memberCollectivityIds(users.member), [COL_A]);
  assert.deepEqual(memberCollectivityIds(users.outsider), [COL_B]);
  assert.deepEqual(memberCollectivityIds(users.actor), []);
  assert.deepEqual(memberCollectivityIds({ role: 'user' }), []);
});

describe('POST /action/search', () => {
  test('membre : sa collectivité', async () => {
    assertOk(await call('/action/search', 'member', { collectivity_id: COL_A }));
    assert.equal(lastFind('Action').collectivity_id, COL_A);
  });

  test('non-membre (ou adhésion en attente) : 403 sans lecture', async () => {
    assertForbidden(await call('/action/search', 'outsider', { collectivity_id: COL_A }));
    assertForbidden(await call('/action/search', 'member', { collectivity_id: COL_B }));
    assert.equal(reads.length, 0);
  });

  test('sans filtre : restreinte aux collectivités de l\'utilisateur', async () => {
    assertOk(await call('/action/search', 'member', {}));
    assert.deepEqual(lastFind('Action').collectivity_id, { $in: [COL_A] });
  });

  test('liste de collectivités : restreinte à celles de l\'utilisateur', async () => {
    assertOk(await call('/action/search', 'member', { collectivity_ids: [COL_A, COL_B] }));
    assert.deepEqual(lastFind('Action').collectivity_id, { $in: [COL_A] });
  });

  test('fiches du catalogue : visibles par tous, sans filtre de collectivité', async () => {
    assertOk(await call('/action/search', 'outsider', { type: 'global' }));
    const query = lastFind('Action');
    assert.equal(query.type, 'global');
    assert.equal(query.collectivity_id, undefined);
  });

  test('acteur économique : ses propres actions, comme avant', async () => {
    assertOk(await call('/action/search', 'actor', { collectivity_id: COL_A }));
    const query = lastFind('Action');
    assert.equal(query.economic_actor_id, EA);
    assert.equal(query.owner, 'economic_actor');
  });

  test('super admin : toute collectivité, sans restriction', async () => {
    assertOk(await call('/action/search', 'admin', { collectivity_id: COL_B }));
    assert.equal(lastFind('Action').collectivity_id, COL_B);
    assertOk(await call('/action/search', 'admin', {}));
    assert.equal(lastFind('Action').collectivity_id, undefined);
  });
});

describe('POST /indicator_value/search', () => {
  test('membre : valeurs d\'une action de sa collectivité', async () => {
    assertOk(await call('/indicator_value/search', 'member', { action_id: ACT_A, situation: 'init', limit: 10000 }));
    assert.equal(lastFind('IndicatorValue').action_id, ACT_A);
  });

  test('membre : valeurs d\'une action d\'acteur économique de sa collectivité', async () => {
    assertOk(await call('/indicator_value/search', 'member', { action_id: ACT_EA, owner: 'economic_actor', economic_actor_id: EA }));
  });

  test('non-membre : action ou collectivité d\'une autre collectivité refusée', async () => {
    assertForbidden(await call('/indicator_value/search', 'outsider', { action_id: ACT_A }));
    assertForbidden(await call('/indicator_value/search', 'outsider', { collectivity_id: COL_A }));
    assert.equal(reads.length, 0);
  });

  test('sans action ni collectivité : restreinte aux collectivités de l\'utilisateur', async () => {
    assertOk(await call('/indicator_value/search', 'member', { indicator_id: ACT_GLOBAL }));
    assert.deepEqual(lastFind('IndicatorValue').collectivity_id, { $in: [COL_A] });
  });

  test('fiche du catalogue : restreinte aux collectivités de l\'utilisateur', async () => {
    assertOk(await call('/indicator_value/search', 'member', { action_id: ACT_GLOBAL }));
    assert.deepEqual(lastFind('IndicatorValue').collectivity_id, { $in: [COL_A] });
  });

  test('acteur économique : ses actions uniquement', async () => {
    assertOk(await call('/indicator_value/search', 'actor', { action_id: ACT_EA }));
    assert.equal(lastFind('IndicatorValue').economic_actor_id, EA);
    assertForbidden(await call('/indicator_value/search', 'actor', { action_id: ACT_A }));
  });

  test('super admin : toute action et toute collectivité', async () => {
    assertOk(await call('/indicator_value/search', 'admin', { action_id: ACT_B }));
    assertOk(await call('/indicator_value/search', 'admin', { indicator_id: ACT_GLOBAL }));
    assert.equal(lastFind('IndicatorValue').collectivity_id, undefined);
  });
});

describe('POST /indicator_value/condition_values', () => {
  const body = (collectivity_id, extra = {}) => ({ collectivity_id, excel_indicator_ids: ['IND_1'], ...extra });

  test('membre : sa collectivité', async () => {
    assertOk(await call('/indicator_value/condition_values', 'member', body(COL_A)));
    assert.equal(lastFind('IndicatorValue').collectivity_id, COL_A);
  });

  test('non-membre : 403 sans lecture', async () => {
    assertForbidden(await call('/indicator_value/condition_values', 'outsider', body(COL_A)));
    assertForbidden(await call('/indicator_value/condition_values', 'member', body(COL_B)));
    assert.equal(reads.length, 0);
  });

  test('acteur économique : ses propres valeurs, comme avant', async () => {
    assertOk(await call('/indicator_value/condition_values', 'actor', body(COL_A, { owner: 'economic_actor', economic_actor_id: OTHER_EA })));
    assert.equal(lastFind('IndicatorValue').economic_actor_id, EA);
  });

  test('super admin : toute collectivité', async () => {
    assertOk(await call('/indicator_value/condition_values', 'admin', body(COL_B)));
    assert.equal(lastFind('IndicatorValue').collectivity_id, COL_B);
  });
});

describe('POST /indicator_value/check-general-data-completion', () => {
  test('membre : sa collectivité', async () => {
    assertOk(await call('/indicator_value/check-general-data-completion', 'member', { collectivity_id: COL_A }));
    assert.equal(lastFind('Action').collectivity_id, COL_A);
  });

  test('non-membre : 403 sans lecture', async () => {
    assertForbidden(await call('/indicator_value/check-general-data-completion', 'outsider', { collectivity_id: COL_A }));
    assertForbidden(await call('/indicator_value/check-general-data-completion', 'member', { collectivity_id: COL_B }));
    assert.equal(reads.length, 0);
  });

  test('acteur économique : ses propres données, un autre acteur refusé', async () => {
    assertOk(await call('/indicator_value/check-general-data-completion', 'actor', { collectivity_id: COL_A }));
    const query = lastFind('Action');
    assert.equal(query.owner, 'economic_actor');
    assert.equal(query.economic_actor_id, EA);
    assertForbidden(await call('/indicator_value/check-general-data-completion', 'actor', { collectivity_id: COL_A, economic_actor_id: OTHER_EA }));
  });

  test('super admin : toute collectivité', async () => {
    assertOk(await call('/indicator_value/check-general-data-completion', 'admin', { collectivity_id: COL_B }));
    assert.equal(lastFind('Action').collectivity_id, COL_B);
  });
});

describe('POST /log/search', () => {
  test('membre : historique d\'une action de sa collectivité', async () => {
    assertOk(await call('/log/search', 'member', { action_id: ACT_A }));
    assert.equal(lastFind('Log').action_id, ACT_A);
  });

  test('non-membre : historique d\'une action d\'une autre collectivité refusé', async () => {
    assertForbidden(await call('/log/search', 'outsider', { action_id: ACT_A }));
    assert.equal(reads.length, 0);
  });

  test('sans action : restreinte aux collectivités de l\'utilisateur', async () => {
    assertOk(await call('/log/search', 'member', {}));
    assert.deepEqual(lastFind('Log').collectivity_id, { $in: [COL_A] });
  });

  test('acteur économique sans action : restreinte à ses actions', async () => {
    assertOk(await call('/log/search', 'actor', {}));
    assert.deepEqual(lastFind('Log').action_id, { $in: [ACT_EA] });
    assertForbidden(await call('/log/search', 'actor', { action_id: ACT_A }));
  });

  test('super admin : toute action, sans restriction', async () => {
    assertOk(await call('/log/search', 'admin', { action_id: ACT_B }));
    assertOk(await call('/log/search', 'admin', {}));
    assert.equal(lastFind('Log').collectivity_id, undefined);
  });
});

describe('POST /user_action_right/search', () => {
  test('utilisateur : ses propres droits, toutes collectivités confondues', async () => {
    assertOk(await call('/user_action_right/search', 'member', { user_id: users.member._id }));
    const query = lastFind('UserActionRight');
    assert.equal(query.user_id, users.member._id);
    assert.equal(query.collectivity_id, undefined);
  });

  test('simple membre : ne lit pas les droits des autres membres', async () => {
    assertOk(await call('/user_action_right/search', 'member', { user_id: users.outsider._id }));
    assert.deepEqual(lastFind('UserActionRight').collectivity_id, { $in: [] });
    assertOk(await call('/user_action_right/search', 'member', {}));
    assert.deepEqual(lastFind('UserActionRight').collectivity_id, { $in: [] });
  });

  test('admin de collectivité : droits des autres limités aux collectivités qu\'il administre', async () => {
    assertOk(await call('/user_action_right/search', 'outsider', { user_id: users.member._id }));
    assert.deepEqual(lastFind('UserActionRight').collectivity_id, { $in: [COL_B] });
    assertOk(await call('/user_action_right/search', 'actor', {}));
    assert.deepEqual(lastFind('UserActionRight').collectivity_id, { $in: [] });
  });

  test('super admin : sans restriction', async () => {
    assertOk(await call('/user_action_right/search', 'admin', { user_id: users.member._id }));
    assert.equal(lastFind('UserActionRight').collectivity_id, undefined);
  });
});
