// Outils de recherche partagés par les contrôleurs (audit sécurité SEC-04 / SEC-07 / SEC-14).
const { isObjectId } = require('./collectivityAccess');

// Échappe les caractères spéciaux d'une saisie utilisateur avant de l'utiliser dans un $regex.
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Une recherche absente (undefined, null, '') est ignorée ; toute autre valeur doit être une chaîne.
// Refuse notamment les objets du type { $ne: … } injectés dans le corps JSON.
const isInvalidSearch = (value) => value !== undefined && value !== null && value !== '' && typeof value !== 'string';

// Filtre $regex insensible à la casse, avec la saisie échappée.
const searchRegex = (value) => ({ $regex: escapeRegex(value), $options: 'i' });

// Tri : renvoie le champ s'il appartient à la liste fermée, sinon le tri par défaut.
const pickSortField = (value, allowed, defaultField) => (typeof value === 'string' && allowed.includes(value) ? value : defaultField);

// Identifiants utilisés comme filtres : absents (undefined, null, '') ou chaîne d'ObjectId.
// Refuse les objets ({ $ne: null }…), tableaux et nombres qui élargiraient le filtre Mongo.
const isInvalidId = (value) => value !== undefined && value !== null && value !== '' && !isObjectId(value);

// Listes d'identifiants : absentes, ou tableau de chaînes d'ObjectId.
const isInvalidIdList = (value) => value !== undefined && value !== null && !(Array.isArray(value) && value.every(isObjectId));

// Vrai si l'un des identifiants (ou listes d'identifiants) du corps est invalide : la route répond alors 400 INVALID_BODY.
const hasInvalidIds = (body, fields, listFields = []) => fields.some((field) => isInvalidId(body?.[field])) || listFields.some((field) => isInvalidIdList(body?.[field]));

module.exports = { escapeRegex, isInvalidSearch, searchRegex, pickSortField, isInvalidId, isInvalidIdList, hasInvalidIds };
