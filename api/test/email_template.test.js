/* eslint-env node */
// Gabarit commun des mails (services/emailTemplate) : document HTML complet, valeurs échappées,
// lien de secours sous le bouton, pied de page et version texte construite à partir des mêmes champs.
// Lancer : npm test (aucun envoi, aucune connexion MongoDB).
const { test } = require('node:test');
const assert = require('node:assert/strict');

const config = require('../src/config');
const { renderEmail, escapeHtml, EMAIL_SENDER, GREEN, SIGNATURE_GREEN, FOOTER_GREY } = require('../src/services/emailTemplate');

const base = {
  title: 'Titre <du> mail',
  preheader: 'Aperçu <court>',
  greetingName: 'Léa <b>Martin</b>',
  paragraphs: [`Vous avez rejoint <strong>${escapeHtml('Agglo & <A>')}</strong>.`],
  ctaUrl: 'https://app.exemple.fr/invite?token=abc&x="1"',
  ctaLabel: "Accepter l'invitation",
  footerReason: 'Vous recevez ce message car <test>.',
};

test('document HTML complet : doctype, langue, charset, viewport, titre, mise en page en tableaux de 600 px', () => {
  const { html } = renderEmail(base);

  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<html lang="fr"/);
  assert.match(html, /<meta charset="utf-8">/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(html, /<title>Titre &lt;du&gt; mail<\/title>/);
  assert.match(html, /<table role="presentation" width="600"[^>]*max-width: 600px/);
  assert.doesNotMatch(html, /<div style="font-family/);
});

test('les valeurs sont échappées : titre, préheader, salutation, adresse du bouton, raison de l’envoi', () => {
  const { html } = renderEmail(base);

  assert.ok(html.includes('Bonjour Léa &lt;b&gt;Martin&lt;/b&gt;,</p>'));
  assert.ok(html.includes('Aperçu &lt;court&gt;'));
  assert.ok(html.includes('<strong>Agglo &amp; &lt;A&gt;</strong>'));
  assert.ok(html.includes('href="https://app.exemple.fr/invite?token=abc&amp;x=&quot;1&quot;"'));
  assert.ok(html.includes('Vous recevez ce message car &lt;test&gt;.'));
  assert.ok(!html.includes('<b>Martin</b>'));
  assert.ok(!html.includes('<test>'));
});

test('bouton compatible Outlook et lien de secours en clair', () => {
  const { html } = renderEmail(base);

  assert.match(html, new RegExp(`<td align="center" bgcolor="${GREEN}"[^>]*>\\s*<a href="[^"]+"[^>]*display: block`));
  assert.ok(html.includes('Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :'));
  assert.ok(html.includes('>https://app.exemple.fr/invite?token=abc&amp;x=&quot;1&quot;</a>'));
});

test('sans bouton : ni bouton ni lien de secours', () => {
  const { html, text } = renderEmail({ ...base, ctaUrl: undefined });

  assert.ok(!html.includes('Si le bouton ne fonctionne pas'));
  assert.ok(!text.includes("Accepter l'invitation"));
});

test('salutation sans nom : « Bonjour, » (jamais « Bonjour undefined »)', () => {
  for (const greetingName of [undefined, null, '']) {
    const { html, text } = renderEmail({ ...base, greetingName });
    assert.ok(html.includes('Bonjour,</p>'));
    assert.ok(text.includes('Bonjour,'));
    assert.ok(!/undefined|null/.test(html + text));
  }
});

test('pied de page : raison de l’envoi, politique de confidentialité, mention Evalud ; couleurs de la charte inchangées', () => {
  const { html } = renderEmail(base);

  assert.ok(html.includes(`href="${config.APP_URL}/politique-de-confidentialite"`));
  assert.ok(html.includes(`© ${new Date().getFullYear()} Evalud - Programme InTerLUD+`));
  assert.ok(html.includes(`color: ${SIGNATURE_GREEN};">L'équipe Evalud</strong>`));
  assert.ok(html.includes(`color: ${FOOTER_GREY}`));
  assert.deepEqual([GREEN, SIGNATURE_GREEN, FOOTER_GREY], ['#2DAC6A', '#2DAC6A', '#768776']);
  assert.ok(!/EVALUD/.test(html.replace(/Evalud/g, '')));
  assert.ok(!html.includes('linear-gradient'));
  assert.ok(renderEmail({ ...base, withLogo: true }).html.includes('background-image: linear-gradient(135deg, #2DAC6A 0%, #56BDB8 100%)'));
});

test('version texte : mêmes champs, sans balise ni entité, avec l’adresse du bouton et le pied de page', () => {
  const { text } = renderEmail(base);

  assert.ok(text.startsWith('Titre <du> mail'));
  assert.ok(text.includes('Bonjour Léa <b>Martin</b>,'));
  assert.ok(text.includes('Vous avez rejoint Agglo & <A>.'));
  assert.ok(text.includes(`Accepter l'invitation :\n${base.ctaUrl}`));
  assert.ok(text.includes("Cordialement,\nL'équipe Evalud"));
  assert.ok(text.includes('Vous recevez ce message car <test>.'));
  assert.ok(text.includes(`Politique de confidentialité : ${config.APP_URL}/politique-de-confidentialite`));
  assert.ok(!/<strong>|&amp;|&lt;/.test(text));
});

test('bloc de détails (formulaire de contact) : valeurs échappées, retours à la ligne conservés', () => {
  const { html, text } = renderEmail({
    title: 'Nouveau message',
    withGreeting: false,
    withSignature: false,
    details: [{ label: 'Message', value: 'Ligne 1\n<script>x</script>', box: true }],
    footerReason: 'Raison.',
  });

  assert.ok(html.includes('Ligne 1<br>&lt;script&gt;x&lt;/script&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('Bonjour'));
  assert.ok(!html.includes('Cordialement'));
  assert.ok(text.includes('Message :\nLigne 1\n<script>x</script>'));
});

test('logo optionnel, avec largeur et hauteur explicites', () => {
  assert.ok(!renderEmail(base).html.includes('<img'));
  assert.match(renderEmail({ ...base, withLogo: true }).html, /<img src="https:\/\/[^"]+" alt="InTerLUD\+" width="178" height="40"/);
});

test('expéditeur unique « Evalud »', () => {
  assert.deepEqual(EMAIL_SENDER, { name: 'Evalud', email: 'interlud@selego.co' });
});
