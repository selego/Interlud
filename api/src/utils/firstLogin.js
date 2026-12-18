// Date de première connexion à reprendre pour un compte existant : seulement s'il s'est déjà connecté
// (last_login_at renseigné) et n'a pas encore de first_login_at. Acceptation de l'invitation, sinon création du compte.
const backfillFirstLoginAt = (user) => {
  if (user.first_login_at || !user.last_login_at) return null;
  return user.invitation_accepted_at || user.createdAt || null;
};

// Date de première connexion, posée une seule fois puis jamais écrasée. Un compte connecté avant l'existence
// du champ reçoit la même date que celle du script de reprise, plutôt que la date du jour.
const firstLoginAt = (user, now = new Date()) => user.first_login_at || backfillFirstLoginAt(user) || now;

// Dates à poser à chaque connexion réussie (mot de passe, SSO, invitation acceptée, reprise de session)
const loginDates = (user, now = new Date()) => ({ first_login_at: firstLoginAt(user, now), last_login_at: now });

module.exports = { backfillFirstLoginAt, firstLoginAt, loginDates };
