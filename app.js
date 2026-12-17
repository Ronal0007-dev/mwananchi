require('dotenv').config();
const express = require('express');
const path = require('path');
const session = require('express-session');
const SequelizeStore = require('connect-session-sequelize')(session.Store);
const flash = require('connect-flash');
const methodOverride = require('method-override');

const sequelize = require('./config/database');
const ensureRecycleBinSchema = require('./config/recycle-bin-schema');
const ensureOptionalStreetSchema = require('./config/optional-street-schema');
const { exposeUserToViews } = require('./middleware/auth');
const { activityContext } = require('./middleware/activity');

const app = express();

// View engine
app.set('view engine', 'pug');
app.set('views', path.join(__dirname, 'views'));

// Body parsing & static
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(methodOverride('_method'));
app.use('/public', express.static(path.join(__dirname, 'public')));

// Session store (persisted in DB, survives restarts)
const sessionStore = new SequelizeStore({ db: sequelize });

app.use(session({
  secret: process.env.SESSION_SECRET || 'dev_secret_change_me',
  store: sessionStore,
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 1000 * 60 * 60 * 8 // 8 hours
  }
}));
sessionStore.sync();

app.use(flash());
app.use(activityContext);

// Expose flash + user to all views
app.use((req, res, next) => {
  res.locals.success = req.flash('success');
  res.locals.error = req.flash('error');
  next();
});
app.use(exposeUserToViews);
app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  next();
});

// Routes
app.use('/auth', require('./routes/auth'));
app.use('/dashboard', require('./routes/dashboard'));
app.use('/citizens', require('./routes/citizens'));
app.use('/departments', require('./routes/departments'));
app.use('/wards', require('./routes/wards'));
app.use('/backups', require('./routes/backups'));
app.use('/recycle-bin', require('./routes/recycle-bin'));
app.use('/activities', require('./routes/activities'));
app.use('/handover', require('./routes/handover'));
app.use('/users', require('./routes/users'));

app.get('/', (req, res) => res.redirect('/dashboard'));

// 404
app.use((req, res) => {
  res.status(404).render('404', { title: 'Page Not Found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).render('500', { title: 'Server Error', error: process.env.NODE_ENV === 'development' ? err : null });
});

const PORT = process.env.PORT || 3000;

sequelize.authenticate()
  .then(() => {
    console.log('Database connected.');
    return sequelize.sync(); // use migrations in production instead of sync
  })
  .then(() => {
    return ensureRecycleBinSchema(sequelize);
  })
  .then(() => {
    return ensureOptionalStreetSchema(sequelize);
  })
  .then(() => {
    app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
  })
  .catch(err => {
    console.error('Unable to connect to the database:', err);
  });

module.exports = app;
