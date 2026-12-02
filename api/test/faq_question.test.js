/* eslint-env node */
// Tests de la FAQ administrable : import de la FAQ d'origine en transaction (tout ou rien, une seule fois), création refusée avant import, validation des champs.
// Lancer : npm test (aucune connexion MongoDB nécessaire, le modèle et la transaction sont simulés en mémoire, avec un index unique sur source_key).
process.env.SECRET = 'test-secret';

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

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

// exists() est attendu directement ou avec .session(session)
FaqQuestion.exists = () => {
  const run = () => (store.length ? { _id: store[0]._id } : null);
  return { session: async () => run(), then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject) };
};
FaqQuestion.init = async () => {};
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

// Transaction simulée : les insertions ne sont visibles qu'au commit (isolation), annulées en cas d'erreur (rollback),
// et la transaction est relancée sur une erreur transitoire (conflit d'écriture), comme mongoose.connection.transaction().
let failInsertAfter = null; // nombre d'insertions avant l'échec simulé de insertMany
const activeSessions = new Set();
mongoose.connection.transaction = async (fn) => {
  for (;;) {
    const session = { pending: [] };
    activeSessions.add(session);
    try {
      const result = await fn(session);
      store.push(...session.pending);
      return result;
    } catch (error) {
      if (!error.errorLabels?.includes('TransientTransactionError')) throw error;
    } finally {
      activeSessions.delete(session);
    }
  }
};
// Index unique sur source_key, vérifié aussi contre les insertions non validées des autres transactions (conflit d'écriture)
FaqQuestion.insertMany = async (docs, options) => {
  assert.ok(options?.session?.pending, 'insertMany hors transaction');
  for (const [index, data] of docs.entries()) {
    if (index === failInsertAfter) throw new Error('échec simulé au milieu de insertMany');
    await tick();
    const others = [...activeSessions].filter((s) => s !== options.session).flatMap((s) => s.pending);
    if ([...store, ...others].some((q) => q.source_key === data.source_key)) {
      throw Object.assign(new Error('WriteConflict'), { code: 112, errorLabels: ['TransientTransactionError'] });
    }
    options.session.pending.push(makeDoc({ ...data, _id: newId() }));
  }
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
  failInsertAfter = null;
});

const sourceKeys = () => store.map((q) => q.source_key).filter(Boolean).sort();
const defaultKeys = FAQ_DEFAULTS.map((item) => item.id).sort();

describe("Import de la FAQ d'origine", () => {
  test('double import simultané : exactement les questions d’origine, sans doublon', async () => {
    const [first, second] = await Promise.all([call('POST', '/faq_question/import', 'admin'), call('POST', '/faq_question/import', 'admin')]);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(store.length, FAQ_DEFAULTS.length);
    assert.deepEqual(sourceKeys(), defaultKeys);
    assert.equal(second.body.data.length, FAQ_DEFAULTS.length);
  });

  test('échec au milieu de l’import : transaction annulée, aucune question en base, FAQ d’origine toujours affichée', async () => {
    failInsertAfter = 4;
    const imported = await call('POST', '/faq_question/import', 'admin');
    assert.equal(imported.status, 500);
    assert.equal(store.length, 0);
    const search = await call('POST', '/faq_question/search', null, {});
    assert.equal(search.body.isDefault, true);
    assert.equal(search.body.data.length, FAQ_DEFAULTS.length);
    // L'import relancé passe en entier
    failInsertAfter = null;
    assert.equal((await call('POST', '/faq_question/import', 'admin')).status, 200);
    assert.deepEqual(sourceKeys(), defaultKeys);
  });

  test('FAQ déjà importée : rien n’est réinséré, une question d’origine supprimée ne revient pas', async () => {
    assert.equal((await call('POST', '/faq_question/import', 'admin')).status, 200);
    const removed = store[0];
    assert.equal((await call('DELETE', `/faq_question/${removed._id}`, 'admin')).status, 200);
    const again = await call('POST', '/faq_question/import', 'admin');
    assert.equal(again.status, 200);
    assert.equal(again.body.data.length, FAQ_DEFAULTS.length - 1);
    assert.equal(store.length, FAQ_DEFAULTS.length - 1);
    assert.ok(!store.some((q) => q.source_key === removed.source_key));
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
