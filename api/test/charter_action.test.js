/* eslint-env node */
// Actions de charte :
// - règles du script d'import (catégorie → fiche, LUD+, statut, territoire, garde-fou de la base, upsert) ;
// - POST /charter_action/search : admin plateforme, ou collectivités dont l'utilisateur est membre approuvé ;
// - PUT /charter_action/:id : lien vers l'action créée, mêmes droits que la création d'action, même collectivité, une seule fois ;
// - cyclologistique comptée dans la fiche Report modal (C2) : lignes comprises dans l'action d'une autre, script de correction.
// Lancer : npm test (aucune connexion MongoDB nécessaire, le modèle est simulé en mémoire).
process.env.SECRET = 'test-secret';

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { spawnSync } = require('child_process');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

const User = require('../src/models/user');
const CharterAction = require('../src/models/charter_action');
const Action = require('../src/models/action');
const { worksheetForCategory, parseLudPlus, parseStatus, parseTerritory, isLocalMongoUri, mongoHosts, buildUpsert, resolveTerritory, normalizeText } = require('../script/import_charter_actions');
const { mapCycloLines } = require('../script/map_cyclologistique_charter_actions');

const CYCLO = 'Accompagner le développement de la cyclologistique';
const CYCLO_FONCIER = 'Réserver du foncier pour la logistique, Accompagner le développement de la cyclologistique';
const MULTIMODAL = "Accompagner le développement d'opportunités multimodales (fluvial, ferroviaire)";

