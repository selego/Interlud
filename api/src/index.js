require('dotenv').config();
const cors = require('cors');
const express = require('express');
const morgan = require('morgan');
const bodyParser = require('body-parser');
const cookieParser = require('cookie-parser');
const passport = require('passport');
const { initSentry, setupErrorHandler } = require('./services/sentry');
const { securityHeaders } = require('./services/security');
const { mountRateLimits } = require('./services/rateLimit');
const { errorHandler } = require('./services/errorHandler');
const { PORT, ENVIRONMENT, APP_URL } = require('./config');

const app = express();
// Clever Cloud place un seul reverse proxy devant l'app : req.ip = IP du client (X-Forwarded-For), utilisée par la limitation des tentatives.
app.set('trust proxy', 1);
initSentry(app);
app.use(securityHeaders(ENVIRONMENT));

if (ENVIRONMENT === 'development') {
  app.use(morgan('tiny'));
}

require('./services/mongo');

app.use(cors({ credentials: true, origin: [APP_URL, 'your production url because sometimes theres a cors issue'] }));
app.use(cookieParser());
app.use(bodyParser.json({ limit: '50mb' }));
app.use(bodyParser.urlencoded({ extended: true, limit: '50mb' }));
mountRateLimits(app);

const lastDeployedAt = new Date();
app.get('/', async (req, res) => {
  res.status(200).send({
    name: 'api',
    environment: ENVIRONMENT,
    last_deployed_at: lastDeployedAt.toLocaleString(),
  });
});

app.use('/user', require('./controllers/user'));
app.use('/action', require('./controllers/action'));
app.use('/collectivity', require('./controllers/collectivity'));
app.use('/indicator', require('./controllers/indicator'));
app.use('/indicator_value', require('./controllers/indicator_value'));
app.use('/indicator_category', require('./controllers/indicator_category'));
app.use('/log', require('./controllers/log'));
app.use('/dashboard', require('./controllers/dashboard'));
app.use('/excel', require('./controllers/excel'));
app.use('/user_action_right', require('./controllers/user_action_right'));
app.use('/economic_actor', require('./controllers/economic_actor'));
app.use('/economic_actor_question', require('./controllers/economic_actor_question'));
app.use('/economic_actor_answer', require('./controllers/economic_actor_answer'));
app.use('/economic_actor_form', require('./controllers/economic_actor_form'));
app.use('/notification', require('./controllers/notification'));
app.use('/contact', require('./controllers/contact'));
app.use('/faq_question', require('./controllers/faq_question'));
app.use('/resource', require('./controllers/resource'));
app.use('/charter_action', require('./controllers/charter_action'));

setupErrorHandler(app);
app.use(errorHandler(ENVIRONMENT));
require('./services/passport')(app);
require('./services/inactiveAccounts').startInactiveAccountsJob();

app.listen(PORT, () => {
  console.log(`App listening on port ${PORT}`);
});
