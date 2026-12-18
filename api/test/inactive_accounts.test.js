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
let failingModel;

const matches = (doc, filter) =>
  Object.entries(filter).every(([key, value]) => {
    if (key === '_id' && value?.$ne) return doc._id !== value.$ne;
    if (key === '_id' && value?.$nin) return !value.$nin.includes(doc._id);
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
  if (!doc) return { matchedCount: 0, modifiedCount: 0 };
  Object.assign(doc, update.$set);
  Object.keys(update.$unset || {}).forEach((key) => delete doc[key]);
  return { matchedCount: 1, modifiedCount: 1 };
};
[
  ['log', Log],
  ['action', Action],
  ['economic_actor_answer', EconomicActorAnswer],
  ['user_action_right', UserActionRight],
  ['notification', Notification],
].forEach(([name, Model]) => {
  Model.updateMany = async (filter, update) => {
    if (failingModel === name) throw new Error(`${name} indisponible`);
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
  failingModel = null;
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
    const warned = { ...user, inactive_warning_sent_at: day('2026-02-08'), inactive_warning_email_sent: true };
    assert.equal(getAccountStep(warned, day('2026-02-28')), null);
    assert.equal(getAccountStep(warned, day('2026-03-01')).step, 'anonymize');
  });

  test('jamais averti et déjà hors délai : avertissement d’abord, suppression 21 jours plus tard', () => {
    const step = getAccountStep(user, day('2026-12-15'));
    assert.equal(step.step, 'warn');
    assert.equal(step.deletion_date.toISOString(), day('2027-01-05').toISOString());
    assert.equal(getAccountStep({ ...user, inactive_warning_sent_at: day('2026-12-15'), inactive_warning_email_sent: true }, day('2027-01-04')), null);
  });

  test('à défaut de connexion : acceptation de l’invitation, puis création du compte', () => {
    assert.equal(getAccountStep({ role: 'user', invitation_accepted_at: day('2025-02-01'), createdAt: day('2020-01-01') }, day('2026-12-15')), null);
    assert.equal(getAccountStep({ role: 'user', createdAt: day('2024-12-01') }, day('2026-12-15')).step, 'warn');
  });

  test('une invitation renvoyée compte comme activité, une connexion plus récente reste la référence', () => {
    assert.equal(getAccountStep({ role: 'user', last_login_at: day('2024-01-01'), invitation_sent_at: day('2026-06-01'), createdAt: day('2020-01-01') }, day('2026-12-15')), null);
    const step = getAccountStep({ role: 'user', invitation_sent_at: day('2023-01-01'), last_login_at: day('2024-03-01'), createdAt: day('2020-01-01') }, day('2026-02-08'));
    assert.equal(step.step, 'warn');
    assert.equal(step.deletion_date.toISOString(), day('2026-03-01').toISOString());
  });

  test('super admin jamais concerné', () => {
    assert.equal(getAccountStep({ role: 'admin', last_login_at: day('2018-01-01') }, day('2026-12-15')), null);
  });

  test('une connexion après l’avertissement l’annule', () => {
    const relogged = { role: 'user', last_login_at: day('2026-02-20'), inactive_warning_sent_at: day('2026-02-09'), inactive_warning_email_sent: true };
    assert.equal(getAccountStep(relogged, day('2026-03-01')), null);
    assert.equal(getAccountStep(relogged, day('2028-01-31')).step, 'warn');
  });
});

