// Logique pure de synchronisation des collectivités avec l'onglet « Données EPCI » du fichier maître.
// Aucune dépendance à MongoDB ni à Microsoft Graph : utilisée par script/import_collectivities_from_master.js et testée seule.
const { DEMO_COLLECTIVITY_NAME } = require('./constants');

const normalizeName = (name) => String(name || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

// SIREN exploitable (codgeo) : nombre strictement positif, sinon null
const toSiren = (value) => {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const siren = Number(value);
  if (!Number.isFinite(siren) || siren <= 0) return null;
  return siren;
};

// Lit les valeurs brutes de l'onglet (usedRange.values) : en-tête repéré par « libgeo », colonnes par leur libellé.
// firstRowNumber = numéro de ligne Excel de la première ligne de values (1 si l'onglet commence en A1).
function parseMasterRows(values, firstRowNumber = 1) {
  const headerRowIndex = values.findIndex((row) => row.some((cell) => /libgeo/i.test(String(cell))));
  if (headerRowIndex === -1) return { error: "Ligne d'en-tête introuvable (recherche de « libgeo »)" };

  const headers = values[headerRowIndex].map((h) => String(h));
  const colIndex = {
    name: headers.findIndex((h) => /libgeo/i.test(h)),
    siren: headers.findIndex((h) => /codgeo/i.test(h)),
    department: headers.findIndex((h) => /num.*dpt/i.test(h)),
    year: headers.findIndex((h) => /^an$/i.test(h.trim())),
    area: headers.findIndex((h) => /superf/i.test(h)),
  };
  const missing = Object.keys(colIndex).filter((field) => colIndex[field] === -1);
  if (missing.length) return { error: `Colonnes introuvables : ${missing.join(', ')}` };

  const rows = values
    .map((row, index) => ({ row, line: firstRowNumber + index }))
    .slice(headerRowIndex + 1)
    .filter(({ row }) => row[colIndex.name] && String(row[colIndex.name]).trim())
    .map(({ row, line }) => ({
      line,
      name: String(row[colIndex.name]).trim(),
      siren: toSiren(row[colIndex.siren]),
      department: String(row[colIndex.department]).trim(),
      year: Number(row[colIndex.year]),
      area: Number(row[colIndex.area]),
    }));

  return { headerLine: firstRowNumber + headerRowIndex, colIndex, rows };
}

// Plusieurs lignes du master peuvent partager un SIREN (regroupements, ex. « Métropole Savoie (Grand Lac) »).
// La ligne principale d'un SIREN est la première sans parenthèses dans son nom, sinon la première.
function principalLineBySiren(masterRows) {
  const principal = new Map();
  masterRows.forEach((row) => {
    if (!row.siren) return;
    const current = principal.get(row.siren);
    if (!current) return principal.set(row.siren, row);
    if (/\(/.test(current.name) && !/\(/.test(row.name)) principal.set(row.siren, row);
  });
  return new Map([...principal].map(([siren, row]) => [siren, row.line]));
}

// Compare les lignes du master aux collectivités en base (rapprochement par SIREN, puis par nom).
// Retourne :
// - missing : lignes du master absentes de la base, à créer
// - groupings : lignes absentes de la base qui partagent le SIREN d'une autre ligne du master (regroupements) : jamais créées
// - renamed : lignes rapprochées par SIREN dont le nom diffère de celui en base : rien n'est créé
// - obsolete : collectivités en base rapprochées d'aucune ligne du master (hors collectivité de démonstration)
function compareCollectivities(masterRows, dbCollectivities) {
  const dbBySiren = new Map();
  const dbByName = new Map();
  dbCollectivities.forEach((c) => {
    const siren = toSiren(c.siren);
    if (siren && !dbBySiren.has(siren)) dbBySiren.set(siren, c);
    if (!dbByName.has(normalizeName(c.name))) dbByName.set(normalizeName(c.name), c);
  });
  const principalLines = principalLineBySiren(masterRows);

  const matchedIds = new Set();
  const missing = [];
  const groupings = [];
  const renamed = [];

  masterRows.forEach((row) => {
    const bySiren = row.siren ? dbBySiren.get(row.siren) : null;
    const byName = dbByName.get(normalizeName(row.name));
    if (byName) matchedIds.add(String(byName._id));
    if (bySiren) matchedIds.add(String(bySiren._id));
    if (byName) return;
    if (row.siren && principalLines.get(row.siren) !== row.line) return groupings.push(row);
    if (bySiren) return renamed.push({ row, collectivity: bySiren });
    missing.push(row);
  });

  const obsolete = dbCollectivities.filter((c) => c.name !== DEMO_COLLECTIVITY_NAME && !matchedIds.has(String(c._id)));

  return { missing, groupings, renamed, obsolete };
}

// Sépare les collectivités obsolètes supprimables (aucun utilisateur, action, action de charte, valeur ni acteur économique) des autres.
// usage : { [collectivityId]: { users, actions, charterActions, indicatorValues, economicActors } }
function splitRemovable(obsolete, usage) {
  const isEmpty = (c) => {
    const counts = usage[String(c._id)];
    return Boolean(counts) && !counts.users && !counts.actions && !counts.charterActions && !counts.indicatorValues && !counts.economicActors;
  };
  return { removable: obsolete.filter(isEmpty), refused: obsolete.filter((c) => !isEmpty(c)) };
}

module.exports = { normalizeName, toSiren, parseMasterRows, compareCollectivities, splitRemovable };
