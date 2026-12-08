/* eslint-env node */
// Actions de charte :
// - règles du script d'import (catégorie → fiche, LUD+, statut, territoire, garde-fou de la base, upsert) ;
// - POST /charter_action/search : admin plateforme, ou collectivités dont l'utilisateur est membre approuvé ;
// - PUT /charter_action/:id : lien vers l'action créée, mêmes droits que la création d'action, même collectivité, une seule fois.
// Lancer : npm test (aucune connexion MongoDB nécessaire, le modèle est simulé en mémoire).
process.env.SECRET = 'test-secret';

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

const User = require('../src/models/user');
const CharterAction = require('../src/models/charter_action');
const Action = require('../src/models/action');
const { worksheetForCategory, parseLudPlus, parseStatus, parseTerritory, isLocalMongoUri, mongoHosts, buildUpsert, resolveTerritory, normalizeText } = require('../script/import_charter_actions');

describe("Script d'import : règles de conversion", () => {
  test('catégorie de charte → fiche, apostrophes typographiques et espaces finales tolérées', () => {
    assert.equal(worksheetForCategory("Améliorer l'efficacité des aires de livraison"), 'B2');
    assert.equal(worksheetForCategory('Améliorer l’efficacité des aires de livraison '), 'B2');
    assert.equal(worksheetForCategory('Accompagner le développement d’opportunités multimodales (fluvial, ferroviaire)'), 'C2');
    assert.equal(worksheetForCategory('  Penser les flux logistiques liés au e-commerce  '), 'C9');
    assert.equal(worksheetForCategory('Mettre en œuvre une ZFE-m'), 'B3');
  });

  test('catégorie sans fiche → non quantifiable', () => {
    assert.equal(worksheetForCategory('Organiser un atelier de sensibilisation'), null);
    assert.equal(worksheetForCategory(''), null);
    assert.equal(worksheetForCategory(undefined), null);
  });

  test('LUD+ : Oui → true, Non → false, « A compléter » ou vide → null', () => {
    assert.equal(parseLudPlus('Oui'), true);
    assert.equal(parseLudPlus(' non '), false);
    assert.equal(parseLudPlus('A compléter'), null);
    assert.equal(parseLudPlus(''), null);
    assert.equal(parseLudPlus(undefined), null);
  });

  test('statut Asana → statut d’action', () => {
    assert.equal(parseStatus('A réaliser'), 'upcoming');
    assert.equal(parseStatus('À réaliser'), 'upcoming');
    assert.equal(parseStatus('En Cours'), 'in_progress');
    assert.equal(parseStatus('Validé.e / Terminé.e'), 'completed');
    assert.equal(parseStatus('Abandonné'), undefined);
    assert.equal(parseStatus(''), undefined);
    assert.equal(parseStatus('constructor'), undefined);
    assert.equal(parseLudPlus('constructor'), null);
    assert.equal(worksheetForCategory('constructor'), null);
  });

  test('territoire : texte après [Territoire], jusqu’à la virgule suivante ou la fin', () => {
    assert.equal(parseTerritory('[GT 1] Projet,[Territoire] Agglo Exemple'), 'Agglo Exemple');
    assert.equal(parseTerritory('[Territoire] Agglo Exemple (Nord),[GT 2] Autre projet'), 'Agglo Exemple (Nord)');
    assert.equal(parseTerritory('[GT 1] Projet sans territoire'), null);
    assert.equal(parseTerritory(''), null);
  });

  test('rapprochement du territoire : surcharge, correction, onglet 2, validation', () => {
    const correspondence = {
      [normalizeText('Agglo Validée')]: { evalud: 'Communauté d’agglomération Validée', validation: 'o', correction: '', nonEpci: '' },
      [normalizeText('Agglo Corrigée')]: { evalud: 'Mauvais nom', validation: 'n', correction: 'Bon nom', nonEpci: '' },
      [normalizeText('Ville Exemple')]: { evalud: 'Mauvais nom', validation: 'n', correction: '?', nonEpci: 'Commune Exemple' },
      [normalizeText('Ville Sans Nom')]: { evalud: 'Mauvais nom', validation: 'n', correction: '?', nonEpci: '' },
      [normalizeText('Agglo Refusée')]: { evalud: 'Mauvais nom', validation: 'n', correction: '', nonEpci: '' },
    };
    const overrides = { [normalizeText('Agglo Ignorée')]: null, [normalizeText('Agglo Validée')]: 'Nom imposé' };
    assert.deepEqual(resolveTerritory('Agglo Validée', correspondence, {}), { name: 'Communauté d’agglomération Validée', source: 'correspondance validée' });
    assert.deepEqual(resolveTerritory('Agglo Validée', correspondence, overrides), { name: 'Nom imposé', source: 'surcharge du script' });
    assert.ok(resolveTerritory('Agglo Ignorée', correspondence, overrides).reason);
    assert.equal(resolveTerritory('Agglo Corrigée', correspondence, {}).name, 'Bon nom');
    assert.equal(resolveTerritory('Ville Exemple', correspondence, {}).name, 'Commune Exemple');
    assert.ok(resolveTerritory('Ville Sans Nom', correspondence, {}).reason);
    assert.ok(resolveTerritory('Agglo Refusée', correspondence, {}).reason);
    assert.ok(resolveTerritory('Inconnue', correspondence, {}).reason);
  });

  test('écriture refusée hors base locale', () => {
    assert.equal(isLocalMongoUri('mongodb://127.0.0.1:27017/evalud'), true);
    assert.equal(isLocalMongoUri('mongodb://localhost/evalud'), true);
    assert.equal(isLocalMongoUri('mongodb://user:secret@localhost:27017/evalud?authSource=admin'), true);
    assert.equal(isLocalMongoUri('mongodb+srv://user:secret@cluster.example.net/evalud'), false);
    assert.equal(isLocalMongoUri('mongodb://10.0.0.5:27017/evalud'), false);
    assert.equal(isLocalMongoUri('mongodb://localhost:27017,db.example.net:27017/evalud'), false);
    assert.equal(isLocalMongoUri('mongodb://localhost.example.net/evalud'), false);
    assert.equal(isLocalMongoUri(''), false);
    assert.equal(isLocalMongoUri('mongodb://localhost:27017,localhost:27018/evalud'), false);
    assert.equal(isLocalMongoUri('mongodb://localhost:27017/evalud?proxyHost=proxy.example.net'), false);
    assert.equal(isLocalMongoUri('mongodb://localhost:27017/evalud?%70roxyHost=proxy.example.net'), false);
    assert.equal(isLocalMongoUri('mongodb://[::1]:27017/evalud'), true);
    assert.equal(isLocalMongoUri('pas une uri'), false);
  });

  test('hôtes affichés sans identifiants', () => {
    assert.equal(mongoHosts('mongodb+srv://user:p%40ss@cluster.example.net/evalud'), 'cluster.example.net');
    assert.equal(mongoHosts('mongodb://user:p%40ss%2Fx@db1.example.net:27017,db2.example.net:27017/evalud'), 'db1.example.net:27017,db2.example.net:27017');
    assert.equal(mongoHosts('mongodb://127.0.0.1:27017/evalud'), '127.0.0.1:27017');
    assert.equal(mongoHosts('pas une uri'), '(URI illisible)');
  });

  test("upsert par identifiant Asana, sans toucher l'action créée", () => {
    const op = buildUpsert({ asana_task_id: '42', name: 'Action exemple', status: 'upcoming', created_action_id: 'ne-doit-pas-être-écrit' });
    assert.deepEqual(op.updateOne.filter, { asana_task_id: '42' });
    assert.equal(op.updateOne.upsert, true);
    assert.equal('created_action_id' in op.updateOne.update.$set, false);
    assert.deepEqual(op.updateOne.update.$setOnInsert, { created_action_id: null });
  });
});

