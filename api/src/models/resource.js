const mongoose = require('mongoose');

const MODELNAME = 'resource';

// Lien affiché sur la page « Ressources » : le fichier est hébergé ailleurs (SharePoint ou autre), seul le lien est enregistré.
const isHttpUrl = (value) => {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch (error) {
    return false;
  }
};

const Schema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true, validate: { validator: isHttpUrl } },
    description: { type: String, trim: true },
    // Type de ressource facultatif (ex. : Replay, Support de formation, Guide)
    category: { type: String, trim: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);

const OBJ = mongoose.model(MODELNAME, Schema);
OBJ.isHttpUrl = isHttpUrl;
module.exports = OBJ;
