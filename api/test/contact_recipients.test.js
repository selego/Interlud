/* eslint-env node */
// Formulaire « Contactez-nous » : destinataires lus depuis CONTACT_RECIPIENTS, erreur propre si la variable est vide,
// champs du formulaire échappés dans le HTML du mail, adresse de réponse contrôlée avant l'envoi.
// Lancer : npm test (aucune connexion MongoDB ni envoi réel : brevo et Sentry sont simulés).
process.env.SECRET = 'test-secret';

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const brevo = require('../src/services/brevo');
const sentry = require('../src/services/sentry');
const ERROR_CODES = require('../src/utils/errorCodes');

// ---------- Services simulés ----------
let sentEmails;
let captured;

brevo.sendEmail = async (html, options) => {
  sentEmails.push({ html, options });
};
sentry.capture = (error) => captured.push(error);

// Recharge la config et le contrôleur pour relire CONTACT_RECIPIENTS
const loadContactRouter = (recipients) => {
  delete process.env.CONTACT_RECIPIENTS;
  if (recipients !== undefined) process.env.CONTACT_RECIPIENTS = recipients;
  delete require.cache[require.resolve('../src/config')];
  delete require.cache[require.resolve('../src/controllers/contact')];
  return require('../src/controllers/contact');
};

// ---------- Serveur de test ----------
const servers = [];

const startServer = async (recipients) => {
  const app = express();
  app.use(express.json());
  app.use('/contact', loadContactRouter(recipients));
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}`;
};

const post = async (baseUrl, body) => {
  const response = await fetch(`${baseUrl}/contact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
};

const validBody = {
  name: 'Camille Martin',
  email: 'camille@example.org',
  subject: 'Question sur les indicateurs',
  message: 'Bonjour, une question.',
};

let configured;
let empty;
let missing;

before(async () => {
  configured = await startServer(' premier@example.com, second@example.com ;, troisieme@example.com ');
  empty = await startServer('  , ');
  missing = await startServer(undefined);
});

after(() => servers.forEach((server) => server.close()));

beforeEach(() => {
  sentEmails = [];
  captured = [];
});

describe('POST /contact', () => {
  test('envoie le message à tous les destinataires de CONTACT_RECIPIENTS', async () => {
    const res = await post(configured, validBody);

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true });
    assert.equal(sentEmails.length, 1);
    assert.deepEqual(sentEmails[0].options.to, [
      { email: 'premier@example.com' },
      { email: 'second@example.com' },
      { email: 'troisieme@example.com' },
    ]);
    assert.deepEqual(sentEmails[0].options.replyTo, { email: validBody.email, name: validBody.name });
    assert.deepEqual(sentEmails[0].options.sender, { name: 'Evalud', email: 'interlud@selego.co' });
    assert.deepEqual(sentEmails[0].options.tags, ['contact']);
    assert.match(sentEmails[0].html, /^<!DOCTYPE html>/);
    assert.match(sentEmails[0].options.textContent, /Camille Martin <camille@example\.org>/);
    assert.match(sentEmails[0].options.textContent, /Bonjour, une question\./);
    assert.equal(captured.length, 0);
  });

  for (const email of ['pas-une-adresse', 'a@b', 'x@example.org"><img src=x>', 'deux mots@example.org', 'a@@example.org', 'a@b..c', 'a@.b.c', 'a@b.c.', `a@${'x'.repeat(250)}.fr`, ['a@example.org']]) {
    test(`adresse invalide (${JSON.stringify(email)}) : 400 INVALID_EMAIL sans appel Brevo`, async () => {
      const res = await post(configured, { ...validBody, email });

      assert.equal(res.status, 400);
      assert.deepEqual(res.body, { ok: false, code: ERROR_CODES.INVALID_EMAIL });
      assert.equal(sentEmails.length, 0);
      assert.equal(captured.length, 0);
    });
  }

  test('adresse entourée d’espaces : acceptée et transmise sans les espaces', async () => {
    const res = await post(configured, { ...validBody, email: '  camille@example.org ' });
    assert.equal(res.status, 200);
    assert.equal(sentEmails[0].options.replyTo.email, 'camille@example.org');
  });

  test('saisie de plusieurs dizaines de milliers de caractères : refusée sans bloquer le serveur', async () => {
    const start = Date.now();
    const res = await post(configured, { ...validBody, email: `a@${'.'.repeat(50000)} ` });
    assert.equal(res.status, 400);
    assert.ok(Date.now() - start < 500);
  });

  for (const [label, getUrl] of [
    ['vide', () => empty],
    ['absente', () => missing],
  ]) {
    test(`variable ${label} : erreur serveur propre, signalée à Sentry, aucun envoi`, async () => {
      const res = await post(getUrl(), validBody);

      assert.equal(res.status, 500);
      assert.deepEqual(res.body, { ok: false, code: ERROR_CODES.SERVER_ERROR });
      assert.equal(sentEmails.length, 0);
      assert.equal(captured.length, 1);
    });
  }

  test('les champs du formulaire sont échappés dans le HTML, l’objet reste en texte brut', async () => {
    const res = await post(configured, {
      name: '<b>Pirate</b><img src=x>',
      email: 'x@example.org',
      subject: '<i>Objet</i>',
      message: '<script>alert("x")</script>',
    });

    assert.equal(res.status, 200);
    const { html, options } = sentEmails[0];
    assert.ok(!html.includes('<script>'), 'la balise <script> ne doit pas ressortir telle quelle');
    assert.ok(html.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'));
    assert.ok(!html.includes('<b>Pirate</b>'));
    assert.ok(html.includes('&lt;b&gt;Pirate&lt;/b&gt;'));
    assert.ok(!html.includes('<img'));
    assert.ok(!html.includes('<i>Objet</i>'));
    // L'objet d'un mail est du texte brut : il n'est pas échappé en HTML
    assert.equal(options.subject, '[Evalud Contact] <i>Objet</i>');
  });

  test('champ manquant : 400 sans envoi', async () => {
    const res = await post(configured, { ...validBody, message: '' });

    assert.equal(res.status, 400);
    assert.equal(sentEmails.length, 0);
  });
});
