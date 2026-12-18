const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const MODELNAME = 'user';

const Schema = new mongoose.Schema(
  {
    name: { type: String, trim: true },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    password: { type: String },
    role: { type: String, enum: ['user', 'admin', 'economic_actor'], default: 'user' },
    password_reset_token: { type: String, default: '' },
    password_reset_expires: { type: Date },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    collectivities: [
      {
        id: String,
        name: String,
        role: { type: String, enum: ['user', 'admin', 'economic_actor'], default: 'user' },
        status: { type: String, enum: ['pending', 'approved', 'rejected'] },
      },
    ],
    economic_actor_id: { type: String, default: '', trim: true },
    economic_actor_name: { type: String, trim: true },

    invitation_token: { type: String, default: '' },
    invitation_token_expires: { type: Date },
    invitation_sent_at: { type: Date },
    invitation_accepted_at: { type: Date },
    first_login_at: { type: Date },
    last_login_at: { type: Date },
    notifications_email: { type: Boolean, default: true },
    notifications_push: { type: Boolean, default: true },
    rgpd_accepted_at: { type: Date },

    // Comptes inactifs (RGPD) : date du mail d'avertissement, puis anonymisation (voir services/inactiveAccounts.js)
    inactive_warning_sent_at: { type: Date },
    inactive_warning_email_sent: { type: Boolean },
    anonymized_at: { type: Date },
    anonymized_number: { type: Number },
  },
  { timestamps: true },
);

// Champs jamais renvoyés par l'API (hash du mot de passe et jetons)
const SENSITIVE_FIELDS = ['password', 'password_reset_token', 'password_reset_expires', 'invitation_token', 'invitation_token_expires'];

Schema.set('toJSON', {
  transform: (_, ret) => {
    SENSITIVE_FIELDS.forEach((field) => delete ret[field]);
    return ret;
  },
});

Schema.pre('save', function (next) {
  if (this.isModified('password') || this.isNew) {
    bcrypt.hash(this.password, 10, (e, hash) => {
      this.password = hash;
      return next();
    });
  } else {
    return next();
  }
});

Schema.methods.comparePassword = function (p) {
  return bcrypt.compare(p, this.password || '');
};
const OBJ = mongoose.model(MODELNAME, Schema);
module.exports = OBJ;