const users = {
  admin: { _id: 'u-admin', role: 'admin', collectivities: [] },
  memberA: { _id: 'u-member-a', role: 'user', collectivities: [{ id: 'col-a', role: 'user', status: 'approved' }] },
  memberAB: {
    _id: 'u-member-ab',
    role: 'user',
    collectivities: [
      { id: 'col-a', role: 'admin', status: 'approved' },
      { id: 'col-b', role: 'user', status: 'approved' },
    ],
  },
  pendingA: { _id: 'u-pending-a', role: 'user', collectivities: [{ id: 'col-a', role: 'admin', status: 'pending' }] },
  aeRoleMemberA: { _id: 'u-ae-role-a', role: 'user', collectivities: [{ id: 'col-a', role: 'economic_actor', status: 'approved' }] },
  aeOwner: { _id: 'u-ae-1', role: 'economic_actor', economic_actor_id: 'ea-1', collectivities: [{ id: 'col-a', role: 'admin', status: 'approved' }] },
};

User.findOne = async (query) => Object.values(users).find((u) => u._id === query._id) || null;

let matched;
CharterAction.countDocuments = async () => 0;
CharterAction.aggregate = (pipeline) => ({
  collation: async () => {
    matched = pipeline[0].$match;
    return [];
  },
});

let server;
let baseUrl;

