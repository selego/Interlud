# EVALUD — API

Backend Node.js / Express / MongoDB de la plateforme EVALUD (programme InTerLUD+). Référence technique complète : [DOCUMENTATION.md](../DOCUMENTATION.md).

## Démarrage

```bash
cd api
npm install
cp .env.example .env   # puis renseigner les variables
npm run dev            # nodemon, port 8080
npm start              # production
```

Prérequis : Node.js 18+, une instance MongoDB.

Health check : `GET /` → `{ name: "api", environment, last_deployed_at }`.

## Variables d'environnement

| Variable | Rôle |
|----------|------|
| `ENVIRONMENT`, `PORT`, `APP_URL` | Environnement (`development` / `production`), port (8080), URL du front |
| `MONGODB_ENDPOINT` | URI MongoDB |
| `SECRET` | Clé de signature JWT |
| `BREVO_KEY` | Emails transactionnels (invitations, reset, contact) |
| `CONTACT_RECIPIENTS` | Destinataires du formulaire de contact, séparés par des virgules |
| `ADMIN_ALERT_RECIPIENTS` | Destinataires des alertes de demande d'accès et d'inscription, séparés par des virgules (sinon : tous les super admins) |
| `INACTIVE_ACCOUNTS_JOB` | `enabled` pour lancer chaque jour le traitement des comptes inactifs (désactivé par défaut, à activer sur une seule instance) |
| `SENTRY_DSN` | Monitoring (production) |
| `TENANT_ID`, `CLIENT_ID`, `CLIENT_SECRET` | Azure AD : synchro Excel / SharePoint via Microsoft Graph |
| `JOPTIMIZ_URL`, `JOPTIMIZ_CLIENT_ID`, `JOPTIMIZ_CLIENT_SECRET`, `JOPTIMIZ_REDIRECT_URI` | SSO Joptimiz (OAuth 2.0) |

Sans les variables Azure, l'API fonctionne mais aucune écriture Excel n'a lieu. Sans les variables Joptimiz, seul le login email / mot de passe est disponible.

## Structure (`src/`)

| Dossier | Contenu |
|---------|---------|
| `index.js` | Point d'entrée, middlewares, montage des routes |
| `config.js` | Variables d'environnement centralisées |
| `controllers/` | Un routeur Express par ressource (`user`, `action`, `indicator`, `indicator_value`, `collectivity`, `economic_actor`, `excel`, `dashboard`, `log`, `notification`, `user_action_right`, `indicator_category`, `contact`) |
| `models/` | Schémas Mongoose |
| `services/` | `mongo`, `passport`, `sentry`, `brevo`, `joptimiz`, `microsoftGraph` (Graph API, sessions workbook), `excelSync` (écritures Excel différées), `excelDefaults` (relecture des défauts recalculés) |
| `utils/` | `completion`, `indicators` (conditions d'affichage), `errorCodes`, `constants` |

## Conventions

- Réponses toujours au format `{ ok, data, code }` ; codes d'erreur en français dans `utils/errorCodes.js`.
- Routes protégées par `passport.authenticate('user' | 'admin', { session: false })`.
- Pas de `.lean()` ni `.select()` sur les requêtes Mongoose, pas de `else` : voir [CLAUDE.md](CLAUDE.md).

## Comptes inactifs (RGPD)

Un compte sans connexion depuis 24 mois (à défaut de connexion : date d'acceptation de l'invitation, puis date de création) est anonymisé. Les super admins ne sont jamais concernés.

- 21 jours avant l'échéance, un mail d'avertissement part une seule fois (`inactive_warning_sent_at`). Une connexion entre-temps annule tout ; un nouvel avertissement repartira à la prochaine échéance.
- La suppression a lieu au plus tôt 21 jours après l'avertissement : au premier lancement, les comptes déjà hors délai sont d'abord avertis.
- Anonymisation, pas suppression : nom « Compte supprimé N », email `compte-supprime-<id>@anonyme.invalid`, mot de passe et jetons effacés, statut `inactive`. Rôle, collectivités et acteur économique sont conservés pour les statistiques ; actions et valeurs restent en place. Le nom et l'email sont aussi remplacés dans les logs, les actions (`last_modif_by_*`), les réponses d'acteur économique, les droits par action et les notifications du compte.
- Invitations jamais acceptées : même règle, à partir de la date de création.
- Dernier administrateur d'une collectivité : le compte est anonymisé quand même et la collectivité est signalée dans le résumé (`last_admin_of`).

Le traitement (`src/services/inactiveAccounts.js`) tourne une fois par jour dans l'API si `INACTIVE_ACCOUNTS_JOB=enabled`. Lancement manuel : `node script/inactive_accounts.js` (à blanc), puis `--write` pour appliquer.

## Excel / SharePoint

Toute la donnée de calcul vit dans des classeurs Excel sur le SharePoint [Documents partagés](https://selegobv.sharepoint.com/Documents%20partages/Forms/AllItems.aspx) : masters, template d'agrégation, puis un dossier par collectivité. L'ID du master courant est la constante `masterExcelFileId` en tête de `src/services/microsoftGraph.js`. Le détail des workflows (création d'action, synchro différée, agrégation, import / export) est décrit dans la partie [Intégration Excel / SharePoint](../docs/documentation-technique/03-excel-sharepoint.md) de la documentation technique.

## Synchronisation des collectivités avec le master

À lancer à chaque nouvelle version du fichier maître (après mise à jour de `masterExcelFileId`) : `node script/import_collectivities_from_master.js` compare l'onglet « Données EPCI » à la base et affiche un rapport sans rien écrire (collectivités à créer avec leur ligne, collectivités en base absentes du master avec leurs utilisateurs, actions, actions de charte et valeurs).
Le SIREN est prioritaire. Si plusieurs SIREN partagent le même nom et que le rapprochement reste ambigu, le script signale les lignes concernées et bloque toute écriture. Vérifier les SIREN, donner un nom distinct à chaque collectivité en base puis relancer le contrôle à blanc.
Après relecture du rapport, `--write` crée les collectivités absentes ; `--write --remove-obsolete` supprime en plus les collectivités obsolètes totalement vides et liste celles qui sont refusées.
Le script utilise `MONGODB_ENDPOINT` et les variables Azure de `.env` : vérifier la base visée avant de passer `--write`.
