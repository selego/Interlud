/* eslint-env node */
// Import des actions de charte des collectivités depuis l'export Asana.
//
// Usage (simulation par défaut, aucune écriture) :
//   node script/import_charter_actions.js --actions <export_asana.xlsx> --correspondance <correspondance.xlsx> --uri <mongodb://...> [--out <dossier>]
// Écriture (upsert par asana_task_id, relançable sans doublon) : ajouter --write.
// Une base qui n'est pas locale est refusée en écriture, sauf --allow-remote.
//
// L'URI Mongo est toujours passée en argument : le script ne lit pas api/.env.
const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const mongoose = require('mongoose');
const Action = require('../src/models/action');
const Collectivity = require('../src/models/collectivity');
const CharterAction = require('../src/models/charter_action');
const { REPORT_MODAL_WORKSHEET, CYCLO_CATEGORIES, normalizeText } = require('../src/utils/charterCoverage');

// Territoires Asana à traiter à part : nom Asana → nom de la collectivité Evalud, ou null = ne pas importer.
// Prioritaire sur le fichier de correspondance (Genevois et Grand Douaisis sont résolus par le fichier).
const TERRITORY_OVERRIDES = {
  // Le fichier de correspondance valide Chartres Métropole par erreur
  CU_Arras: "Communauté urbaine d'Arras",
  // Communes hors EPCI, ajoutées dans Evalud le 02/12/2026
  'Ville de Paris': 'Ville de Paris',
  'Ville de Nice': 'Ville de Nice',
};

// Catégorie de la charte (colonne « Type d'action ») → onglet de la fiche du catalogue (excel_worksheetname).
// Les autres catégories n'ont pas de fiche de calcul : l'action est non quantifiable.
const CATEGORY_WORKSHEETS = {
  "Améliorer l'efficacité des aires de livraison": 'B2',
  'Mettre en œuvre une ZFE-m': 'B3',
  'Améliorer la logistique des chantiers et la desserte temporaire des commerces environnants': 'B4',
  'Avantager les véhicules à faibles émissions (y compris avitaillement)': 'C1',
  "Accompagner le développement d'opportunités multimodales (fluvial, ferroviaire)": 'C2',
  // La cyclologistique est comptée dans la fiche Report modal
  ...Object.fromEntries(CYCLO_CATEGORIES.map((category) => [category, REPORT_MODAL_WORKSHEET])),
  'Créer des espaces logistiques urbains': 'C3',
  'Faciliter les livraisons silencieuses en horaire décalé': 'C4',
  "Développer l'utilisation des TC pour le fret": 'C6',
  "Penser la logistique d'un projet urbain immobilier": 'C7',
  'Penser les flux logistiques liés au e-commerce': 'C9',
};

const STATUSES = { 'a realiser': 'upcoming', 'en cours': 'in_progress', 'valide.e / termine.e': 'completed' };
const LUD_PLUS = { oui: true, non: false };

// Colonnes de l'export Asana (onglet search_results)
const COLUMNS = { taskId: 'A', name: 'E', projects: 'M', category: 'S', status: 'U', ludPlus: 'BC' };

// Sans accents, pour les libellés de statut saisis à la main
const normalizeLabel = (value) => normalizeText(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const NORMALIZED_WORKSHEETS = Object.fromEntries(Object.entries(CATEGORY_WORKSHEETS).map(([category, sheet]) => [normalizeText(category), sheet]));
const NORMALIZED_OVERRIDES = Object.fromEntries(Object.entries(TERRITORY_OVERRIDES).map(([asana, evalud]) => [normalizeText(asana), evalud]));

const worksheetForCategory = (category) => (Object.hasOwn(NORMALIZED_WORKSHEETS, normalizeText(category)) ? NORMALIZED_WORKSHEETS[normalizeText(category)] : null);

// Oui → true, Non → false, « A compléter » ou vide → null (la collectivité complète)
const parseLudPlus = (value) => (Object.hasOwn(LUD_PLUS, normalizeLabel(value)) ? LUD_PLUS[normalizeLabel(value)] : null);

// Statut Asana → statut d'action, undefined si inconnu
const parseStatus = (value) => (Object.hasOwn(STATUSES, normalizeLabel(value)) ? STATUSES[normalizeLabel(value)] : undefined);

// Colonne « Projects » : le territoire est le texte après [Territoire], jusqu'à la virgule suivante ou la fin
const parseTerritory = (projects) => {
  const match = String(projects ?? '').match(/\[Territoire\]\s*([^,]*)/);
  if (!match || !match[1].trim()) return null;
  return match[1].trim();
};

const cellText = (value) => {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'object') return String(value).trim();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value.richText))
    return value.richText
      .map((r) => r.text)
      .join('')
      .trim();
  if (value.text !== undefined) return cellText(value.text);
  if (value.result !== undefined) return cellText(value.result);
  return '';
};

