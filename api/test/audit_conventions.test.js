/* eslint-env node */
// Audit Adacis : SEC-13 (option de cookie inutilisée), QUAL-01 (pas de .lean() ni de .select() dans l'API, règle de api/CLAUDE.md)
// et QUAL-17 (écritures groupées toujours attendues avant la réponse).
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

// Commentaires retirés, pour ne viser que le code (les scripts hors ligne de api/script ne sont pas concernés)
const stripComments = (code) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const sources = listJs(path.join(__dirname, '..', 'src')).map((file) => ({ file, code: stripComments(fs.readFileSync(file, 'utf8')) }));

test('QUAL-01 : aucune requête Mongoose en .lean() ou .select() dans api/src', () => {
  const hits = sources.filter(({ code }) => /\.\s*(lean|select)\s*\(/.test(code)).map(({ file }) => path.relative(path.join(__dirname, '..'), file));
  assert.deepEqual(hits, []);
});

test('SEC-13 : le cookie de session ne porte plus d’option « origin » factice', () => {
  const userController = sources.find(({ file }) => file.endsWith(path.join('controllers', 'user.js')));
  assert.ok(userController);
  const start = userController.code.indexOf('const cookieOptions');
  assert.ok(start >= 0);
  const cookieOptions = userController.code.slice(start, userController.code.indexOf('\n};', start));
  assert.doesNotMatch(cookieOptions, /YOUR PROD URL/);
  assert.doesNotMatch(cookieOptions, /\borigin\s*:/);
});

test('QUAL-17 : chaque updateMany, deleteMany, insertMany ou bulkWrite de api/src est précédé de await ou return', () => {
  const hits = sources.flatMap(({ file, code }) => {
    const all = code.match(/\.\s*(updateMany|deleteMany|insertMany|bulkWrite)\s*\(/g) || [];
    const waited = code.match(/\b(await|return)\s+[\w$.]+\s*\.\s*(updateMany|deleteMany|insertMany|bulkWrite)\s*\(/g) || [];
    return all.length === waited.length ? [] : [path.relative(path.join(__dirname, '..'), file)];
  });
  assert.deepEqual(hits, []);
});
