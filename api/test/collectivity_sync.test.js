/* eslint-env node */
// Synchronisation des collectivités avec l'onglet « Données EPCI » du fichier maître : logique pure,
// sans base ni Microsoft Graph. Lancer : npm test.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { parseMasterRows, compareCollectivities, splitRemovable } = require('../src/utils/collectivitySync');
const { DEMO_COLLECTIVITY_NAME } = require('../src/utils/constants');

const row = (line, name, siren) => ({ line, name, siren, department: '59', year: 2024, area: 10 });
const db = (_id, name, siren) => ({ _id, name, siren });

describe('parseMasterRows', () => {
  test("repère l'en-tête, les colonnes et les numéros de ligne Excel", () => {
    const values = [
      ['Titre', '', '', '', ''],
      ['superf', 'an', 'codgeo', 'libgeo', 'Numéro dpt'],
      [12.5, 2024, '200093201', ' Ville de Lille ', '59'],
      ['', '', '', '', ''],
      [8, 2024, '', 'Île sans SIREN', '29'],
    ];
    const parsed = parseMasterRows(values, 3);
    assert.equal(parsed.headerLine, 4);
    assert.deepEqual(parsed.rows, [
      { line: 5, name: 'Ville de Lille', siren: 200093201, department: '59', year: 2024, area: 12.5 },
      { line: 7, name: 'Île sans SIREN', siren: null, department: '29', year: 2024, area: 8 },
    ]);
  });

  test('signale un en-tête ou une colonne manquante', () => {
    assert.match(parseMasterRows([['a', 'b']]).error, /libgeo/);
    assert.match(parseMasterRows([['libgeo', 'codgeo', 'an']]).error, /department, area/);
  });
});

describe('compareCollectivities', () => {
  test('SIREN identique, nom différent : rapprochée, ni créée ni obsolète', () => {
    const result = compareCollectivities([row(2, 'CA du Grand Nouveau Nom', 111)], [db('c1', 'CA Ancien Nom', 111)]);
    assert.deepEqual(result.missing, []);
    assert.deepEqual(result.obsolete, []);
    assert.equal(result.renamed.length, 1);
    assert.equal(result.renamed[0].collectivity._id, 'c1');
  });

  test('nom identique sans SIREN : rapprochée par le nom (casse et espaces ignorés)', () => {
    const result = compareCollectivities([row(2, 'Ville  de Mulhouse', null)], [db('c1', 'ville de mulhouse', undefined)]);
    assert.deepEqual(result.missing, []);
    assert.deepEqual(result.obsolete, []);
    assert.deepEqual(result.renamed, []);
  });

  test('ligne absente de la base : à créer, avec son numéro de ligne', () => {
    const result = compareCollectivities([row(2, 'Existante', 111), row(9, 'Ville de Lille', 222)], [db('c1', 'Existante', 111)]);
    assert.deepEqual(result.missing.map((r) => r.line), [9]);
  });

  test('collectivité de démonstration exclue des obsolètes', () => {
    const result = compareCollectivities([row(2, 'Existante', 111)], [db('c1', 'Existante', 111), db('demo', DEMO_COLLECTIVITY_NAME, null), db('old', 'Ancien EPCI fusionné', 333)]);
    assert.deepEqual(result.obsolete.map((c) => c._id), ['old']);
  });

  test("regroupement partageant le SIREN d'un EPCI existant : jamais créé", () => {
    const result = compareCollectivities([row(2, 'Métropole Savoie (Grand Lac)', 444), row(3, 'Grand Lac', 444)], [db('c1', 'Grand Lac', 444)]);
    assert.deepEqual(result.missing, []);
    assert.deepEqual(result.renamed, []);
    assert.deepEqual(result.groupings.map((r) => r.line), [2]);
    assert.deepEqual(result.obsolete, []);
  });

  test('regroupement dont aucun EPCI n’est en base : seule la ligne principale est créée', () => {
    const result = compareCollectivities([row(2, 'Métropole Savoie (Grand Lac)', 444), row(3, 'Grand Lac', 444)], []);
    assert.deepEqual(result.missing.map((r) => r.name), ['Grand Lac']);
    assert.deepEqual(result.groupings.map((r) => r.line), [2]);
  });
});

