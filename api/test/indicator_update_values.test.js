/* eslint-env node */
// Mise à jour d'un indicateur : les valeurs saisies ne sont remises à zéro que si le type ou les valeurs
// possibles changent réellement, et cette remise à zéro est terminée avant la réponse.
// Lancer : npm test (aucune connexion MongoDB nécessaire : le stockage est simulé en mémoire).
process.env.SECRET = 'test-secret';

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

const User = require('../src/models/user');
const Indicator = require('../src/models/indicator');
const IndicatorValue = require('../src/models/indicator_value');
const Log = require('../src/models/log');
const sentry = require('../src/services/sentry');

let store;

sentry.capture = (error) => store.errors.push(error);

const IND = 'b00000000000000000000001';
const admin = { _id: 'u-admin', name: 'Admin', email: 'admin@test.fr', role: 'admin', collectivities: [] };

User.findOne = async () => admin;
Indicator.findById = async () => ({ ...store.indicator });
Indicator.findByIdAndUpdate = async (id, body) => {
  store.indicator = { ...store.indicator, ...body };
  return { ...store.indicator };
};
Log.insertMany = async () => {};
// Écriture différée : si la route n'attend pas la fin, la réponse arrive avant la remise à zéro
IndicatorValue.updateMany = (query, update) =>
  new Promise((resolve, reject) =>
    setTimeout(() => {
      if (store.failUpdate) return reject(new Error('échec simulé'));
      for (const v of store.values) if (String(v.indicator_id) === String(query.indicator_id)) Object.assign(v, update.$set);
      resolve({});
    }, 50),
  );

let server;
let baseUrl;

const call = async (method, path, body) => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `JWT ${jwt.sign({ _id: admin._id }, process.env.SECRET)}` },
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
  app.use('/indicator', require('../src/controllers/indicator'));
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

beforeEach(() => {
  store = {
    indicator: { _id: IND, name: 'Ancien nom', value_type: 'radio', value_possibilities: ['Oui', 'Non'] },
    values: [
      { _id: 'v1', indicator_id: IND, indicator_type: 'radio', indicator_value_possibilities: ['Oui', 'Non'], value: { radio: 'Oui' } },
      { _id: 'v2', indicator_id: IND, indicator_type: 'radio', indicator_value_possibilities: ['Oui', 'Non'], value: { radio: 'Non' } },
    ],
    errors: [],
    failUpdate: false,
  };
});

describe("Mise à jour d'un indicateur et valeurs saisies", () => {
  test('changer seulement le nom ne remet pas les valeurs à null', async () => {
    const res = await call('PUT', `/indicator/${IND}`, { name: 'Nouveau nom' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.name, 'Nouveau nom');
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.deepEqual(store.values.map((v) => v.value), [{ radio: 'Oui' }, { radio: 'Non' }]);
    assert.deepEqual(store.errors, []);
  });

  test('renvoyer le même type et les mêmes valeurs possibles ne remet pas les valeurs à null', async () => {
    const res = await call('PUT', `/indicator/${IND}`, { name: 'Nouveau nom', value_type: 'radio', value_possibilities: ['Oui', 'Non'] });
    assert.equal(res.status, 200);
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.deepEqual(store.values.map((v) => v.value), [{ radio: 'Oui' }, { radio: 'Non' }]);
  });

  test('un vrai changement de type remet les valeurs à null avant la réponse', async () => {
    const res = await call('PUT', `/indicator/${IND}`, { value_type: 'number' });
    assert.equal(res.status, 200);
    // Vérifié immédiatement, sans attendre : la remise à zéro doit déjà être faite
    assert.deepEqual(store.values.map((v) => v.value), [null, null]);
    assert.deepEqual(store.values.map((v) => v.indicator_type), ['number', 'number']);
    // Les valeurs possibles, non envoyées, restent celles de l'indicateur
    assert.deepEqual(store.values[0].indicator_value_possibilities, ['Oui', 'Non']);
  });

  test("un échec de la remise à zéro renvoie une erreur 500 au lieu d'un succès", async () => {
    store.failUpdate = true;
    const res = await call('PUT', `/indicator/${IND}`, { value_possibilities: ['Oui', 'Non', 'Peut-être'] });
    assert.equal(res.status, 500);
    assert.equal(res.body.ok, false);
    assert.equal(store.errors.length, 1);
  });
});