// Seule une base sur la machine locale est acceptée en écriture sans --allow-remote : un seul hôte de bouclage, sans SRV
// ni proxy. L'URI est lue par le pilote MongoDB lui-même, pour juger les mêmes options que celles de la connexion.
const isLocalMongoUri = (uri) => {
  try {
    const { hosts, srvHost, proxyHost } = new mongoose.mongo.MongoClient(String(uri || '')).options;
    return !srvHost && !proxyHost && hosts.length === 1 && ['localhost', '127.0.0.1', '[::1]', '::1'].includes(String(hosts[0]).replace(/:\d+$/, '').toLowerCase());
  } catch (error) {
    return false;
  }
};

// Hôtes de l'URI lus par le pilote, sans identifiants (affichés en console et écrits dans rapport.json)
const mongoHosts = (uri) => {
  try {
    const { hosts, srvHost } = new mongoose.mongo.MongoClient(String(uri || '')).options;
    return srvHost || hosts.map(String).join(',');
  } catch (error) {
    return '(URI illisible)';
  }
};

// Upsert par identifiant Asana : ne touche jamais created_action_id d'une ligne déjà importée
const buildUpsert = (doc) => {
  const { created_action_id, ...fields } = doc;
  return {
    updateOne: {
      filter: { asana_task_id: doc.asana_task_id },
      update: { $set: fields, $setOnInsert: { created_action_id: null } },
      upsert: true,
    },
  };
};

// Fichier de correspondance : onglet 1 (A nom Asana, C nom Evalud, F validation, G correction),
// onglet « Territoire nonEPCI-traitement » (A nom Asana, B nom Evalud) pour les corrections « ? ».
const readCorrespondence = async (file) => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  const nonEpci = {};
  const second = workbook.worksheets.find((ws) => normalizeText(ws.name).startsWith('territoire nonepci')) || workbook.worksheets[1];
  second?.eachRow((row, i) => {
    if (i === 1 || !cellText(row.getCell('A').value)) return;
    nonEpci[normalizeText(cellText(row.getCell('A').value))] = cellText(row.getCell('B').value);
  });
  const entries = {};
  workbook.worksheets[0].eachRow((row, i) => {
    if (i === 1 || !cellText(row.getCell('A').value)) return;
    entries[normalizeText(cellText(row.getCell('A').value))] = {
      evalud: cellText(row.getCell('C').value),
      validation: normalizeText(cellText(row.getCell('F').value)),
      correction: cellText(row.getCell('G').value),
      nonEpci: nonEpci[normalizeText(cellText(row.getCell('A').value))] || '',
    };
  });
  return entries;
};

