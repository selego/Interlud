/* eslint-env node */
// Tests de la FAQ administrable : import idempotent de la FAQ d'origine, création refusée avant import, validation des champs.
// Lancer : npm test (aucune connexion MongoDB nécessaire, le modèle est simulé en mémoire avec un index unique sur source_key).
process.env.SECRET = 'test-secret';

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

const User = require('../src/models/user');
const FaqQuestion = require('../src/models/faq_question');
const FAQ_DEFAULTS = require('../src/utils/faqDefaults');
const ERROR_CODES = require('../src/utils/errorCodes');

const users = {
  admin: { _id: 'u-admin', name: 'Admin', role: 'admin' },
  collectivity: { _id: 'u-col', name: 'Agent EPCI', role: 'user' },
};

// ---------- Modèle simulé ----------
let store;
let nextId;

const newId = () => (nextId++).toString(16).padStart(24, '0');
const makeDoc = (data) => ({
  featured: false,
  order: 0,
  ...data,
  set(values) {
    Object.assign(this, values);
  },
  async save() {},
});
const tick = () => new Promise((resolve) => setImmediate(resolve));
const chain = (rows) => {
  const query = { sort: () => query, then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject) };
  return query;
};

User.findOne = async (query) => Object.values(users).find((u) => u._id === query._id) || null;

FaqQuestion.exists = async () => (store.length ? { _id: store[0]._id } : null);
FaqQuestion.find = () => chain([...store].sort((a, b) => a.order - b.order));
FaqQuestion.findOne = () => chain([...store].sort((a, b) => b.order - a.order)[0] || null);
FaqQuestion.findById = async (id) => store.find((q) => q._id === id) || null;
FaqQuestion.findByIdAndDelete = async (id) => {
  const doc = store.find((q) => q._id === id) || null;
  store = store.filter((q) => q._id !== id);
  return doc;
};
FaqQuestion.create = async (body) => {
  const doc = makeDoc({ ...body, _id: newId() });
  store.push(doc);
  return doc;
};
// Upsert $setOnInsert avec index unique sur source_key, entrelacé entre requêtes concurrentes comme en base.
FaqQuestion.bulkWrite = async (ops) => {
  let duplicate = null;
  for (const { updateOne } of ops) {
    const key = updateOne.filter.source_key;
    await tick();
    if (store.some((q) => q.source_key === key)) continue;
    await tick();
    if (store.some((q) => q.source_key === key)) {
      duplicate = Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
      continue;
    }
    store.push(makeDoc({ ...updateOne.update.$setOnInsert, _id: newId() }));
  }
  if (duplicate) throw duplicate;
};

// ---------- Serveur de test ----------
let server;
let baseUrl;

