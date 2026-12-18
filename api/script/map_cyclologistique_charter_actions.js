/* eslint-env node */
// Rattache à la fiche Report modal (C2) les actions de charte de cyclologistique déjà en base et encore sans fiche.
//
// Usage (simulation par défaut, aucune écriture) :
//   node script/map_cyclologistique_charter_actions.js --uri <mongodb://...>
// Écriture (relançable sans effet) : ajouter --write.
// Une base qui n'est pas locale est refusée en écriture, sauf --allow-remote.
//
// L'URI Mongo est toujours passée en argument : le script ne lit pas api/.env.
const mongoose = require('mongoose');
const Action = require('../src/models/action');
const CharterAction = require('../src/models/charter_action');
const { REPORT_MODAL_WORKSHEET, DISPLAY_ORDER_STAGES, DISPLAY_COLLATION, isCyclo, computeCoverage } = require('../src/utils/charterCoverage');
const { parseArgs, isLocalMongoUri, mongoHosts } = require('./import_charter_actions');

// Affiche les lignes à corriger par collectivité, avec leur ligne référente une fois la correction faite ; écrit seulement si write.
const mapCycloLines = async ({ write }) => {
  const globals = await Action.find({ type: 'global', excel_worksheetname: REPORT_MODAL_WORKSHEET });
  if (globals.length !== 1) throw new Error(`Fiche du catalogue ${REPORT_MODAL_WORKSHEET} ${globals.length ? `en ${globals.length} exemplaires` : 'introuvable'}`);

  const lines = await CharterAction.aggregate([...DISPLAY_ORDER_STAGES]).collation(DISPLAY_COLLATION);
  const toMap = lines.filter((l) => !l.excel_worksheetname && isCyclo(l));
  const coverage = computeCoverage(lines.filter((l) => l.excel_worksheetname === REPORT_MODAL_WORKSHEET || toMap.includes(l)));

  for (const collectivityId of new Set(toMap.map((l) => l.collectivity_id))) {
    const own = toMap.filter((l) => l.collectivity_id === collectivityId);
    console.log(`\n${own[0].collectivity_name || collectivityId} : ${own.length} ligne(s)`);
    for (const line of own) {
      const referent = coverage.get(String(line._id));
      if (line.created_action_id) console.log(`  - ${line.name} → action déjà créée`);
      if (!line.created_action_id && !referent) console.log(`  - ${line.name} → garde le bouton « Créer l'action »`);
      if (referent) console.log(`  - ${line.name} → comprise dans « ${referent.name} »${referent.created_action_id ? ' (action créée)' : ''}`);
    }
  }
  console.log(`\nLignes à rattacher à la fiche ${REPORT_MODAL_WORKSHEET} : ${toMap.length}`);

  if (!write) {
    console.log('Simulation terminée : rien n’a été écrit. Relancer avec --write pour corriger.');
    return { found: toMap.length, modified: 0 };
  }
  if (!toMap.length) return { found: 0, modified: 0 };
  // Filtre répété à l'écriture : une ligne qui a reçu une fiche entre-temps n'est pas touchée
  const result = await CharterAction.updateMany(
    { _id: { $in: toMap.map((l) => l._id) }, excel_worksheetname: { $in: [null, ''] } },
    { $set: { excel_worksheetname: REPORT_MODAL_WORKSHEET, global_action_id: String(globals[0]._id), is_quantifiable: true } },
  );
  console.log(`Lignes corrigées : ${result.modifiedCount}`);
  return { found: toMap.length, modified: result.modifiedCount };
};

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.uri) {
    console.error('Usage : node script/map_cyclologistique_charter_actions.js --uri <mongodb://...> [--write] [--allow-remote]');
    process.exit(1);
  }
  if (args.write && !isLocalMongoUri(args.uri) && !args.allowRemote) {
    console.error(`Refus : la base ${mongoHosts(args.uri)} n'est pas locale. Ajouter --allow-remote pour écrire dessus.`);
    process.exit(1);
  }

  console.log(`Mode : ${args.write ? 'ÉCRITURE' : 'simulation (aucune écriture)'}`);
  console.log(`Base visée : ${mongoHosts(args.uri)}`);

  // Aucune création automatique de collection ni d'index. En écriture sur la base locale, connexion directe :
  // pas de découverte d'autres serveurs d'un replica set.
  await mongoose.connect(args.uri, { autoCreate: false, autoIndex: false, ...(args.write && !args.allowRemote ? { directConnection: true } : {}) });
  console.log(`Connecté à ${mongoose.connection.host}:${mongoose.connection.port}/${mongoose.connection.name}`);
  await mapCycloLines(args);
  await mongoose.disconnect();
}

if (require.main === module) {
  main().catch(async (error) => {
    console.error(error);
    await mongoose.disconnect();
    process.exit(1);
  });
}

module.exports = { mapCycloLines };
