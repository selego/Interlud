/* eslint-env node */
// Synchronise les collectivités avec l'onglet « Données EPCI » du fichier maître courant
// (masterExcelFileId dans src/services/microsoftGraph.js), à relancer à chaque nouvelle version du master.
//
// Usage :
//   node script/import_collectivities_from_master.js                            essai à blanc : rapport seul, aucune écriture
//   node script/import_collectivities_from_master.js --write                    crée les collectivités du master absentes de la base
//   node script/import_collectivities_from_master.js --write --remove-obsolete  supprime aussi les collectivités obsolètes totalement vides
//
// Rapprochement par SIREN (codgeo) puis par nom. Les regroupements qui partagent le SIREN d'une autre ligne
// du master ne sont jamais créés. Une collectivité obsolète reliée à un utilisateur, une action, une action de charte
// une valeur d'indicateur, un acteur économique, un droit, une entrée d'historique ou un fichier SharePoint n'est jamais supprimée.
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const mongoose = require('mongoose');
const config = require('../src/config');
const { graphFetch, getSiteId, masterExcelFileId } = require('../src/services/microsoftGraph');
const Collectivity = require('../src/models/collectivity');
const User = require('../src/models/user');
const EconomicActor = require('../src/models/economic_actor');
const Action = require('../src/models/action');
const CharterAction = require('../src/models/charter_action');
const IndicatorValue = require('../src/models/indicator_value');
const UserActionRight = require('../src/models/user_action_right');
const Log = require('../src/models/log');
const { parseMasterRows, compareCollectivities, splitRemovable } = require('../src/utils/collectivitySync');

const worksheetName = 'Données EPCI';

const describeCounts = (counts) => `${counts.users} utilisateur(s), ${counts.actions} action(s), ${counts.charterActions} action(s) de charte, ${counts.indicatorValues} valeur(s), ${counts.economicActors} acteur(s) économique(s), ${counts.actionRights} droit(s), ${counts.logs} entrée(s) d'historique, ${counts.sharepointFiles} fichier(s) SharePoint`;

async function countUsage(collectivity) {
  const id = String(collectivity._id);
  return {
    users: await User.countDocuments({ 'collectivities.id': id }),
    actions: await Action.countDocuments({ $or: [{ collectivity_id: id }, { action_collectivity_id: id }] }),
    charterActions: await CharterAction.countDocuments({ collectivity_id: id }),
    indicatorValues: await IndicatorValue.countDocuments({ collectivity_id: id }),
    economicActors: await EconomicActor.countDocuments({ 'collectivities.id': id }),
    actionRights: await UserActionRight.countDocuments({ collectivity_id: id }),
    logs: await Log.countDocuments({ collectivity_id: id }),
    sharepointFiles: [collectivity.sharepoint_folder_id, collectivity.aggregation_excel_file_id].filter(Boolean).length,
  };
}

async function syncCollectivities({ write, removeObsolete }) {
  const siteId = await getSiteId();
  const data = await graphFetch(`/sites/${siteId}/drive/items/${masterExcelFileId}/workbook/worksheets/${encodeURIComponent(worksheetName)}/usedRange`);
  // rowIndex : index (base 0) de la première ligne de la plage utilisée
  const parsed = parseMasterRows(data.values, (data.rowIndex || 0) + 1);
  if (parsed.error) throw new Error(parsed.error);
  console.log(`Master ${masterExcelFileId}, onglet « ${worksheetName} » : en-tête ligne ${parsed.headerLine}, ${parsed.rows.length} ligne(s)`);

  await mongoose.connect(config.MONGODB_ENDPOINT, { autoIndex: false, autoCreate: false });
  const dbCollectivities = await Collectivity.find({});
  console.log(`${dbCollectivities.length} collectivité(s) en base`);

  const { missing, groupings, renamed, duplicates, homonyms, obsolete } = compareCollectivities(parsed.rows, dbCollectivities);

  console.log(`\n(a) Collectivités du master absentes de la base : ${missing.length}`);
  missing.forEach((row) => console.log(`  ligne ${row.line} : ${row.name} (SIREN ${row.siren || '-'}, dpt ${row.department})`));

  console.log(`\nRegroupements (SIREN partagé avec une autre ligne du master, jamais créés) : ${groupings.length}`);
  groupings.forEach((row) => console.log(`  ligne ${row.line} : ${row.name} (SIREN ${row.siren})`));

  console.log(`\nMême SIREN, nom différent (rien n'est modifié) : ${renamed.length}`);
  renamed.forEach(({ row, collectivity }) => console.log(`  ligne ${row.line} : « ${row.name} » ↔ base : « ${collectivity.name} » (SIREN ${row.siren})`));

  console.log(`\nNom en double dans le master (créé une seule fois) : ${duplicates.length}`);
  duplicates.forEach((row) => console.log(`  ligne ${row.line} : ${row.name}`));

  console.log(`\nHomonymes à vérifier avant toute écriture : ${homonyms.length}`);
  homonyms.forEach((row) => console.log(`  ligne ${row.line} : ${row.name} (SIREN ${row.siren || '-'}, département ${row.department || '-'})`));

  console.log(`\n(b) Collectivités en base absentes du master : ${obsolete.length}`);
  const usage = {};
  for (const collectivity of obsolete) {
    usage[String(collectivity._id)] = await countUsage(collectivity);
    console.log(`  ${collectivity.name} (SIREN ${collectivity.siren || '-'}, id ${collectivity._id}) : ${describeCounts(usage[String(collectivity._id)])}`);
  }

  if (homonyms.length) {
    const message = 'Écriture bloquée : distinguer les homonymes en base par leur SIREN et un nom unique.';
    if (write) throw new Error(message);
    console.log(message);
    return;
  }

  if (!write) {
    console.log('\nEssai à blanc : aucune écriture. Relancer avec --write (et --remove-obsolete) pour appliquer.');
    return;
  }

  console.log('\nCréation des collectivités absentes');
  for (const row of missing) {
    await Collectivity.create({ name: row.name, siren: row.siren, department: row.department, year: row.year, area: row.area });
    console.log(`  créée : ${row.name}`);
  }

  if (!removeObsolete) return;

  const { removable, refused } = splitRemovable(obsolete, usage);
  console.log('\nSuppression des collectivités obsolètes vides');
  for (const collectivity of removable) {
    await Collectivity.deleteOne({ _id: collectivity._id });
    console.log(`  supprimée : ${collectivity.name}`);
  }
  if (refused.length) console.log(`\nSuppression refusée (collectivité non vide) : ${refused.length}`);
  refused.forEach((collectivity) => console.log(`  ${collectivity.name} : ${describeCounts(usage[String(collectivity._id)])}`));
}

if (require.main === module) {
  syncCollectivities({ write: process.argv.includes('--write'), removeObsolete: process.argv.includes('--remove-obsolete') })
    .then(async () => {
      await mongoose.disconnect();
      console.log('Terminé');
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Erreur :', err);
      await mongoose.disconnect();
      process.exit(1);
    });
}

module.exports = { syncCollectivities };