const call = async (method, path, who, body) => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: `JWT ${jwt.sign({ _id: users[who]._id }, process.env.SECRET)}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (e) {
    json = null;
  }
  return { status: response.status, body: json };
};

before(async () => {
  const app = express();
  app.set('env', 'test');
  app.use(cookieParser());
  app.use(express.json());
  require('../src/services/passport')(app);
  app.use('/faq_question', require('../src/controllers/faq_question'));
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

beforeEach(() => {
  nextId = 1;
  store = [];
});

const sourceKeys = () => store.map((q) => q.source_key).filter(Boolean).sort();
const defaultKeys = FAQ_DEFAULTS.map((item) => item.id).sort();

describe("Import de la FAQ d'origine", () => {
  test('double import simultané : aucune question en double', async () => {
    const [first, second] = await Promise.all([call('POST', '/faq_question/import', 'admin'), call('POST', '/faq_question/import', 'admin')]);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(store.length, FAQ_DEFAULTS.length);
    assert.deepEqual(sourceKeys(), defaultKeys);
  });

  test('import relancé : rien n’est recréé', async () => {
    assert.equal((await call('POST', '/faq_question/import', 'admin')).status, 200);
    assert.equal((await call('POST', '/faq_question/import', 'admin')).status, 200);
    assert.equal(store.length, FAQ_DEFAULTS.length);
  });

  test('reprise après un import partiel : seules les questions manquantes sont ajoutées, les modifications sont conservées', async () => {
    FAQ_DEFAULTS.slice(0, 3).forEach((item, index) =>
      store.push(makeDoc({ _id: newId(), source_key: item.id, question: index === 0 ? 'Question modifiée' : item.question, answer: item.answer, category: item.category, order: index + 1 })),
    );
    const imported = await call('POST', '/faq_question/import', 'admin');
    assert.equal(imported.status, 200);
    assert.equal(imported.body.data.length, FAQ_DEFAULTS.length);
    assert.deepEqual(sourceKeys(), defaultKeys);
    assert.equal(store.find((q) => q.source_key === FAQ_DEFAULTS[0].id).question, 'Question modifiée');
  });

  test('import réservé aux administrateurs', async () => {
    assert.equal((await call('POST', '/faq_question/import')).status, 401);
    assert.equal((await call('POST', '/faq_question/import', 'collectivity')).status, 401);
    assert.equal(store.length, 0);
  });
});

describe('Création avant import', () => {
  test("refusée tant que la FAQ d'origine n'est pas importée, qui reste affichée", async () => {
    const created = await call('POST', '/faq_question', 'admin', { question: 'Nouvelle ?', answer: 'Oui.', category: 'compte' });
    assert.equal(created.status, 400);
    assert.equal(created.body.code, ERROR_CODES.FAQ_NOT_IMPORTED);
    assert.equal(store.length, 0);
    const search = await call('POST', '/faq_question/search', null, {});
    assert.equal(search.body.isDefault, true);
    assert.equal(search.body.data.length, FAQ_DEFAULTS.length);
  });

  test("acceptée après l'import, en fin de liste", async () => {
    await call('POST', '/faq_question/import', 'admin');
    const created = await call('POST', '/faq_question', 'admin', { question: 'Nouvelle ?', answer: 'Oui.', category: 'compte' });
    assert.equal(created.status, 200);
    assert.equal(created.body.data.order, FAQ_DEFAULTS.length + 1);
    assert.equal(store.length, FAQ_DEFAULTS.length + 1);
  });
});

describe('Validation', () => {
  beforeEach(async () => {
    await call('POST', '/faq_question/import', 'admin');
  });

  test('identifiant invalide : 400', async () => {
    assert.equal((await call('GET', '/faq_question/pas-un-id', 'admin')).status, 400);
    assert.equal((await call('PUT', '/faq_question/pas-un-id', 'admin', { question: 'Q ?' })).status, 400);
    assert.equal((await call('DELETE', '/faq_question/pas-un-id', 'admin')).status, 400);
    assert.equal((await call('GET', `/faq_question/${'f'.repeat(24)}`, 'admin')).status, 404);
  });

  test('catégorie inconnue ou types invalides : 400', async () => {
    const base = { question: 'Q ?', answer: 'R.', category: 'compte' };
    for (const body of [{ ...base, category: 'inconnue' }, { ...base, question: 12 }, { ...base, answer: '  ' }, { ...base, featured: 'oui' }, { ...base, order: '3' }]) {
      assert.equal((await call('POST', '/faq_question', 'admin', body)).status, 400);
    }
    const id = store[0]._id;
    assert.equal((await call('PUT', `/faq_question/${id}`, 'admin', { category: 'inconnue' })).status, 400);
    assert.equal((await call('PUT', `/faq_question/${id}`, 'admin', { answer: { $gt: '' } })).status, 400);
  });

  test('seuls les champs modifiables sont enregistrés', async () => {
    const created = await call('POST', '/faq_question', 'admin', { question: ' Q ? ', answer: 'R.', category: 'compte', source_key: 'qui-peut-utiliser', _id: 'x', createdAt: '2000-01-01' });
    assert.equal(created.status, 200);
    const doc = store.find((q) => q._id === created.body.data._id);
    assert.equal(doc.question, 'Q ?');
    assert.equal(doc.source_key, undefined);
    assert.equal(doc.createdAt, undefined);

    const id = store[0]._id;
    const updated = await call('PUT', `/faq_question/${id}`, 'admin', { question: 'Modifiée ?', featured: true, order: 5, source_key: 'autre' });
    assert.equal(updated.status, 200);
    assert.equal(store[0].question, 'Modifiée ?');
    assert.equal(store[0].featured, true);
    assert.equal(store[0].order, 5);
    assert.equal(store[0].source_key, FAQ_DEFAULTS[0].id);
  });
});
