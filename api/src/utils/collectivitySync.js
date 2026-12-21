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

// Cellule texte ou nombre : vide → undefined (champ non renseigné), jamais « undefined » ni NaN
const toText = (value) => (value === null || value === undefined || String(value).trim() === '' ? undefined : String(value).trim());
const toNumber = (value) => {
  if (value === null || value === undefined || String(value).trim() === '') return undefined;
  const number = Number(String(value).replace(',', '.'));
  return Number.isFinite(number) ? number : undefined;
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
      department: toText(row[colIndex.department]),
      year: toNumber(row[colIndex.year]),
      area: toNumber(row[colIndex.area]),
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
// - duplicates : lignes absentes de la base dont le nom reprend celui d'une ligne déjà à créer : jamais créées
// - homonyms : noms partagés par plusieurs SIREN, sans correspondance certaine en base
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

  // Le nom est unique en base. Identifier les ambiguïtés avant de proposer une création,
  // indépendamment de l’ordre des lignes du master.
  const sirensByName = new Map();
  for (const entry of [...dbCollectivities, ...masterRows]) {
    const siren = toSiren(entry.siren);
    if (!siren) continue;
    const name = normalizeName(entry.name);
    if (!sirensByName.has(name)) sirensByName.set(name, new Set());
    sirensByName.get(name).add(siren);
  }

  const homonyms = [];
  const matchedIds = new Set();
  const missing = [];
  const groupings = [];
  const renamed = [];
  const duplicates = [];
  const missingNames = new Set();

  masterRows.forEach((row) => {
    const bySiren = row.siren ? dbBySiren.get(row.siren) : null;
    const name = normalizeName(row.name);
    if (bySiren) matchedIds.add(String(bySiren._id));
    if (row.siren && principalLines.get(row.siren) !== row.line) return groupings.push(row);
    if (bySiren) {
      if (normalizeName(bySiren.name) !== name) renamed.push({ row, collectivity: bySiren });
      return;
    }
    if (sirensByName.get(name)?.size > 1) return homonyms.push(row);
    const byName = dbByName.get(name);
    if (byName) {
      matchedIds.add(String(byName._id));
      return;
    }
    if (missingNames.has(name)) return duplicates.push(row);
    missingNames.add(name);
    missing.push(row);
  });

  const obsolete = dbCollectivities.filter((c) => c.name !== DEMO_COLLECTIVITY_NAME && !matchedIds.has(String(c._id)));

  return { missing, groupings, renamed, duplicates, homonyms, obsolete };
}

// Sépare les collectivités obsolètes supprimables des autres : supprimable seulement si aucun compteur n'est positif
// (utilisateurs, actions, actions de charte, valeurs, acteurs économiques, droits, historique, fichiers SharePoint).
function splitRemovable(obsolete, usage) {
  const isEmpty = (c) => {
    const counts = usage[String(c._id)];
    return Boolean(counts) && Object.values(counts).every((count) => !count);
  };
  return { removable: obsolete.filter(isEmpty), refused: obsolete.filter((c) => !isEmpty(c)) };
}

module.exports = { normalizeName, toSiren, parseMasterRows, compareCollectivities, splitRemovable };
