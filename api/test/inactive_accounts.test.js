/* eslint-env node */
// Comptes inactifs (RGPD) : avertissement 21 jours avant les 24 mois, puis anonymisation.
// Lancer : npm test (aucune connexion MongoDB, aucun mail : modèles et envoi Brevo simulés en mémoire).
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const User = require('../src/models/user');
const Log = require('../src/models/log');
const Action = require('../src/models/action');
const EconomicActorAnswer = require('../src/models/economic_actor_answer');
const UserActionRight = require('../src/models/user_action_right');
const Notification = require('../src/models/notification');
const brevo = require('../src/services/brevo');
const { runInactiveAccountsJob, getAccountStep } = require('../src/services/inactiveAccounts');

const day = (iso) => new Date(`${iso}T08:00:00.000Z`);

// ---------- Base simulée ----------
let users;
let mails;
let manyUpdates;

const matches = (doc, filter) =>
  Object.entries(filter).every(([key, value]) => {
    if (key === '_id' && value?.$ne) return doc._id !== value.$ne;
    if (key === '_id') return doc._id === value;
    if (value === null) return doc[key] === undefined || doc[key] === null;
    if (value?.$ne) return doc[key] !== value.$ne;
    if (value?.$elemMatch) return (doc[key] || []).some((item) => Object.entries(value.$elemMatch).every(([k, v]) => item[k] === v));
    if (value instanceof Date) return doc[key] instanceof Date && doc[key].getTime() === value.getTime();
    return doc[key] === value;
  });

User.find = async (filter) => users.filter((u) => matches(u, { anonymized_at: filter.anonymized_at }) && u.role !== 'admin').map((u) => ({ ...u }));
User.findOne = (filter) => ({
  sort: async () => users.filter((u) => u.anonymized_number > filter.anonymized_number.$gt).sort((a, b) => b.anonymized_number - a.anonymized_number)[0] || null,
});
User.countDocuments = async (filter) => users.filter((u) => matches(u, filter)).length;
User.updateOne = async (filter, update) => {
  const doc = users.find((u) => matches(u, filter));
  if (!doc) return { modifiedCount: 0 };
  Object.assign(doc, update.$set);
  Object.keys(update.$unset || {}).forEach((key) => delete doc[key]);
  return { modifiedCount: 1 };
};
[
  ['log', Log],
  ['action', Action],
  ['economic_actor_answer', EconomicActorAnswer],
  ['user_action_right', UserActionRight],
  ['notification', Notification],
].forEach(([name, Model]) => {
  Model.updateMany = async (filter, update) => {
    manyUpdates.push({ model: name, filter, update });
    return { modifiedCount: 1 };
  };
});
brevo.sendEmail = async (html, options) => {
  mails.push({ html, options });
};

const makeUser = (fields) => ({ _id: `id-${users.length + 1}`, role: 'user', status: 'active', name: 'Camille Martin', email: 'camille@example.com', password: 'hash', collectivities: [], createdAt: day('2020-01-01'), ...fields });

beforeEach(() => {
  users = [];
  mails = [];
  manyUpdates = [];
});

describe('calcul des échéances', () => {
  const user = { role: 'user', last_login_at: day('2024-03-01'), createdAt: day('2020-01-01') };

  test('rien avant 21 jours de l’échéance des 24 mois', () => {
    assert.equal(getAccountStep(user, day('2026-02-07')), null);
  });

  test('avertissement à 21 jours de l’échéance, suppression annoncée à l’échéance', () => {
    const step = getAccountStep(user, day('2026-02-08'));
    assert.equal(step.step, 'warn');
    assert.equal(step.deletion_date.toISOString(), day('2026-03-01').toISOString());
  });

  test('averti : rien avant l’échéance, anonymisation à l’échéance', () => {
    const warned = { ...user, inactive_warning_sent_at: day('2026-02-08') };
    assert.equal(getAccountStep(warned, day('2026-02-28')), null);
    assert.equal(getAccountStep(warned, day('2026-03-01')).step, 'anonymize');
  });

  test('jamais averti et déjà hors délai : avertissement d’abord, suppression 21 jours plus tard', () => {
    const step = getAccountStep(user, day('2026-12-15'));
    assert.equal(step.step, 'warn');
    assert.equal(step.deletion_date.toISOString(), day('2027-01-05').toISOString());
    assert.equal(getAccountStep({ ...user, inactive_warning_sent_at: day('2026-12-15') }, day('2027-01-04')), null);
  });

  test('à défaut de connexion : acceptation de l’invitation, puis création du compte', () => {
    assert.equal(getAccountStep({ role: 'user', invitation_accepted_at: day('2025-02-01'), createdAt: day('2020-01-01') }, day('2026-12-15')), null);
    assert.equal(getAccountStep({ role: 'user', createdAt: day('2024-12-01') }, day('2026-12-15')).step, 'warn');
  });

  test('super admin jamais concerné', () => {
    assert.equal(getAccountStep({ role: 'admin', last_login_at: day('2018-01-01') }, day('2026-12-15')), null);
  });

  test('une connexion après l’avertissement l’annule', () => {
    const relogged = { role: 'user', last_login_at: day('2026-02-20'), inactive_warning_sent_at: day('2026-02-09') };
    assert.equal(getAccountStep(relogged, day('2026-03-01')), null);
    assert.equal(getAccountStep(relogged, day('2028-01-31')).step, 'warn');
  });
});

