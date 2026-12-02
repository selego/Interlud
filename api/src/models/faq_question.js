const mongoose = require('mongoose');

const MODELNAME = 'faq_question';

// Question de la FAQ publique, administrée depuis /admin/faq.
const Schema = new mongoose.Schema(
  {
    question: { type: String, required: true, trim: true },
    // Texte simple : les retours à la ligne sont conservés à l'affichage
    answer: { type: String, required: true, trim: true },
    // Identifiant de catégorie (liste FAQ_CATEGORIES de app/src/scenes/faq/data.js)
    category: { type: String, required: true, trim: true },
    // Question reprise dans le widget d'aide affiché en bas de chaque page
    featured: { type: Boolean, default: false },
    order: { type: Number, default: 0 },
    // Identifiant de la question d'origine (faqDefaults.js) : garde-fou contre deux imports simultanés. Absent pour les questions créées à la main.
    source_key: { type: String, unique: true, sparse: true },
  },
  { timestamps: true },
);

const OBJ = mongoose.model(MODELNAME, Schema);
module.exports = OBJ;
