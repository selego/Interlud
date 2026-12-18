// Caractères de contrôle (\x00-\x1f, \x7f), que le navigateur retire avant de résoudre un lien
const hasControlChar = (value) => Array.from(value).some((char) => char.charCodeAt(0) <= 0x1f || char.charCodeAt(0) === 0x7f);

// Lien d'une notification : seulement un chemin de l'application. Les anciens liens absolus vers l'application
// sont ramenés à leur chemin ; toute autre adresse (site externe, « //hôte », javascript:…) est ignorée.
// Les caractères de contrôle et les antislashs sont refusés, puis le lien résolu doit rester sur l'origine de l'application.
export const internalPath = (redirect, origin = window.location.origin) => {
  if (typeof redirect !== "string" || redirect.includes("\\") || hasControlChar(redirect)) return null;
  try {
    const url = new URL(redirect, origin);
    if (url.origin !== origin || !url.pathname.startsWith("/") || url.pathname.startsWith("//")) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
};
