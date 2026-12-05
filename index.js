require('dotenv').config();

const express = require('express');
const expressHandlebars = require('express-handlebars');
const mongoose = require('mongoose');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const FacebookStrategy = require('passport-facebook').Strategy;
const path = require('path');
const fs = require('fs');
const Account = require('./models/Account');
const SocialIdentity = require('./models/SocialIdentity');
const productRoutes = require('./routers/ProductRouter');
const accountRoutes = require('./routers/AccountRouter');
const { requireAdmin } = require('./middleware/auth');

const app = express();
const port = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI;
if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET must be configured in production.');
}
const productsData = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/products.json'), 'utf8'));
const allProducts = productsData.products || [];
const money = (value) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(value || 0));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.engine('handlebars', expressHandlebars.engine({ defaultLayout: 'index' }));
app.set('view engine', 'handlebars');

app.use(session({
  name: 'computer_shop.sid',
  secret: process.env.SESSION_SECRET || 'development-only-change-this-secret',
  resave: false,
  saveUninitialized: false,
  store: MONGO_URI ? MongoStore.create({ mongoUrl: MONGO_URI, collectionName: 'sessions' }) : undefined,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(passport.initialize());
app.use(async (req, res, next) => {
  try {
    res.locals.currentUser = req.session.accountId ? await Account.findById(req.session.accountId).select('email fullName role') : null;
    res.locals.isAuthenticated = Boolean(res.locals.currentUser);
    res.locals.isAdmin = res.locals.currentUser?.role === 'admin';
    next();
  } catch (error) { next(error); }
});

function configureSocialStrategy(Strategy, credentials, provider) {
  const { clientID, clientSecret, callbackURL } = credentials;
  if (!clientID || !clientSecret || !callbackURL) {
    console.log(`${provider} OAuth disabled: credentials are not configured.`);
    return;
  }
  passport.use(new Strategy({
    clientID,
    clientSecret,
    callbackURL,
    profileFields: ['id', 'displayName', 'emails']
  }, async (accessToken, refreshToken, profile, done) => {
    try {
      const email = String(profile.emails?.[0]?.value || '').trim().toLowerCase();
      if (!email) return done(null, false);
      // Google explicitly reports whether the email is verified. Facebook's
      // email permission returns an address belonging to the authenticated FB account.
      if (provider === 'google' && profile._json?.email_verified !== true) return done(null, false);

      let identity = await SocialIdentity.findOne({ provider, providerId: profile.id });
      let account = identity ? await Account.findById(identity.accountId) : null;

      if (!account) {
        account = await Account.findOne({ email });
        if (!account) {
          account = await Account.create({
            email,
            fullName: profile.displayName || email.split('@')[0],
            role: 'customer'
          });
        }
        // Keep legacy provider fields readable, while SocialIdentity allows a
        // customer to connect both Google and Facebook to the same account.
        if (account.provider === provider && account.providerId && account.providerId !== profile.id) return done(null, false);
        await SocialIdentity.create({ provider, providerId: profile.id, accountId: account._id });
        if (!account.providerId) {
          account.provider = provider;
          account.providerId = profile.id;
          await account.save();
        }
      }
      if (!account || !account.isActive) return done(null, false);
      return done(null, account);
    } catch (error) {
      return done(error);
    }
  }));
}

configureSocialStrategy(GoogleStrategy, {
  clientID: process.env.GOOGLE_CLIENT_ID,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  callbackURL: process.env.GOOGLE_CALLBACK_URL || 'http://localhost:3000/auth/google/callback'
}, 'google');
configureSocialStrategy(FacebookStrategy, {
  clientID: process.env.FACEBOOK_APP_ID,
  clientSecret: process.env.FACEBOOK_APP_SECRET,
  callbackURL: process.env.FACEBOOK_CALLBACK_URL || 'http://localhost:3000/auth/facebook/callback'
}, 'facebook');

app.use('/', accountRoutes);
app.use('/products', productRoutes);

app.get('/', (req, res) => {
  // Dataset has no createdAt or sales records yet. Product IDs and review_count are
  // used as transparent demo proxies until orders and timestamps are implemented.
  const newest = [...allProducts].sort((a, b) => String(b.id).localeCompare(String(a.id))).slice(0, 8);
  const bestSellers = [...allProducts].sort((a, b) => Number(b.review_count || 0) - Number(a.review_count || 0)).slice(0, 8);
  const categoryNames = ['Laptops', 'Monitors', 'Graphics Cards (GPUs)', 'Processors (CPUs)'];
  const categorySections = categoryNames.map((name) => ({
    name,
    slug: encodeURIComponent(name),
    products: allProducts.filter((product) => product.category === name).slice(0, 4)
  }));
  const imageFor = (product) => {
    const category = String(product.category || '').toLowerCase();
    if (category.includes('laptop')) return '/image/products/asuslaptop.png';
    if (category.includes('keyboard')) return '/image/products/keyboard.png';
    if (category.includes('mouse')) return '/image/products/razor.png';
    return '/image/images.jpeg';
  };
  const decorate = (items) => items.map((product) => ({ ...product, displayPrice: money(product.discount_price_usd ?? product.price_usd), cardImage: imageFor(product) }));
  res.render('homepage', {
    currentPageStyle: 'homepage.css',
    newestProducts: decorate(newest),
    bestSellers: decorate(bestSellers),
    categorySections: categorySections.map((section) => ({ ...section, products: decorate(section.products) }))
  });
});

app.get('/admin', requireAdmin, (req, res) => res.status(501).send('Admin dashboard is not implemented yet.'));

app.use((req, res) => res.status(404).send('Page not found'));
app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).send(process.env.NODE_ENV === 'production' ? 'Something went wrong.' : error.message);
});

mongoose.connect(MONGO_URI)
  .then(() => app.listen(port, () => console.log(`Computer Shop running at http://localhost:${port}`)))
  .catch((error) => {
    console.error('MongoDB connection error:', error.message);
    process.exit(1);
  });
