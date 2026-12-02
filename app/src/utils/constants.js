// Date de la dernière mise à jour des CGU / RGPD : à modifier à chaque nouvelle version pour redemander l'acceptation
export const RGPD_LAST_UPDATE = "2026-09-16"

// Code renvoyé par l'API pour un compte désactivé (identique à ERROR_CODES.ACCOUNT_INACTIVE côté API)
export const ACCOUNT_INACTIVE_CODE = "Votre compte est désactivé, veuillez contacter le support"

export const SITUATION_TYPES = {
  INIT: "init",
  REF: "ref",
  PREV: "prev",
  EXPOST: "expost"
};


// Libellés affichés des priorités d'action (valeurs stockées : high / medium / low)
export const PRIORITY_LABELS = {
  high: "Haute",
  medium: "Moyenne",
  low: "Basse"
};

// Libellés affichés des types de valeur d'indicateur
export const VALUE_TYPE_LABELS = {
  number: "Nombre",
  text: "Texte",
  radio: "Choix unique",
  checkbox: "Choix multiples"
};
