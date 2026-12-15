const express = require('express');
const router = express.Router();

const brevo = require('../services/brevo');
const { capture } = require('../services/sentry');
const ERROR_CODES = require('../utils/errorCodes');
const { CONTACT_RECIPIENTS } = require('../config');
const { renderEmail, EMAIL_SENDER } = require('../services/emailTemplate');

// Format minimal d'une adresse (une seule arobase, un domaine avec un point, ni espace ni caractère d'en-tête) :
// une adresse invalide passée en replyTo ferait échouer l'envoi Brevo
const EMAIL_FORMAT = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[^\s@<>()[\],;:"]+$/;

router.post('/', async (req, res) => {
  try {
    const { name, email, subject, message } = req.body;

    if (!name || !email || !subject || !message) {
      return res.status(400).send({ ok: false, code: 'MISSING_FIELDS' });
    }

    if (typeof email !== 'string' || !EMAIL_FORMAT.test(email)) {
      return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_EMAIL });
    }

    if (!CONTACT_RECIPIENTS.length) {
      capture(new Error('CONTACT_RECIPIENTS non configurée : aucun destinataire pour le formulaire de contact'));
      return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
    }

    const { html, text } = renderEmail({
      title: 'Nouveau message depuis Evalud',
      preheader: `${name} : ${subject}`,
      withGreeting: false,
      withSignature: false,
      details: [
        { label: 'De', value: `${name} <${email}>` },
        { label: 'Sujet', value: subject },
        { label: 'Message', value: message, box: true },
      ],
      footerReason: 'Vous recevez ce message car votre adresse est destinataire du formulaire de contact de la plateforme Evalud.',
    });

    await brevo.sendEmail(html, {
      subject: `[Evalud Contact] ${subject}`,
      sender: EMAIL_SENDER,
      to: CONTACT_RECIPIENTS.map((recipient) => ({ email: recipient })),
      replyTo: { email, name },
      textContent: text,
      tags: ['contact'],
    });

    return res.status(200).send({ ok: true });
  } catch (e) {
    capture(e);
    return res.status(500).send({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

module.exports = router;