// Nom Evalud d'un territoire Asana, ou la raison pour laquelle il n'est pas rapproché
const resolveTerritory = (territory, correspondence, overrides = NORMALIZED_OVERRIDES) => {
  const key = normalizeText(territory);
  if (Object.hasOwn(overrides, key)) return overrides[key] ? { name: overrides[key], source: 'surcharge du script' } : { reason: 'cas particulier non tranché (surcharge du script)' };
  const entry = correspondence[key];
  if (!entry) return { reason: 'territoire absent du fichier de correspondance' };
  if (entry.correction === '?')
    return entry.nonEpci ? { name: entry.nonEpci, source: 'onglet Territoire nonEPCI-traitement' } : { reason: 'correction « ? » sans nom dans l’onglet Territoire nonEPCI-traitement' };
  if (entry.correction) return { name: entry.correction, source: 'colonne Correction' };
  if (entry.validation === 'o' && entry.evalud) return { name: entry.evalud, source: 'correspondance validée' };
  return { reason: 'correspondance non validée et sans correction' };
};

const readActions = async (file) => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  const sheet = workbook.getWorksheet('search_results') || workbook.worksheets[0];
  const rows = [];
  sheet.eachRow((row, i) => {
    if (i === 1) return;
    rows.push({
      row: i,
      asana_task_id: cellText(row.getCell(COLUMNS.taskId).value),
      name: cellText(row.getCell(COLUMNS.name).value),
      projects: cellText(row.getCell(COLUMNS.projects).value),
      category: cellText(row.getCell(COLUMNS.category).value),
      status: cellText(row.getCell(COLUMNS.status).value),
      ludPlus: cellText(row.getCell(COLUMNS.ludPlus).value),
    });
  });
  return rows;
};

const parseArgs = (argv) => {
  const args = { write: false, allowRemote: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--write') args.write = true;
    if (argv[i] === '--dry-run') args.write = false;
    if (argv[i] === '--allow-remote') args.allowRemote = true;
    if (['--actions', '--correspondance', '--uri', '--out'].includes(argv[i])) args[argv[i].slice(2)] = argv[++i];
  }
  return args;
};