describe('runInactiveAccountsJob', () => {
  test('à blanc : liste les comptes sans rien écrire ni envoyer', async () => {
    users.push(makeUser({ last_login_at: day('2024-03-01') }));
    users.push(makeUser({ last_login_at: day('2024-01-01'), inactive_warning_sent_at: day('2025-12-10'), inactive_warning_email_sent: true }));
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
    assert.deepEqual(summary.errors, [{ _id: 'id-1', step: 'warn', message: 'Brevo indisponible' }]);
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
        inactive_warning_email_sent: true,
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
    assert.deepEqual(manyUpdates.map((u) => u.model), ['log', 'log', 'log', 'log', 'log', 'action', 'economic_actor_answer', 'user_action_right', 'notification']);
    // Valeurs journalisées des champs last_modif_by_* qui portaient l'ancien email ou l'ancien nom
    assert.deepEqual(
      manyUpdates.filter((u) => u.model === 'log' && u.filter.field).map((u) => [u.filter, u.update.$set]),
      [
        [{ field: 'last_modif_by_email', 'previous_value.string': 'camille@example.com' }, { 'previous_value.string': 'compte-supprime-id-2@anonyme.invalid' }],
        [{ field: 'last_modif_by_email', 'new_value.string': 'camille@example.com' }, { 'new_value.string': 'compte-supprime-id-2@anonyme.invalid' }],
        [{ field: 'last_modif_by_name', 'previous_value.string': 'Camille Martin' }, { 'previous_value.string': 'Compte supprimé 5' }],
        [{ field: 'last_modif_by_name', 'new_value.string': 'Camille Martin' }, { 'new_value.string': 'Compte supprimé 5' }],
      ],
    );

    assert.deepEqual(summary.anonymized, [{ _id: 'id-2', last_activity_at: day('2024-01-01'), number: 5, last_admin_of: [{ id: 'c-1', name: 'Collectivité' }] }]);
  });

  test('idempotence : un compte anonymisé n’est plus traité', async () => {
    users.push(makeUser({ last_login_at: day('2024-01-01'), inactive_warning_sent_at: day('2025-12-10'), inactive_warning_email_sent: true }));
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
    users.push(makeUser({ last_login_at: day('2024-01-01'), inactive_warning_sent_at: day('2025-12-10'), inactive_warning_email_sent: true, collectivities: membership }));
    users.push(makeUser({ last_login_at: day('2026-02-01'), collectivities: membership }));
    const summary = await runInactiveAccountsJob({ now: day('2026-02-15') });
    assert.deepEqual(summary.anonymized[0].last_admin_of, []);
  });

  // Lecture des comptes, puis modification du compte en base pendant le passage (connexion, promotion…)
  const changeDuringRun = (change) => {
    const find = User.find;
    User.find = async (filter) => {
      const result = await find(filter);
      users.forEach(change);
      User.find = find;
      return result;
    };
  };

  test('connexion pendant le passage : ni avertissement ni anonymisation', async () => {
    users.push(makeUser({ last_login_at: day('2024-03-01') }));
    users.push(makeUser({ last_login_at: day('2024-01-01'), inactive_warning_sent_at: day('2025-12-10'), inactive_warning_email_sent: true }));
    changeDuringRun((u) => {
      u.last_login_at = day('2026-02-15');
    });
    const summary = await runInactiveAccountsJob({ now: day('2026-02-15') });
    assert.equal(summary.warned.length + summary.anonymized.length, 0);
    assert.equal(mails.length, 0);
    assert.equal(users[0].inactive_warning_sent_at, undefined);
    assert.equal(users[1].name, 'Camille Martin');
    assert.equal(users[1].status, 'active');
    assert.equal(manyUpdates.length, 0);
  });

  test('devenu super admin pendant le passage : ni avertissement ni anonymisation', async () => {
    users.push(makeUser({ last_login_at: day('2024-03-01') }));
    users.push(makeUser({ last_login_at: day('2024-01-01'), inactive_warning_sent_at: day('2025-12-10'), inactive_warning_email_sent: true }));
    changeDuringRun((u) => {
      u.role = 'admin';
    });
    const summary = await runInactiveAccountsJob({ now: day('2026-02-15') });
    assert.equal(summary.warned.length + summary.anonymized.length, 0);
    assert.equal(mails.length, 0);
    assert.equal(users[1].name, 'Camille Martin');
    assert.equal(manyUpdates.length, 0);
  });

  test('compte désactivé averti sans mail puis réactivé : prévenu par mail avant toute anonymisation', async () => {
    users.push(makeUser({ status: 'inactive', last_login_at: day('2024-03-01') }));
    await runInactiveAccountsJob({ now: day('2026-02-08') });
    assert.equal(mails.length, 0);
    assert.equal(users[0].inactive_warning_email_sent, false);

    users[0].status = 'active';
    const summary = await runInactiveAccountsJob({ now: day('2026-03-02') });
    assert.equal(summary.anonymized.length, 0);
    assert.deepEqual(summary.warned.map((u) => u._id), ['id-1']);
    assert.equal(mails.length, 1);
    assert.equal(users[0].name, 'Camille Martin');
    assert.equal(users[0].inactive_warning_email_sent, true);
    assert.match(mails[0].html, /23\/03\/2026/);
  });

  test('compte désactivé jamais réactivé : anonymisé sans mail à l’échéance', async () => {
    users.push(makeUser({ status: 'inactive', last_login_at: day('2024-03-01') }));
    await runInactiveAccountsJob({ now: day('2026-02-08') });
    const summary = await runInactiveAccountsJob({ now: day('2026-03-01') });
    assert.equal(summary.anonymized.length, 1);
    assert.equal(mails.length, 0);
  });

  test('erreur au milieu de l’anonymisation : compte verrouillé, reprise au passage suivant avec le même numéro', async () => {
    users.push(makeUser({ name: 'Ancien', anonymized_at: day('2025-01-01'), anonymized_number: 4, status: 'inactive' }));
    users.push(makeUser({ last_login_at: day('2024-01-01'), inactive_warning_sent_at: day('2025-12-10'), inactive_warning_email_sent: true }));
    failingModel = 'action';
    const first = await runInactiveAccountsJob({ now: day('2026-02-15') });
    assert.deepEqual(first.errors, [{ _id: 'id-2', step: 'anonymize', message: 'action indisponible' }]);
    assert.equal(users[1].anonymized_at, undefined);
    assert.equal(users[1].status, 'inactive');
    assert.equal(users[1].email, 'camille@example.com');

    // Un autre compte anonymisé entre-temps ne décale pas le numéro réservé
    users.push(makeUser({ name: 'Autre', anonymized_at: day('2026-02-15'), anonymized_number: 6, status: 'inactive' }));
    failingModel = null;
    manyUpdates = [];
    const second = await runInactiveAccountsJob({ now: day('2026-02-16') });
    assert.deepEqual(second.anonymized.map((u) => u.number), [5]);
    assert.equal(users[1].name, 'Compte supprimé 5');
    assert.equal(users[1].email, 'compte-supprime-id-2@anonyme.invalid');
    assert.ok(users[1].anonymized_at);
    assert.ok(manyUpdates.some((u) => u.model === 'log' && u.filter.field === 'last_modif_by_email' && u.filter['previous_value.string'] === 'camille@example.com'));
  });

  test('à blanc : deux administrateurs de la même collectivité anonymisés, le second est signalé comme le dernier', async () => {
    const membership = [{ id: 'c-1', name: 'Collectivité', role: 'admin', status: 'approved' }];
    users.push(makeUser({ last_login_at: day('2024-01-01'), inactive_warning_sent_at: day('2025-12-10'), inactive_warning_email_sent: true, collectivities: membership }));
    users.push(makeUser({ last_login_at: day('2024-01-01'), inactive_warning_sent_at: day('2025-12-10'), inactive_warning_email_sent: true, collectivities: membership }));
    const dry = await runInactiveAccountsJob({ now: day('2026-02-15'), dryRun: true });
    assert.deepEqual(dry.anonymized.map((u) => u.last_admin_of), [[], [{ id: 'c-1', name: 'Collectivité' }]]);
    const real = await runInactiveAccountsJob({ now: day('2026-02-15') });
    assert.deepEqual(real.anonymized.map((u) => u.last_admin_of), dry.anonymized.map((u) => u.last_admin_of));
  });

  test('super admin et connexion récente ignorés', async () => {
    users.push(makeUser({ role: 'admin', last_login_at: day('2018-01-01') }));
    users.push(makeUser({ last_login_at: day('2026-01-01'), inactive_warning_sent_at: day('2025-12-10'), inactive_warning_email_sent: true }));
    const summary = await runInactiveAccountsJob({ now: day('2026-12-15') });
    assert.equal(summary.warned.length + summary.anonymized.length, 0);
    assert.equal(users[0].name, 'Camille Martin');
  });
});
