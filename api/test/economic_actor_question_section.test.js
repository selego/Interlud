/* eslint-env node */
// Tests du champ « section » (étape du questionnaire) des questions acteurs économiques.
// Lancer : npm test (aucune connexion MongoDB : les documents sont de vrais documents Mongoose dont save() est simulé).
process.env.SECRET = 'test-secret';

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

const User = require('../src/models/user');
const EconomicActorQuestion = require('../src/models/economic_actor_question');
const EconomicActorAnswer = require('../src/models/economic_actor_answer');

const users = {
  admin: { _id: 'u-admin', name: 'Admin', role: 'admin' },
  collectivity: { _id: 'u-col', name: 'Agent EPCI', role: 'user' },
  ae1: { _id: 'u-ae1', name: 'AE 1', role: 'economic_actor', economic_actor_id: 'ea-1', economic_actor_name: 'Transports Un' },
};

let store;

// Vrai document Mongoose (schéma, valeurs par défaut et conversions appliqués), sans écriture en base.
const makeQuestion = (data) => {
  const doc = new EconomicActorQuestion(data);
  doc.save = async () => doc;
  return doc;
};

User.findOne = async (query) => Object.values(users).find((u) => u._id === query._id) || null;
EconomicActorQuestion.findById = async (id) => store.questions.find((q) => String(q._id) === id) || null;
EconomicActorQuestion.create = async (body) => {
  const doc = makeQuestion(body);
  store.questions.push(doc);
  return doc;
};
EconomicActorAnswer.findOneAndUpdate = async (filter, update) => {
  const answer = { ...filter, ...update };
  store.answers.push(answer);
  return answer;
};

let server;
let baseUrl;

const call = async (method, path, who, body) => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: `JWT ${jwt.sign({ _id: users[who]._id }, process.env.SECRET)}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  try {
    return { status: response.status, body: JSON.parse(text) };
  } catch (e) {
    return { status: response.status, body: null };
  }
};

before(async () => {
  const app = express();
  app.set('env', 'test');
  app.use(cookieParser());
  app.use(express.json());
  require('../src/services/passport')(app);
  app.use('/economic_actor_question', require('../src/controllers/economic_actor_question'));
  app.use('/economic_actor_answer', require('../src/controllers/economic_actor_answer'));
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

beforeEach(() => {
  store = {
    questions: [makeQuestion({ label: 'Nombre de véhicules', type: 'number' })],
    answers: [],
  };
});

describe('Section de la question (section)', () => {
  test('par défaut, une question est sans section', () => {
    assert.equal(store.questions[0].section, '');
  });

  test("l'admin range une question dans une section, la renomme puis la retire", async () => {
    const created = await call('POST', '/economic_actor_question', 'admin', { label: 'Tonnage annuel', section: '  Vos livraisons  ' });
    assert.equal(created.status, 200);
    assert.equal(created.body.data.section, 'Vos livraisons');

    const id = created.body.data._id;
    const renamed = await call('PUT', `/economic_actor_question/${id}`, 'admin', { section: 'Votre flotte' });
    assert.equal(renamed.body.data.section, 'Votre flotte');

    // Sans le champ dans le corps, la section existante est conservée
    const relabeled = await call('PUT', `/economic_actor_question/${id}`, 'admin', { label: 'Tonnage annuel livré' });
    assert.equal(relabeled.body.data.section, 'Votre flotte');

    const cleared = await call('PUT', `/economic_actor_question/${id}`, 'admin', { section: '' });
    assert.equal(cleared.body.data.section, '');
  });

  test('un AE ou un utilisateur de collectivité ne peut pas modifier la section', async () => {
    const id = String(store.questions[0]._id);
    for (const who of ['ae1', 'collectivity']) {
      assert.equal((await call('PUT', `/economic_actor_question/${id}`, who, { section: 'X' })).status, 401);
    }
    assert.equal(store.questions[0].section, '');
  });
});
