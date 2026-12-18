// Échappement des valeurs saisies librement (noms) insérées dans le HTML des mails
const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

// Gabarit commun des mails d'accès à une collectivité et d'avertissement d'inactivité (même présentation que « Demande d'accès »)
const accessEmailHTML = ({ title, greetingName, paragraphs, ctaUrl, ctaLabel }) => `
  <div style="font-family: 'Source Sans Pro', Arial, sans-serif; line-height: 1.6; color: #123314; max-width: 600px; margin: 0 auto; background: #ffffff;">
    <div style="background-color: #2DAC6A; padding: 40px 30px; text-align: center; border-radius: 12px 12px 0 0;">
      <h1 style="color: white; margin: 0; font-size: 28px; font-weight: 600;">${title}</h1>
    </div>

    <div style="padding: 40px 30px; background: #F9FFFC; border-radius: 0 0 12px 12px;">
      <p style="font-size: 16px; margin-bottom: 20px;">Bonjour${greetingName ? ` ${escapeHtml(greetingName)}` : ''},</p>

      ${paragraphs.map((paragraph) => `<p style="font-size: 16px; margin-bottom: 20px;">${paragraph}</p>`).join('\n      ')}

      <div style="text-align: center; margin: 40px 0;">
        <a href="${escapeHtml(ctaUrl)}" style="background: #2DAC6A; color: white; padding: 16px 40px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px; display: inline-block; box-shadow: 0 4px 12px rgba(45, 172, 106, 0.3);">
          ${ctaLabel}
        </a>
      </div>

      <p style="font-size: 16px; margin-bottom: 0;">
        Cordialement,<br>
        <strong style="color: #2DAC6A;">L'équipe Evalud</strong>
      </p>
    </div>

    <div style="text-align: center; padding: 20px; background: #F5F5F5; border-radius: 0 0 8px 8px;">
      <p style="font-size: 12px; color: #768776; margin: 0;">
        © ${new Date().getFullYear()} Evalud - Programme InTerLUD+
      </p>
    </div>
  </div>
`;

module.exports = { escapeHtml, accessEmailHTML };