const search = async (who, body = {}) => {
  const response = await fetch(`${baseUrl}/charter_action/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: `JWT ${jwt.sign({ _id: users[who]._id }, process.env.SECRET)}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
};

describe('POST /charter_action/search', () => {
  before(async () => {
    const app = express();
    app.set('env', 'test');
    app.use(cookieParser());
    app.use(express.json());
    require('../src/services/passport')(app);
    app.use('/charter_action', require('../src/controllers/charter_action'));
    await new Promise((resolve) => {
      server = app.listen(0, resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(() => server.close());

  beforeEach(() => {
    matched = undefined;
  });

  test('sans connexion : refusé', async () => {
    assert.equal((await search(null)).status, 401);
  });

  test('admin plateforme : toutes les collectivités, ou celle demandée', async () => {
    assert.equal((await search('admin')).status, 200);
    assert.deepEqual(matched, { is_quantifiable: true });
    assert.equal((await search('admin', { collectivity_id: 'col-z' })).status, 200);
    assert.deepEqual(matched, { is_quantifiable: true, collectivity_id: 'col-z' });
  });

  test('membre approuvé : limité à ses collectivités', async () => {
    assert.equal((await search('memberAB')).status, 200);
    assert.deepEqual(matched, { is_quantifiable: true, collectivity_id: { $in: ['col-a', 'col-b'] } });
    assert.equal((await search('memberA', { collectivity_id: 'col-a' })).status, 200);
    assert.deepEqual(matched, { is_quantifiable: true, collectivity_id: 'col-a' });
  });

  test("collectivité dont l'utilisateur n'est pas membre approuvé : refusé", async () => {
    for (const who of ['memberA', 'pendingA', 'aeRoleMemberA', 'aeOwner']) {
      const res = await search(who, { collectivity_id: who === 'memberA' ? 'col-b' : 'col-a' });
      assert.equal(res.status, 403, who);
      assert.deepEqual(res.body, { ok: false, code: 'Accès refusé' });
      assert.equal(matched, undefined);
    }
  });

  test('sans adhésion approuvée ou compte acteur économique : liste vide', async () => {
    for (const who of ['pendingA', 'aeRoleMemberA', 'aeOwner']) {
      assert.equal((await search(who)).status, 200);
      assert.deepEqual(matched, { is_quantifiable: true, collectivity_id: { $in: [] } }, who);
    }
  });

  test('identifiant de collectivité qui n’est pas une chaîne : refusé', async () => {
    assert.equal((await search('memberA', { collectivity_id: { $ne: null } })).status, 400);
    assert.equal(matched, undefined);
  });
});

const CHARTER_ID = '64b000000000000000000001';
const ACTION_A = '64b0000000000000000000a1';
const ACTION_B = '64b0000000000000000000b1';
const ACTION_AE = '64b0000000000000000000e1';
const actionsById = {
  [ACTION_A]: { _id: ACTION_A, type: 'custom', owner: 'collectivity', collectivity_id: 'col-a' },
  [ACTION_B]: { _id: ACTION_B, type: 'custom', owner: 'collectivity', collectivity_id: 'col-b' },
  [ACTION_AE]: { _id: ACTION_AE, type: 'reference', owner: 'economic_actor', economic_actor_id: 'ea-1', collectivity_id: 'col-a' },
};
let charter;
let linked;
CharterAction.findById = async (id) => (String(id) === CHARTER_ID ? charter : null);
CharterAction.findOneAndUpdate = async (filter, update) => {
  if (String(filter._id) !== CHARTER_ID || charter.created_action_id) return null;
  linked = update.$set.created_action_id;
  return { ...charter, created_action_id: linked };
};
Action.findById = async (id) => actionsById[String(id)] || null;

const link = async (who, actionId, charterId = CHARTER_ID) => {
  const response = await fetch(`${baseUrl}/charter_action/${charterId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: `JWT ${jwt.sign({ _id: users[who]._id }, process.env.SECRET)}` } : {}) },
    body: JSON.stringify({ created_action_id: actionId }),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
};

describe('PUT /charter_action/:id', () => {
  before(async () => {
    const app = express();
    app.set('env', 'test');
    app.use(cookieParser());
    app.use(express.json());
    require('../src/services/passport')(app);
    app.use('/charter_action', require('../src/controllers/charter_action'));
    await new Promise((resolve) => {
      server = app.listen(0, resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(() => server.close());

  beforeEach(() => {
    charter = { _id: CHARTER_ID, collectivity_id: 'col-a', name: 'Action de charte', created_action_id: null };
    linked = undefined;
  });

  test('administrateur de la collectivité : lien vers une action de la même collectivité', async () => {
    const res = await link('memberAB', ACTION_A);
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.data.created_action_id, ACTION_A);
    assert.equal(linked, ACTION_A);
  });

  test('admin plateforme : autorisé', async () => {
    assert.equal((await link('admin', ACTION_A)).status, 200);
    assert.equal(linked, ACTION_A);
  });

  test('sans connexion, membre simple, adhésion en attente ou acteur économique : refusé', async () => {
    assert.equal((await link(null, ACTION_A)).status, 401);
    for (const who of ['memberA', 'pendingA', 'aeRoleMemberA', 'aeOwner']) {
      const res = await link(who, ACTION_A);
      assert.equal(res.status, 403, who);
      assert.deepEqual(res.body, { ok: false, code: 'Accès refusé' });
    }
    assert.equal(linked, undefined);
  });

  test("action d'une autre collectivité ou d'un acteur économique : même réponse qu'une action inconnue", async () => {
    assert.equal((await link('memberAB', ACTION_B)).status, 404);
    assert.equal((await link('memberAB', ACTION_AE)).status, 404);
    assert.equal(linked, undefined);
  });

  test('action de charte déjà liée : refusé, le lien existant est conservé', async () => {
    charter.created_action_id = ACTION_B;
    assert.equal((await link('memberAB', ACTION_A)).status, 400);
    assert.equal(linked, undefined);
  });

  test('identifiants invalides ou inconnus', async () => {
    assert.equal((await link('memberAB', { $ne: null })).status, 400);
    assert.equal((await link('memberAB', ACTION_A, 'pas-un-id')).status, 400);
    assert.equal((await link('memberAB', ACTION_A, '64b000000000000000000099')).status, 404);
    assert.equal((await link('memberAB', '64b000000000000000000098')).status, 404);
    assert.equal(linked, undefined);
  });
});
