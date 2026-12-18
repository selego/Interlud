const config = require('../config');

// Gabarit commun des mails envoyés par l'API : document HTML complet en tableaux (compatible Outlook)
// et version texte construite à partir des mêmes champs.

// Expéditeur de tous les mails
const EMAIL_SENDER = { name: 'Evalud', email: 'interlud@selego.co' };

// Couleurs de la charte Evalud, identiques aux mails précédents
const GREEN = '#2DAC6A';
const SIGNATURE_GREEN = '#2DAC6A';
const FOOTER_GREY = '#768776';
// Bandeau des invitations (avec logo) : dégradé vert vers bleu-vert, comme avant ; couleur unie si le client ne gère pas le dégradé
const INVITATION_GRADIENT = 'linear-gradient(135deg, #2DAC6A 0%, #56BDB8 100%)';

// Logo InTerLUD+ (URL publique, fichier de 467 × 105 px affiché sur 40 px de haut)
const INTERLUD_LOGO_URL = 'https://www.interlud.green/images/interlud-plus@2x.png';

const FONT = "'Source Sans Pro', Arial, sans-serif";

// Échappement des valeurs saisies librement (noms, champs de formulaire) insérées dans le HTML des mails
const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

// Paragraphes HTML (déjà échappés par l'appelant) ramenés en texte brut pour la version texte
const htmlToText = (html) =>
  String(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(lt|gt|quot|#39|amp);/g, (entity, name) => ({ lt: '<', gt: '>', quot: '"', '#39': "'", amp: '&' })[name]);

// Chaque propriété n'apparaît qu'une fois dans le style (Outlook gère mal les déclarations en double)
const paragraphHTML = (html, { marginBottom = 20, fontSize = 16, color = '#123314' } = {}) =>
  `<p style="margin: 0 0 ${marginBottom}px; font-size: ${fontSize}px; line-height: 1.6; color: ${color};">${html}</p>`;

const buttonHTML = (ctaUrl, ctaLabel) => `
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center">
                <tr><td height="40" style="height: 40px; font-size: 0; line-height: 0;">&nbsp;</td></tr>
                <tr>
                  <td align="center" bgcolor="${GREEN}" style="background-color: ${GREEN}; border-radius: 8px; mso-padding-alt: 16px 40px;">
                    <a href="${escapeHtml(ctaUrl)}" target="_blank" style="display: block; padding: 16px 40px; color: #ffffff; text-decoration: none; font-family: ${FONT}; font-size: 16px; font-weight: 600; line-height: 1.2; border-radius: 8px;">${escapeHtml(ctaLabel)}</a>
                  </td>
                </tr>
                <tr><td height="16" style="height: 16px; font-size: 0; line-height: 0;">&nbsp;</td></tr>
              </table>
              <p style="margin: 0 0 40px; font-size: 14px; line-height: 1.5; color: ${FOOTER_GREY}; text-align: center;">
                Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br>
                <a href="${escapeHtml(ctaUrl)}" target="_blank" style="color: ${GREEN}; text-decoration: underline; word-break: break-all; overflow-wrap: break-word;">${escapeHtml(ctaUrl)}</a>
              </p>`;

const detailHTML = ({ label, value, box }) => {
  const labelHTML = `<p style="margin: 0 0 4px; font-size: 14px; color: ${FOOTER_GREY};">${escapeHtml(label)}</p>`;
  if (box) {
    return `${labelHTML}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 16px;">
                <tr>
                  <td bgcolor="#ffffff" style="background-color: #ffffff; border: 1px solid #E0E0E0; border-radius: 6px; padding: 16px; font-size: 15px; line-height: 1.6; color: #123314;">${escapeHtml(value).replace(/\r?\n/g, '<br>')}</td>
                </tr>
              </table>`;
  }
  return `${labelHTML}
              <p style="margin: 0 0 16px; font-size: 16px; color: #0A3641;"><strong>${escapeHtml(value)}</strong></p>`;
};

/**
 * Mail au gabarit commun.
 * Valeurs échappées par le gabarit : title, preheader, greetingName, ctaUrl, ctaLabel, details, footerReason.
 * paragraphs, afterParagraphs et notes sont du HTML : l'appelant échappe les valeurs saisies qu'il y insère (escapeHtml).
 * @returns {{ html: string, text: string }}
 */
const renderEmail = ({
  title,
  preheader = '',
  greetingName,
  withGreeting = true,
  paragraphs = [],
  details = [],
  ctaUrl,
  ctaLabel,
  afterParagraphs = [],
  notes = [],
  withSignature = true,
  withLogo = false,
  footerReason,
}) => {
  const privacyUrl = `${config.APP_URL}/politique-de-confidentialite`;
  const copyright = `© ${new Date().getFullYear()} Evalud - Programme InTerLUD+`;
  const greeting = `Bonjour${greetingName ? ` ${greetingName}` : ''},`;

  const html = `<!DOCTYPE html>
<html lang="fr" xmlns="http://www.w3.org/1999/xhtml" xmlns:o="urn:schemas-microsoft-com:office:office">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="X-UA-Compatible" content="IE=edge">
    <meta name="color-scheme" content="light">
    <meta name="supported-color-schemes" content="light">
    <title>${escapeHtml(title)}</title>
    <!--[if mso]><style>table, td, p, a, h1 { font-family: Arial, sans-serif !important; }</style><![endif]-->
  </head>
  <body style="margin: 0; padding: 0; background-color: #ffffff; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%;">
    <div style="display: none; max-height: 0; max-width: 0; overflow: hidden; opacity: 0; mso-hide: all; font-size: 1px; line-height: 1px; color: #ffffff;">${escapeHtml(preheader)}${'&#8203;&nbsp;'.repeat(preheader ? 40 : 0)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #ffffff;">
      <tr>
        <td align="center">
          <!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width: 100%; max-width: 600px; margin: 0 auto; font-family: ${FONT}; line-height: 1.6; color: #123314;">${
            withLogo
              ? `
            <tr>
              <td align="center" bgcolor="#ffffff" style="background-color: #ffffff; padding: 24px 30px; border-bottom: 1px solid #EEEEEE; border-radius: 12px 12px 0 0;">
                <img src="${INTERLUD_LOGO_URL}" alt="InTerLUD+" width="178" height="40" style="display: inline-block; width: 178px; height: 40px; border: 0; vertical-align: middle;">
              </td>
            </tr>`
              : ''
          }
            <tr>
              <td align="center" bgcolor="${GREEN}" style="background-color: ${GREEN};${withLogo ? ` background-image: ${INVITATION_GRADIENT};` : ''} padding: 40px 30px;${withLogo ? '' : ' border-radius: 12px 12px 0 0;'}">
                <h1 style="margin: 0; color: #ffffff; font-family: ${FONT}; font-size: 28px; font-weight: 600; line-height: 1.3;">${escapeHtml(title)}</h1>
              </td>
            </tr>
            <tr>
              <td bgcolor="#F9FFFC" style="background-color: #F9FFFC; padding: 40px 30px;">
              ${[
                withGreeting && paragraphHTML(escapeHtml(greeting)),
                ...paragraphs.map((paragraph) => paragraphHTML(paragraph)),
                ...details.map(detailHTML),
                ctaUrl && buttonHTML(ctaUrl, ctaLabel),
                ...afterParagraphs.map((paragraph) => paragraphHTML(paragraph)),
                ...notes.map((note) => paragraphHTML(note, { fontSize: 14, color: FOOTER_GREY, marginBottom: 8 })),
                withSignature && paragraphHTML(`Cordialement,<br>\n                <strong style="color: ${SIGNATURE_GREEN};">L'équipe Evalud</strong>`, { marginBottom: 0 }),
              ]
                .filter(Boolean)
                .join('\n              ')}
              </td>
            </tr>
            <tr>
              <td align="center" bgcolor="#F5F5F5" style="background-color: #F5F5F5; padding: 20px; border-radius: 0 0 12px 12px;">
                <p style="margin: 0 0 8px; font-size: 12px; line-height: 1.5; color: ${FOOTER_GREY};">${escapeHtml(footerReason)}</p>
                <p style="margin: 0 0 8px; font-size: 12px; line-height: 1.5; color: ${FOOTER_GREY};"><a href="${escapeHtml(privacyUrl)}" target="_blank" style="color: ${FOOTER_GREY}; text-decoration: underline;">Politique de confidentialité</a></p>
                <p style="margin: 0; font-size: 12px; line-height: 1.5; color: ${FOOTER_GREY};">${escapeHtml(copyright)}</p>
              </td>
            </tr>
          </table>
          <!--[if mso]></td></tr></table><![endif]-->
        </td>
      </tr>
    </table>
  </body>
</html>
`;

  const text = [
    title,
    withGreeting && greeting,
    ...paragraphs.map(htmlToText),
    ...details.map(({ label, value }) => `${label} :\n${value}`),
    ctaUrl && `${ctaLabel} :\n${ctaUrl}`,
    ...afterParagraphs.map(htmlToText),
    ...notes.map(htmlToText),
    withSignature && "Cordialement,\nL'équipe Evalud",
    `--\n${footerReason}\nPolitique de confidentialité : ${privacyUrl}\n${copyright}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  return { html, text };
};

module.exports = { renderEmail, escapeHtml, EMAIL_SENDER, GREEN, SIGNATURE_GREEN, FOOTER_GREY };
