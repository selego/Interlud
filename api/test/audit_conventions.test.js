/* eslint-env node */
// Audit Adacis : SEC-13 (option de cookie inutilisée) et QUAL-01 (pas de .lean() ni de .select() dans l'API, règle de api/CLAUDE.md).
// Lancer : npm test (lecture des sources seulement, aucune connexion MongoDB).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const listJs = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listJs(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });

const sources = listJs(path.join(__dirname, '..', 'src')).map((file) => ({ file, code: fs.readFileSync(file, 'utf8') }));

test('QUAL-01 : aucune requête Mongoose en .lean() ou .select() dans api/src', () => {
  const hits = sources.filter(({ code }) => /\.lean\(\)|\.select\(/.test(code)).map(({ file }) => path.relative(path.join(__dirname, '..'), file));
  assert.deepEqual(hits, []);
});

test('SEC-13 : le cookie de session ne porte plus d’option « origin » factice', () => {
  const userController = sources.find(({ file }) => file.endsWith(path.join('controllers', 'user.js')));
  assert.ok(userController);
  assert.doesNotMatch(userController.code, /YOUR PROD URL/);
  assert.doesNotMatch(userController.code, /\borigin:\s*['"]/);
});
