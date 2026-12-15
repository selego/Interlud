/* eslint-env node */
// Liens des notifications : seuls les chemins de l'application sont rendus cliquables.
// Lancer : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { internalPath } from "../src/utils/internalPath.js";

const ORIGIN = "https://app.exemple.test";

test("chemins internes acceptés tels quels", () => {
  assert.equal(internalPath("/collectivity?collectivityId=1", ORIGIN), "/collectivity?collectivityId=1");
  assert.equal(internalPath("/actions/12#indicateurs", ORIGIN), "/actions/12#indicateurs");
});

test("ancien lien absolu vers l'application : ramené à son chemin", () => {
  assert.equal(internalPath(`${ORIGIN}/collectivity`, ORIGIN), "/collectivity");
});

test("adresses externes refusées", () => {
  for (const redirect of ["https://exemple.com/connexion", "//exemple.com", "/\\exemple.com", "javascript:alert(1)", null, 12, { a: 1 }]) {
    assert.equal(internalPath(redirect, ORIGIN), null, JSON.stringify(redirect));
  }
});

test("caractères de contrôle refusés", () => {
  for (const redirect of ["/\t/exemple.com", "/\n/exemple.com", "/\r/exemple.com", "/\x00/exemple.com", "/\x7f/exemple.com", "/collectivity\t"]) {
    assert.equal(internalPath(redirect, ORIGIN), null, JSON.stringify(redirect));
  }
});

test("lien absolu de l'application dont le chemin commence par // ou /\\ : refusé", () => {
  for (const redirect of [`${ORIGIN}//exemple.com`, `${ORIGIN}/\\exemple.com`, `${ORIGIN}/.//exemple.com`, "/.//exemple.com"]) {
    assert.equal(internalPath(redirect, ORIGIN), null, redirect);
  }
});
