require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });
const mongoose = require("mongoose");
const config = require("../src/config");
const { runInactiveAccountsJob } = require("../src/services/inactiveAccounts");

// Traitement manuel des comptes inactifs depuis 24 mois (voir src/services/inactiveAccounts.js).
// Sans --write : à blanc, affiche les comptes à avertir et à anonymiser, n'écrit rien et n'envoie aucun mail.
//   node script/inactive_accounts.js            → à blanc
//   node script/inactive_accounts.js --write    → envoi des avertissements et anonymisation
const write = process.argv.includes("--write");

(async () => {
  try {
    await mongoose.connect(config.MONGODB_ENDPOINT);
    const summary = await runInactiveAccountsJob({ dryRun: !write });
    summary.warned.forEach((u) => console.log(`✉️  avertir : ${u.email} (${u._id}), dernière activité ${u.last_activity_at?.toISOString?.()}, suppression le ${u.deletion_date.toISOString().slice(0, 10)}`));
    summary.anonymized.forEach((u) => console.log(`🗑️  anonymiser : ${u.email || `Compte supprimé ${u.number}`} (${u._id})${u.last_admin_of.length ? ` — dernier admin de ${u.last_admin_of.map((c) => c.name).join(", ")}` : ""}`));
    summary.errors.forEach((e) => console.log(`❌ ${e.step} ${e._id} : ${e.message}`));
    console.log(`\n${write ? "✅ Écrit" : "🧪 À blanc"} : ${summary.warned.length} avertissement(s), ${summary.anonymized.length} anonymisation(s), ${summary.errors.length} erreur(s).`);
    process.exit(0);
  } catch (e) {
    console.error("❌", e.message);
    process.exit(1);
  }
})();
