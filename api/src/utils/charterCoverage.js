const CharterAction = require('../models/charter_action');

// La cyclologistique est comptée dans la fiche Report modal : une charte ne doit pas donner deux actions Report modal.
const REPORT_MODAL_WORKSHEET = 'C2';
const CYCLO_CATEGORIES = ['Accompagner le développement de la cyclologistique', 'Réserver du foncier pour la logistique, Accompagner le développement de la cyclologistique'];

// Ordre d'affichage : par catégorie de charte, puis actions terminées, en cours, à réaliser, puis par nom
const DISPLAY_ORDER_STAGES = [{ $addFields: { status_rank: { $indexOfArray: [['completed', 'in_progress', 'upcoming'], '$status'] } } }, { $sort: { charter_category: 1, status_rank: 1, name: 1, _id: 1 } }];
const DISPLAY_COLLATION = { locale: 'fr' };

// Comparaison tolérante : apostrophes typographiques, espaces multiples ou finales, casse
const normalizeText = (value) =>
  String(value ?? '')
    .normalize('NFC')
    .replace(/[‘’ʼ`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const isCyclo = (line) => CYCLO_CATEGORIES.some((category) => normalizeText(category) === normalizeText(line.charter_category));

// Lignes couvertes → ligne référente, par _id. lines : toutes les lignes Report modal des collectivités concernées, dans l'ordre d'affichage.
// Référente d'une collectivité : une ligne hors cyclologistique s'il y en a, sinon une ligne de cyclologistique ; déjà créée d'abord, puis la première.
const computeCoverage = (lines) => {
  const coverage = new Map();
  for (const line of lines) {
    if (!isCyclo(line) || line.created_action_id) continue;
    const sameCharter = lines.filter((l) => l.collectivity_id === line.collectivity_id);
    const others = sameCharter.filter((l) => !isCyclo(l));
    const candidates = others.length ? others : sameCharter;
    const referent = candidates.find((l) => l.created_action_id) || candidates[0];
    if (String(referent._id) === String(line._id)) continue;
    coverage.set(String(line._id), { _id: referent._id, name: referent.name, created_action_id: referent.created_action_id || null });
  }
  return coverage;
};

// Couverture des lignes données, calculée sur toute la charte de leurs collectivités (et non sur la seule page demandée)
const findCoverage = async (lines) => {
  const concerned = lines.filter((l) => l.excel_worksheetname === REPORT_MODAL_WORKSHEET && !l.created_action_id && isCyclo(l));
  if (!concerned.length) return new Map();
  return computeCoverage(
    await CharterAction.aggregate([{ $match: { collectivity_id: { $in: [...new Set(concerned.map((l) => l.collectivity_id))] }, excel_worksheetname: REPORT_MODAL_WORKSHEET } }, ...DISPLAY_ORDER_STAGES]).collation(
      DISPLAY_COLLATION,
    ),
  );
};

module.exports = { REPORT_MODAL_WORKSHEET, CYCLO_CATEGORIES, DISPLAY_ORDER_STAGES, DISPLAY_COLLATION, normalizeText, isCyclo, computeCoverage, findCoverage };