describe('splitRemovable', () => {
  test('seules les obsolètes totalement vides sont supprimables, les autres sont refusées', () => {
    const obsolete = [db('empty', 'Vide', 1), db('users', 'Avec membres', 2), db('values', 'Avec valeurs', 3), db('ea', 'Avec acteur économique', 5), db('unknown', 'Non comptée', 4)];
    const zero = { users: 0, actions: 0, charterActions: 0, indicatorValues: 0, economicActors: 0 };
    const { removable, refused } = splitRemovable(obsolete, { empty: zero, users: { ...zero, users: 2 }, values: { ...zero, indicatorValues: 5 }, ea: { ...zero, economicActors: 1 } });
    assert.deepEqual(removable.map((c) => c._id), ['empty']);
    assert.deepEqual(refused.map((c) => c._id), ['users', 'values', 'ea', 'unknown']);
  });
});

describe('revue : cellules vides et noms en double', () => {
  test('année, superficie et département vides ou non numériques ne donnent ni NaN ni « undefined »', () => {
    const values = [['libgeo', 'codgeo', 'num_dpt', 'an', 'superf'], ['Ville A', '', null, 'N/A', '12,5']];
    const [row] = parseMasterRows(values).rows;
    assert.equal(row.department, undefined);
    assert.equal(row.year, undefined);
    assert.equal(row.area, 12.5);
  });

  test('deux lignes absentes au même nom (casse et espaces près) ne sont créées qu’une fois', () => {
    const rows = [
      { line: 2, name: 'Ville de X', siren: null },
      { line: 3, name: 'ville  de x', siren: null },
    ];
    const result = compareCollectivities(rows, []);
    assert.deepEqual(result.missing.map((r) => r.line), [2]);
    assert.deepEqual(result.duplicates.map((r) => r.line), [3]);
  });

  test('une obsolète avec des droits, un historique ou un fichier SharePoint est refusée', () => {
    const zero = { users: 0, actions: 0, charterActions: 0, indicatorValues: 0, economicActors: 0, actionRights: 0, logs: 0, sharepointFiles: 0 };
    const obsolete = [{ _id: 'a' }, { _id: 'b' }, { _id: 'c' }, { _id: 'd' }];
    const { removable, refused } = splitRemovable(obsolete, { a: zero, b: { ...zero, actionRights: 1 }, c: { ...zero, logs: 3 }, d: { ...zero, sharepointFiles: 1 } });
    assert.deepEqual(removable.map((c) => c._id), ['a']);
    assert.deepEqual(refused.map((c) => c._id), ['b', 'c', 'd']);
  });
});

describe('homonymes', () => {
  const name = 'CC des Quatre Rivières';
  const existing = db('a', name, 111);
  const other = row(1158, name, 247400666);

  test('un SIREN différent ne valide pas le nom et déclenche une vérification manuelle', () => {
    const result = compareCollectivities([other], [existing]);
    assert.deepEqual(result.homonyms, [other]);
    assert.deepEqual(result.missing, []);
    assert.deepEqual(result.obsolete, [existing]);
  });

  test('les deux homonymes déjà en base sont reconnus par SIREN, y compris après renommage', () => {
    const renamed = db('b', name + ' (Haute-Savoie)', other.siren);
    const result = compareCollectivities([row(3, name, 111), other], [existing, renamed]);
    assert.deepEqual(result.renamed, [{ row: other, collectivity: renamed }]);
    assert.deepEqual(result.homonyms, []);
    assert.deepEqual(result.obsolete, []);
    assert.deepEqual(result.missing, []);
    assert.deepEqual(compareCollectivities([other], [existing, renamed]).obsolete, [existing]);
  });

  test('deux homonymes absents ne sont ni dédoublonnés ni créés arbitrairement', () => {
    const rows = [row(3, 'CC  DES QUATRE RIVIÈRES', 111), other];
    const result = compareCollectivities(rows, []);
    assert.deepEqual(result.homonyms, rows);
    assert.deepEqual(result.missing, []);
    assert.deepEqual(result.duplicates, []);
    assert.deepEqual(compareCollectivities(rows, [db('a', name, null)]).homonyms, rows);
  });

  test('le nom reste utilisable quand un seul SIREN est connu', () => {
    assert.deepEqual(compareCollectivities([other], [db('a', name, null)]).missing, []);
    assert.deepEqual(compareCollectivities([row(2, name, null)], [existing]).obsolete, []);
  });
});
