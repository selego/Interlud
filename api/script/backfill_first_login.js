// Reprise de la date de première connexion (first_login_at) des comptes existants.
// Compte déjà connecté (last_login_at renseigné) sans first_login_at : date d'acceptation de l'invitation, sinon date de création.
// Compte jamais connecté : rien n'est écrit.
//   node script/backfill_first_login.js           → essai à blanc, n'écrit rien
//   node script/backfill_first_login.js --write   → écriture
const { backfillFirstLoginAt } = require("../src/utils/firstLogin");

const run = async () => {
  require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });
  const mongoose = require("mongoose");
  const config = require("../src/config");
  const User = require("../src/models/user");
  const write = process.argv.includes("--write");

  await mongoose.connect(config.MONGODB_ENDPOINT);
  const users = await User.find({ first_login_at: null, last_login_at: { $ne: null } });
  let changed = 0;
  for (const user of users) {
    const date = backfillFirstLoginAt(user);
    if (!date) continue;
    changed++;
    console.log(`• ${user._id} : first_login_at → ${new Date(date).toISOString()}`);
    if (write) await User.updateOne({ _id: user._id, first_login_at: null }, { $set: { first_login_at: date } });
  }
  console.log(`\n${write ? "Écrit" : "Essai à blanc"} : ${changed}/${users.length} compte(s) à reprendre.`);
};

if (require.main === module) {
  run()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}
