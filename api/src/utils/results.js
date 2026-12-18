// Les résultats calculés (graphiques, émissions, gains, scores) sont masqués aux acteurs économiques (décision du 16/10).
// Un utilisateur est traité comme acteur économique s'il l'est globalement (role === 'economic_actor')
// ou s'il a le rôle 'economic_actor' dans la collectivité ciblée par la requête.
// Sans collectivité ciblée (ex. /excel/export, qui ne reçoit qu'un fileId), on masque dès qu'il est acteur économique
// dans au moins une collectivité : on ne peut pas savoir à quelle collectivité appartient le fichier demandé.
// L'admin voit toujours les résultats, même s'il a le rôle 'economic_actor' dans une collectivité.
function areResultsHidden(user, collectivityId) {
  if (user?.role === 'admin') return false;
  if (user.role === 'economic_actor') return true;
  return (user.collectivities || []).some((c) => c.role === 'economic_actor' && (!collectivityId || c.id === String(collectivityId)));
}

// Exception (décision du 24/11) : un acteur économique voit les résultats de ses propres actions.
// `action` est la fiche relue en base, jamais celle du corps de la requête.
// Réservé au compte acteur économique (rôle global) rattaché à une organisation :
// - Action d'un acteur économique : son organisation doit être celle de l'utilisateur.
// - Fiche du catalogue (tableau de bord regroupant ses remplissages) : les routes lisent le fichier d'agrégation
//   de son organisation et filtrent sur ses actions.
// La synthèse et la comparaison restent masquées ; l'accueil suit l'exception du 17/12 (areHomeResultsHidden).
function areActionResultsHidden(user, action, collectivityId) {
  if (!areResultsHidden(user, collectivityId)) return false;
  if (user.role !== 'economic_actor' || !user.economic_actor_id) return true;
  if (action.type === 'global') return false;
  return !(action.owner === 'economic_actor' && action.economic_actor_id === user.economic_actor_id);
}

// Exception (décision du 17/12) : sur l'accueil, un compte acteur économique rattaché à une organisation voit les résultats
// de ses propres actions dans la collectivité ciblée (la route lit le fichier d'agrégation de son organisation et filtre
// sur ses actions). Les autres comptes acteurs économiques (rôle par collectivité, sans organisation) restent masqués.
function areHomeResultsHidden(user, collectivityId) {
  if (!areResultsHidden(user, collectivityId)) return false;
  return !(user.role === 'economic_actor' && user.economic_actor_id);
}

module.exports = { areResultsHidden, areActionResultsHidden, areHomeResultsHidden };
