const mongoose = require('mongoose');

const MODELNAME = 'charter_action';

// Action de la charte d'une collectivité, importée d'Asana : la collectivité la crée dans Evalud depuis « Mes Actions »
// en choisissant le type d'action (created_action_id renseigné à la création). Une catégorie de charte sans fiche du
// catalogue donne une action dite non quantifiable (global_action_id et excel_worksheetname à null).
const Schema = new mongoose.Schema(
  {
    collectivity_id: { type: String, trim: true, required: true },
    collectivity_name: { type: String, trim: true },

    name: { type: String, trim: true, required: true },
    charter_category: { type: String, trim: true },

    // Fiche du catalogue (action de type global) correspondant à la catégorie, null si non quantifiable
    global_action_id: { type: String, trim: true, default: null },
    excel_worksheetname: { type: String, trim: true, default: null },
    is_quantifiable: { type: Boolean, default: false },

    // Action accompagnée LUD+ : null tant que la collectivité ne l'a pas précisé
    is_lud_plus: { type: Boolean, default: null },
    status: { type: String, enum: ['upcoming', 'in_progress', 'completed'], trim: true },

    asana_task_id: { type: String, trim: true, required: true, unique: true },
    territory_asana: { type: String, trim: true },

    // Action créée à partir de cette ligne de charte (null tant qu'elle n'est pas créée)
    created_action_id: { type: String, trim: true, default: null },
  },
  { timestamps: true },
);

Schema.index({ collectivity_id: 1 });

const OBJ = mongoose.model(MODELNAME, Schema);
module.exports = OBJ;