describe("Script d'import : règles de conversion", () => {
  test('catégorie de charte → fiche, apostrophes typographiques et espaces finales tolérées', () => {
    assert.equal(worksheetForCategory("Améliorer l'efficacité des aires de livraison"), 'B2');
    assert.equal(worksheetForCategory('Améliorer l’efficacité des aires de livraison '), 'B2');
    assert.equal(worksheetForCategory('Accompagner le développement d’opportunités multimodales (fluvial, ferroviaire)'), 'C2');
    assert.equal(worksheetForCategory('  Penser les flux logistiques liés au e-commerce  '), 'C9');
    assert.equal(worksheetForCategory('Mettre en œuvre une ZFE-m'), 'B3');
  });

  test('cyclologistique → fiche Report modal, seule ou avec la réserve de foncier', () => {
    assert.equal(worksheetForCategory(CYCLO), 'C2');
    assert.equal(worksheetForCategory(` ${CYCLO_FONCIER}  `), 'C2');
    assert.equal(worksheetForCategory('Réserver du foncier pour la logistique'), null);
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

// Collection simulée : seules les étapes utilisées par l'API et le script sont interprétées, dans l'ordre du pipeline
let lines = [];
let matched;
const matches = (line, filter) => Object.entries(filter).every(([key, value]) => (value?.$in ? value.$in.includes(line[key] ?? null) : (line[key] ?? null) === value));
const stages = {
  $match: (rows, filter) => rows.filter((l) => matches(l, filter)),
  $addFields: (rows, fields) => rows.map((l) => ({ ...l, status_rank: fields.status_rank.$indexOfArray[0].indexOf(l.status) })),
  $sort: (rows, keys) =>
    [...rows].sort((a, b) =>
      Object.keys(keys).reduce((order, key) => order || (typeof a[key] === 'number' ? a[key] - b[key] : String(a[key] ?? '').localeCompare(String(b[key] ?? ''), 'fr')), 0),
    ),
  $skip: (rows, n) => rows.slice(n),
  $limit: (rows, n) => rows.slice(0, n),
  $project: (rows) => rows.map(({ status_rank, ...l }) => l),
};
CharterAction.countDocuments = async (query) => lines.filter((l) => matches(l, query)).length;
CharterAction.aggregate = (pipeline) => ({
  collation: async () => {
    matched ??= pipeline[0].$match;
    return pipeline.reduce((rows, stage) => stages[Object.keys(stage)[0]](rows, Object.values(stage)[0]), lines.map((l) => ({ ...l })));
  },
});

// Lignes fictives : sheet null = non quantifiable
const line = (_id, charter_category, sheet, fields = {}) => ({
  _id,
  collectivity_id: 'col-a',
  collectivity_name: 'Agglo Exemple',
  name: `Ligne ${_id}`,
  charter_category,
  excel_worksheetname: sheet,
  global_action_id: sheet && `global-${sheet}`,
  is_quantifiable: !!sheet,
  status: 'upcoming',
  created_action_id: null,
  ...fields,
});

let server;
let baseUrl;

const search = async (who, body = {}) => {
  matched = undefined;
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
    lines = [];
  });

  test('sans connexion : refusé', async () => {
    assert.equal((await search(null)).status, 401);
  });

  test('admin plateforme : toutes les collectivités, ou celle demandée', async () => {
    assert.equal((await search('admin')).status, 200);
    assert.deepEqual(matched, {});
    assert.equal((await search('admin', { collectivity_id: 'col-z' })).status, 200);
    assert.deepEqual(matched, { collectivity_id: 'col-z' });
  });

  test('membre approuvé : limité à ses collectivités', async () => {
    assert.equal((await search('memberAB')).status, 200);
    assert.deepEqual(matched, { collectivity_id: { $in: ['col-a', 'col-b'] } });
    assert.equal((await search('memberA', { collectivity_id: 'col-a' })).status, 200);
    assert.deepEqual(matched, { collectivity_id: 'col-a' });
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
      assert.deepEqual(matched, { collectivity_id: { $in: [] } }, who);
    }
  });

  test('identifiant de collectivité qui n’est pas une chaîne : refusé', async () => {
    assert.equal((await search('memberA', { collectivity_id: { $ne: null } })).status, 400);
    assert.equal(matched, undefined);
  });

  // { _id de la ligne couverte: covered_by } pour les lignes renvoyées
  const covered = async (who, body) => Object.fromEntries((await search(who, body)).body.data.filter((l) => 'covered_by' in l).map((l) => [l._id, l.covered_by]));

  test('action non quantifiable : renvoyée, à sa place dans l’ordre des catégories', async () => {
    lines = [line('3', 'Créer des espaces logistiques urbains', 'C3'), line('2', 'Autre catégorie', null), line('1', 'Améliorer la voirie', null)];
    const res = await search('memberA', { collectivity_id: 'col-a' });
    assert.deepEqual(
      res.body.data.map((l) => [l._id, l.is_quantifiable]),
      [
        ['1', false],
        ['2', false],
        ['3', true],
      ],
    );
    assert.equal(res.body.total, 3);
  });

  test('cyclologistique avec une action Report modal : comprise dans celle-ci, créée ou non', async () => {
    lines = [line('cyclo-1', CYCLO, 'C2'), line('cyclo-2', CYCLO_FONCIER, 'C2'), line('rm', MULTIMODAL, 'C2')];
    const expected = { _id: 'rm', name: 'Ligne rm', created_action_id: null };
    assert.deepEqual(await covered('memberA', {}), { 'cyclo-1': expected, 'cyclo-2': expected });
    lines[2].created_action_id = ACTION_A;
    assert.deepEqual(await covered('memberA', {}), { 'cyclo-1': { ...expected, created_action_id: ACTION_A }, 'cyclo-2': { ...expected, created_action_id: ACTION_A } });
  });

  test('plusieurs actions Report modal : la première affichée, ou celle déjà créée ; elles gardent leur bouton', async () => {
    lines = [line('cyclo', CYCLO, 'C2'), line('rm-b', MULTIMODAL, 'C2'), line('rm-a', MULTIMODAL, 'C2'), line('rm-c', MULTIMODAL, 'C2', { status: 'completed' })];
    assert.deepEqual(await covered('memberA', {}), { cyclo: { _id: 'rm-c', name: 'Ligne rm-c', created_action_id: null } });
    lines[1].created_action_id = ACTION_A;
    assert.deepEqual(await covered('memberA', {}), { cyclo: { _id: 'rm-b', name: 'Ligne rm-b', created_action_id: ACTION_A } });
  });

  test('cyclologistique seule : la première garde son bouton, les autres sont comprises dans celle-ci', async () => {
    lines = [line('cyclo-3', CYCLO_FONCIER, 'C2'), line('cyclo-2', CYCLO, 'C2'), line('cyclo-1', CYCLO, 'C2')];
    const first = { _id: 'cyclo-1', name: 'Ligne cyclo-1', created_action_id: null };
    assert.deepEqual(await covered('memberA', {}), { 'cyclo-2': first, 'cyclo-3': first });
    lines[0].created_action_id = ACTION_A;
    const created = { _id: 'cyclo-3', name: 'Ligne cyclo-3', created_action_id: ACTION_A };
    assert.deepEqual(await covered('memberA', {}), { 'cyclo-1': created, 'cyclo-2': created });
  });

  test('cyclologistique déjà créée : jamais comprise dans une autre', async () => {
    lines = [line('cyclo', CYCLO, 'C2', { created_action_id: ACTION_A }), line('rm', MULTIMODAL, 'C2', { created_action_id: ACTION_B })];
    assert.deepEqual(await covered('memberA', {}), {});
  });

  test('cyclologistique encore sans fiche : ni comprise, ni référente', async () => {
    lines = [line('cyclo-1', CYCLO, null), line('cyclo-2', CYCLO, 'C2')];
    assert.deepEqual(await covered('memberA', {}), {});
  });

  test('cyclologistique sur Report modal : mention sur chaque ligne, référente et créée comprises', async () => {
    lines = [line('cyclo-1', CYCLO, 'C2'), line('cyclo-2', CYCLO_FONCIER, 'C2', { created_action_id: ACTION_A }), line('cyclo-sans-fiche', CYCLO, null), line('rm', MULTIMODAL, 'C2')];
    const data = (await search('memberA', {})).body.data;
    assert.deepEqual(Object.fromEntries(data.map((l) => [l._id, l.in_report_modal === true])), { 'cyclo-1': true, 'cyclo-2': true, 'cyclo-sans-fiche': false, rm: false });
  });

  test('mention Report modal : casse et espaces tolérés, pas sur une autre fiche', async () => {
    lines = [line('casse', CYCLO.toUpperCase(), 'C2'), line('espaces', `  ${CYCLO_FONCIER}  `, 'C2'), line('autre-fiche', CYCLO, 'C3')];
    const data = (await search('memberA', {})).body.data;
    assert.deepEqual(Object.fromEntries(data.map((l) => [l._id, l.in_report_modal === true])), { casse: true, espaces: true, 'autre-fiche': false });
  });

  test('cyclologistique seule : la ligne qui garde le bouton porte aussi la mention, avant création', async () => {
    lines = [line('cyclo-1', CYCLO, 'C2'), line('cyclo-2', CYCLO, 'C2')];
    const data = (await search('memberA', {})).body.data;
    const first = data.find((l) => l._id === 'cyclo-1');
    assert.equal(first.in_report_modal, true);
    assert.equal('covered_by' in first, false);
    assert.equal(first.created_action_id ?? null, null);
    assert.equal(data.find((l) => l._id === 'cyclo-2').in_report_modal, true);
  });

  test('plusieurs collectivités : chaque charte est calculée séparément', async () => {
    lines = [line('cyclo-a', CYCLO, 'C2'), line('rm-a', MULTIMODAL, 'C2'), line('cyclo-b1', CYCLO, 'C2', { collectivity_id: 'col-b' }), line('cyclo-b2', CYCLO, 'C2', { collectivity_id: 'col-b' })];
    const expected = { 'cyclo-a': { _id: 'rm-a', name: 'Ligne rm-a', created_action_id: null }, 'cyclo-b2': { _id: 'cyclo-b1', name: 'Ligne cyclo-b1', created_action_id: null } };
    assert.deepEqual(await covered('memberAB', {}), expected);
    assert.deepEqual(await covered('admin', {}), expected);
  });

  test('pagination : la ligne référente peut être sur une autre page', async () => {
    lines = [line('cyclo-1', CYCLO, 'C2'), line('cyclo-2', CYCLO, 'C2'), line('rm', MULTIMODAL, 'C2')];
    const rm = { _id: 'rm', name: 'Ligne rm', created_action_id: null };
    assert.deepEqual(await covered('memberA', { limit: 1 }), {});
    assert.deepEqual(await covered('memberA', { limit: 1, offset: 1 }), { 'cyclo-1': rm });
    assert.deepEqual(await covered('memberA', { limit: 1, offset: 2 }), { 'cyclo-2': rm });
    lines.pop();
    assert.deepEqual(await covered('memberA', { limit: 1 }), {});
    assert.deepEqual(await covered('memberA', { limit: 1, offset: 1 }), { 'cyclo-2': { _id: 'cyclo-1', name: 'Ligne cyclo-1', created_action_id: null } });
    // Référente sur la page suivante
    lines[1].created_action_id = ACTION_A;
    assert.deepEqual(await covered('memberA', { limit: 1 }), { 'cyclo-1': { _id: 'cyclo-2', name: 'Ligne cyclo-2', created_action_id: ACTION_A } });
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
    charter = { _id: CHARTER_ID, collectivity_id: 'col-a', name: 'Action de charte', is_quantifiable: true, created_action_id: null };
    linked = undefined;
    lines = [];
  });

  test("ligne comprise dans l'action d'une autre ligne : refusé ; la ligne référente reste liable", async () => {
    charter = line(CHARTER_ID, CYCLO, 'C2');
    lines = [charter, line('rm', MULTIMODAL, 'C2')];
    assert.equal((await link('memberAB', ACTION_A)).status, 400);
    assert.equal(linked, undefined);
    lines = [charter, line('rm', MULTIMODAL, 'C2', { collectivity_id: 'col-b' })];
    assert.equal((await link('memberAB', ACTION_A)).status, 200);
    assert.equal(linked, ACTION_A);
  });

  test('ligne non quantifiable : refusé', async () => {
    charter = line(CHARTER_ID, 'Sensibiliser les acteurs', null);
    assert.equal((await link('memberAB', ACTION_A)).status, 400);
    assert.equal(linked, undefined);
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

describe('Script de correction des lignes de cyclologistique', () => {
  let globals;
  let updates;
  let output;
  const log = console.log;

  before(() => {
    Action.find = async (filter) => globals.filter((g) => matches(g, filter));
    CharterAction.updateMany = async (filter, update) => {
      updates++;
      const found = lines.filter((l) => matches(l, filter));
      for (const l of found) Object.assign(l, update.$set);
      return { modifiedCount: found.length };
    };
  });

  beforeEach(() => {
    globals = [
      { _id: 'global-C2', type: 'global', excel_worksheetname: 'C2' },
      { _id: 'action-c2', type: 'custom', excel_worksheetname: 'C2' },
    ];
    updates = 0;
    output = '';
    lines = [
      line('cyclo-1', CYCLO, null),
      line('cyclo-2', CYCLO_FONCIER, null),
      line('rm', MULTIMODAL, 'C2'),
      line('autre', 'Organiser un atelier de sensibilisation', null),
      line('cyclo-b', CYCLO, null, { collectivity_id: 'col-b', collectivity_name: 'Métropole Exemple' }),
    ];
  });

  const run = async (args) => {
    console.log = (...values) => (output += `${values.join(' ')}\n`);
    try {
      return await mapCycloLines(args);
    } finally {
      console.log = log;
    }
  };

  test('simulation : liste par collectivité avec la ligne référente, aucune écriture', async () => {
    const initial = structuredClone(lines);
    assert.deepEqual(await run({ write: false }), { found: 3, modified: 0 });
    assert.equal(updates, 0);
    assert.deepEqual(lines, initial);
    assert.match(output, /Agglo Exemple : 2 ligne/);
    assert.match(output, /Ligne cyclo-1 → comprise dans « Ligne rm »/);
    assert.match(output, /Métropole Exemple : 1 ligne/);
    assert.match(output, /Ligne cyclo-b → garde le bouton/);
  });

  test('écriture : seulement les trois champs des lignes de cyclologistique sans fiche, relance sans effet', async () => {
    const expected = lines.map((l) => (l._id.startsWith('cyclo') ? { ...l, excel_worksheetname: 'C2', global_action_id: 'global-C2', is_quantifiable: true } : { ...l }));
    assert.deepEqual(await run({ write: true }), { found: 3, modified: 3 });
    assert.deepEqual(lines, expected);
    assert.deepEqual(await run({ write: true }), { found: 0, modified: 0 });
    assert.equal(updates, 1);
    assert.deepEqual(lines, expected);
  });

  test('fiche Report modal absente ou en double : erreur, aucune écriture', async () => {
    globals = [];
    await assert.rejects(run({ write: true }), /introuvable/);
    globals = ['x', 'y'].map((_id) => ({ _id, type: 'global', excel_worksheetname: 'C2' }));
    await assert.rejects(run({ write: true }), /2 exemplaires/);
    assert.equal(updates, 0);
  });

  test('sans --uri, ou écriture hors base locale sans --allow-remote : refusé avant toute connexion', () => {
    const script = path.join(__dirname, '..', 'script', 'map_cyclologistique_charter_actions.js');
    const noUri = spawnSync(process.execPath, [script, '--write'], { encoding: 'utf8' });
    assert.equal(noUri.status, 1);
    assert.match(noUri.stderr, /Usage/);
    const remote = spawnSync(process.execPath, [script, '--write', '--uri', 'mongodb://user:secret@db.example.invalid/evalud'], { encoding: 'utf8' });
    assert.equal(remote.status, 1);
    assert.match(remote.stderr, /Refus : la base db\.example\.invalid/);
    assert.doesNotMatch(remote.stderr + remote.stdout, /secret/);
  });
});