const csvLine = (values) => values.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';');

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.actions || !args.correspondance || !args.uri) {
    console.error(
      'Usage : node script/import_charter_actions.js --actions <export_asana.xlsx> --correspondance <correspondance.xlsx> --uri <mongodb://...> [--out <dossier>] [--write] [--allow-remote]',
    );
    process.exit(1);
  }
  if (args.write && !isLocalMongoUri(args.uri) && !args.allowRemote) {
    console.error(`Refus : la base ${mongoHosts(args.uri)} n'est pas locale. Ajouter --allow-remote pour écrire dessus.`);
    process.exit(1);
  }

  console.log(`Mode : ${args.write ? 'ÉCRITURE' : 'simulation (aucune écriture)'}`);
  console.log(`Base visée : ${mongoHosts(args.uri)}`);

  const correspondence = await readCorrespondence(args.correspondance);
  const rows = await readActions(args.actions);

  // Aucune création automatique de collection ni d'index : la simulation n'écrit rien. En écriture sur la base locale,
  // connexion directe : pas de découverte d'autres serveurs d'un replica set.
  await mongoose.connect(args.uri, { autoCreate: false, autoIndex: false, ...(args.write && !args.allowRemote ? { directConnection: true } : {}) });
  console.log(`Connecté à ${mongoose.connection.host}:${mongoose.connection.port}/${mongoose.connection.name}`);

  const collectivitiesByName = Object.create(null);
  for (const c of await Collectivity.find({})) (collectivitiesByName[normalizeText(c.name)] ||= []).push(c);

  const blocking = [];
  const globalsBySheet = Object.create(null);
  const globals = await Action.find({ type: 'global', excel_worksheetname: { $in: Object.values(CATEGORY_WORKSHEETS) } });
  for (const sheet of new Set(Object.values(CATEGORY_WORKSHEETS))) {
    const found = globals.filter((g) => g.excel_worksheetname === sheet);
    if (found.length === 1) globalsBySheet[sheet] = found[0];
    if (found.length === 0) blocking.push(`Fiche du catalogue ${sheet} introuvable`);
    if (found.length > 1) blocking.push(`Fiche du catalogue ${sheet} en ${found.length} exemplaires`);
  }

  const territories = Object.create(null);
  const rejected = [];
  const docs = [];
  const seenTaskIds = new Set();
  const nonQuantifiableCategories = Object.create(null);
  const fileTotals = { lines: rows.length, quantifiable: 0, non_quantifiable: 0 };

  for (const r of rows) {
    const sheet = worksheetForCategory(r.category);
    if (sheet) fileTotals.quantifiable++;
    if (!sheet) fileTotals.non_quantifiable++;

    const territory = parseTerritory(r.projects);
    const t = (territories[territory || '(sans territoire)'] ||= {
      territory_asana: territory || '(sans territoire)',
      collectivity_name: '',
      collectivity_id: '',
      source: '',
      reason: '',
      lines: 0,
      imported: 0,
      quantifiable: 0,
      non_quantifiable: 0,
      by_worksheet: Object.create(null),
    });
    t.lines++;
    const reject = (reason) => rejected.push({ row: r.row, asana_task_id: r.asana_task_id, territory_asana: territory || '', reason });

    if (!r.asana_task_id) {
      reject('identifiant Asana manquant');
      continue;
    }
    if (!territory) {
      reject('territoire absent de la colonne Projects');
      continue;
    }
    const resolved = resolveTerritory(territory, correspondence);
    if (!resolved.name) {
      t.reason = resolved.reason;
      reject(resolved.reason);
      continue;
    }
    const candidates = collectivitiesByName[normalizeText(resolved.name)] || [];
    if (candidates.length !== 1) {
      t.reason = `${candidates.length ? 'plusieurs collectivités' : 'collectivité introuvable dans Evalud'} : ${resolved.name}`;
      reject(t.reason);
      continue;
    }
    const collectivity = candidates[0];
    Object.assign(t, { collectivity_name: collectivity.name.trim(), collectivity_id: String(collectivity._id), source: resolved.source });
    if (!r.name) {
      reject("nom de l'action manquant");
      continue;
    }
    const status = parseStatus(r.status);
    if (!status) {
      reject(`statut inconnu : « ${r.status} »`);
      continue;
    }
    if (seenTaskIds.has(r.asana_task_id)) {
      reject('doublon (identifiant Asana déjà importé par une ligne précédente)');
      continue;
    }
    seenTaskIds.add(r.asana_task_id);

    t.imported++;
    if (sheet) {
      t.quantifiable++;
      t.by_worksheet[sheet] = (t.by_worksheet[sheet] || 0) + 1;
    }
    if (!sheet) {
      t.non_quantifiable++;
      nonQuantifiableCategories[r.category || '(vide)'] = (nonQuantifiableCategories[r.category || '(vide)'] || 0) + 1;
    }
    docs.push({
      collectivity_id: String(collectivity._id),
      collectivity_name: collectivity.name.trim(),
      name: r.name,
      charter_category: r.category,
      global_action_id: sheet && globalsBySheet[sheet] ? String(globalsBySheet[sheet]._id) : null,
      excel_worksheetname: sheet,
      is_quantifiable: !!sheet,
      is_lud_plus: parseLudPlus(r.ludPlus),
      status,
      asana_task_id: r.asana_task_id,
      territory_asana: territory,
    });
  }

  const territoryList = Object.values(territories).sort((a, b) => a.territory_asana.localeCompare(b.territory_asana, 'fr'));
  const totals = {
    ...fileTotals,
    imported: docs.length,
    imported_quantifiable: docs.filter((d) => d.is_quantifiable).length,
    imported_non_quantifiable: docs.filter((d) => !d.is_quantifiable).length,
    rejected: rejected.length,
    territories: territoryList.length,
    territories_imported: territoryList.filter((t) => t.imported > 0).length,
  };

  console.log('\nTerritoires :');
  for (const t of territoryList) {
    const sheets = Object.entries(t.by_worksheet)
      .sort()
      .map(([s, n]) => `${s}:${n}`)
      .join(' ');
    if (t.imported) console.log(`  ✓ ${t.territory_asana} → ${t.collectivity_name} : ${t.imported} actions (${t.quantifiable} quantifiables [${sheets}], ${t.non_quantifiable} non quantifiables)`);
    if (!t.imported) console.log(`  ✗ ${t.territory_asana} : ${t.lines} lignes écartées (${t.reason || 'voir lignes écartées'})`);
  }
  const reasons = Object.create(null);
  for (const r of rejected) reasons[r.reason] = (reasons[r.reason] || 0) + 1;
  console.log('\nLignes écartées par raison :');
  for (const [reason, n] of Object.entries(reasons)) console.log(`  ${n} : ${reason}`);
  console.log('\nTotaux :', totals);
  if (blocking.length) console.log('\nBloquant :', blocking);

  if (args.out) {
    fs.mkdirSync(args.out, { recursive: true });
    fs.writeFileSync(
      path.join(args.out, 'rapport.json'),
      JSON.stringify(
        { mode: args.write ? 'write' : 'dry-run', base: mongoHosts(args.uri), totals, blocking, territories: territoryList, rejected, non_quantifiable_categories: nonQuantifiableCategories },
        null,
        2,
      ),
    );
    fs.writeFileSync(
      path.join(args.out, 'territoires.csv'),
      '\ufeff' +
        [
          csvLine(['Territoire Asana', 'Collectivité Evalud', 'Source', 'Lignes', 'Importées', 'Quantifiables', 'Non quantifiables', 'Par fiche', 'Raison']),
          ...territoryList.map((t) =>
            csvLine([
              t.territory_asana,
              t.collectivity_name,
              t.source,
              t.lines,
              t.imported,
              t.quantifiable,
              t.non_quantifiable,
              Object.entries(t.by_worksheet)
                .sort()
                .map(([s, n]) => `${s}:${n}`)
                .join(' '),
              t.reason,
            ]),
          ),
        ].join('\n'),
    );
    fs.writeFileSync(
      path.join(args.out, 'lignes_ecartees.csv'),
      '\ufeff' + [csvLine(['Ligne', 'Task ID Asana', 'Territoire Asana', 'Raison']), ...rejected.map((r) => csvLine([r.row, r.asana_task_id, r.territory_asana, r.reason]))].join('\n'),
    );
    console.log(`\nRapport écrit dans ${args.out}`);
  }

  if (!args.write) {
    console.log('\nSimulation terminée : rien n’a été écrit. Relancer avec --write pour importer.');
    await mongoose.disconnect();
    return;
  }
  if (blocking.length) {
    console.error('\nÉcriture refusée : corriger les points bloquants ci-dessus.');
    await mongoose.disconnect();
    process.exit(1);
  }

  console.log(`\nÉcriture de ${docs.length} actions de charte sur ${mongoose.connection.host}:${mongoose.connection.port}/${mongoose.connection.name}…`);
  await CharterAction.createIndexes();
  // Seules les lignes nouvelles ou modifiées sont écrites : une relance à l'identique ne change rien (ni updatedAt).
  const existing = Object.fromEntries((await CharterAction.find({ asana_task_id: { $in: docs.map((d) => d.asana_task_id) } })).map((e) => [e.asana_task_id, e]));
  const toWrite = docs.filter((d) => !existing[d.asana_task_id] || Object.keys(d).some((k) => (existing[d.asana_task_id][k] ?? null) !== (d[k] ?? null)));
  const result = toWrite.length ? await CharterAction.bulkWrite(toWrite.map(buildUpsert), { ordered: false }) : { upsertedCount: 0, modifiedCount: 0 };
  console.log(`Créées : ${result.upsertedCount}, mises à jour : ${result.modifiedCount}, inchangées : ${docs.length - toWrite.length}`);
  console.log(`Total en base : ${await CharterAction.countDocuments({})}`);
  await mongoose.disconnect();
}

if (require.main === module) {
  main().catch(async (error) => {
    console.error(error);
    await mongoose.disconnect();
    process.exit(1);
  });
}

module.exports = { parseArgs, normalizeText, worksheetForCategory, parseLudPlus, parseStatus, parseTerritory, isLocalMongoUri, mongoHosts, buildUpsert, resolveTerritory, CATEGORY_WORKSHEETS };