describe('runInactiveAccountsJob', () => {
  test('à blanc : liste les comptes sans rien écrire ni envoyer', async () => {
    users.push(makeUser({ last_login_at: day('2024-03-01') }));
    users.push(makeUser({ last_login_at: day('2024-01-01'), inactive_warning_sent_at: day('2025-12-10') }));
    users.push(makeUser({ role: 'admin', last_login_at: day('2018-01-01') }));
    users.push(makeUser({ last_login_at: day('2026-12-01') }));
    const before = JSON.stringify(users);
    const summary = await runInactiveAccountsJob({ now: day('2026-02-15'), dryRun: true });
    assert.deepEqual(summary.warned.map((u) => u._id), ['id-1']);
    assert.deepEqual(summary.anonymized.map((u) => u._id), ['id-2']);
    assert.equal(JSON.stringify(users), before);
    assert.equal(mails.length, 0);
    assert.equal(manyUpdates.length, 0);
  });

  test('avertissement envoyé une seule fois, nom échappé, lien de connexion et date de suppression', async () => {
    users.push(makeUser({ name: '<b>Camille</b>', last_login_at: day('2024-03-01') }));
    await runInactiveAccountsJob({ now: day('2026-02-08') });
    await runInactiveAccountsJob({ now: day('2026-02-09') });
    assert.equal(mails.length, 1);
    assert.equal(users[0].inactive_warning_sent_at.toISOString(), day('2026-02-08').toISOString());
    assert.deepEqual(mails[0].options.to, [{ email: 'camille@example.com' }]);
    assert.equal(mails[0].options.sender.name, 'Evalud');
    assert.match(mails[0].html, /&lt;b&gt;Camille&lt;\/b&gt;/);
    assert.match(mails[0].html, /01\/03\/2026/);
    assert.match(mails[0].html, /href="http:\/\/localhost:3000"/);
  });

  test('échec de l’envoi : la date est retirée pour réessayer', async () => {
    users.push(makeUser({ last_login_at: day('2024-03-01') }));
    brevo.sendEmail = async () => {
      throw new Error('Brevo indisponible');
    };
    const summary = await runInactiveAccountsJob({ now: day('2026-02-09') });
    brevo.sendEmail = async (html, options) => {
      mails.push({ html, options });
    };
    assert.equal(summary.warned.length, 0);
    assert.equal(users[0].inactive_warning_sent_at, null);
  });

  test('anonymisation : données personnelles effacées, rattachements conservés, copies remplacées', async () => {
    users.push(makeUser({ name: 'Ancien', anonymized_at: day('2025-01-01'), anonymized_number: 4, status: 'inactive' }));
    users.push(
      makeUser({
        role: 'economic_actor',
        economic_actor_id: 'ea-1',
        economic_actor_name: 'Acteur',
        password_reset_token: 'tok',
        invitation_token: 'inv',
        last_login_at: day('2024-01-01'),
        inactive_warning_sent_at: day('2025-12-10'),
        collectivities: [{ id: 'c-1', name: 'Collectivité', role: 'admin', status: 'approved' }],
      }),
    );
    const summary = await runInactiveAccountsJob({ now: day('2026-02-15') });
    const user = users[1];
    assert.equal(user.name, 'Compte supprimé 5');
    assert.equal(user.email, 'compte-supprime-id-2@anonyme.invalid');
    assert.equal(user.password, undefined);
    assert.equal(user.password_reset_token, '');
    assert.equal(user.invitation_token, '');
    assert.equal(user.status, 'inactive');
    assert.equal(user.role, 'economic_actor');
    assert.equal(user.economic_actor_id, 'ea-1');
    assert.equal(user.collectivities[0].id, 'c-1');
    assert.equal(mails.length, 0);

    const logs = manyUpdates.find((u) => u.model === 'log');
    assert.deepEqual(logs.filter, { user_id: 'id-2' });
    assert.deepEqual(logs.update.$set, { user_name: 'Compte supprimé 5', user_email: 'compte-supprime-id-2@anonyme.invalid' });
    assert.deepEqual(manyUpdates.map((u) => u.model), ['log', 'action', 'economic_actor_answer', 'user_action_right', 'notification']);

    assert.deepEqual(summary.anonymized, [{ _id: 'id-2', last_activity_at: day('2024-01-01'), number: 5, last_admin_of: [{ id: 'c-1', name: 'Collectivité' }] }]);
  });

  test('idempotence : un compte anonymisé n’est plus traité', async () => {
    users.push(makeUser({ last_login_at: day('2024-01-01'), inactive_warning_sent_at: day('2025-12-10') }));
    await runInactiveAccountsJob({ now: day('2026-02-15') });
    manyUpdates = [];
    const summary = await runInactiveAccountsJob({ now: day('2026-02-16') });
    assert.equal(summary.anonymized.length, 0);
    assert.equal(summary.warned.length, 0);
    assert.equal(manyUpdates.length, 0);
    assert.equal(users[0].name, 'Compte supprimé 1');
  });

  test('un autre administrateur actif : pas de signalement « dernier administrateur »', async () => {
    const membership = [{ id: 'c-1', name: 'Collectivité', role: 'admin', status: 'approved' }];
    users.push(makeUser({ last_login_at: day('2024-01-01'), inactive_warning_sent_at: day('2025-12-10'), collectivities: membership }));
    users.push(makeUser({ last_login_at: day('2026-02-01'), collectivities: membership }));
    const summary = await runInactiveAccountsJob({ now: day('2026-02-15') });
    assert.deepEqual(summary.anonymized[0].last_admin_of, []);
  });

  test('super admin et connexion récente ignorés', async () => {
    users.push(makeUser({ role: 'admin', last_login_at: day('2018-01-01') }));
    users.push(makeUser({ last_login_at: day('2026-01-01'), inactive_warning_sent_at: day('2025-12-10') }));
    const summary = await runInactiveAccountsJob({ now: day('2026-12-15') });
    assert.equal(summary.warned.length + summary.anonymized.length, 0);
    assert.equal(users[0].name, 'Camille Martin');
  });
});
