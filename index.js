require('dotenv').config();

const express = require('express');
const expressHandlebars = require('express-handlebars');
const mongoose = require('mongoose');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const path = require('path');
const fs = require('fs');
const Account = require('./models/Account');
const SocialIdentity = require('./models/SocialIdentity');
const Order = require('./models/Order');
const productRoutes = require('./routers/ProductRouter');
const accountRoutes = require('./routers/AccountRouter');
const shopRoutes = require('./routers/ShopRouter');
const cartService = require('./services/cartService');
const catalog = require('./services/catalogService');
const { requireAdmin } = require('./middleware/auth');

const app = express();
app.set('trust proxy', 1);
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
app.engine('handlebars', expressHandlebars.engine({ defaultLayout: 'index', helpers: { eq: (a, b) => String(a) === String(b) } }));
app.set('view engine', 'handlebars');

app.use(session({
  name: 'computer_shop.sid',
  secret: process.env.SESSION_SECRET || 'development-only-change-this-secret',
  resave: false,
  saveUninitialized: false,
  store: MONGO_URI ? MongoStore.create({ mongoUrl: MONGO_URI, collectionName: 'sessions' }) : undefined,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(passport.initialize());
app.use((req, res, next) => {
  // Cart badge, current URL (for "add to cart" return links) and one-time flash messages.
  res.locals.cartCount = cartService.countItems(req);
  res.locals.currentUrl = req.originalUrl;
  if (req.session.flash) { res.locals.flash = req.session.flash; delete req.session.flash; }
  next();
});
app.use(async (req, res, next) => {
  try {
    res.locals.currentUser = req.session.accountId ? await Account.findById(req.session.accountId).select('email fullName role').lean() : null;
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
      // Google explicitly reports whether the email is verified.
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
        // Keep the provider identity linked to the customer account.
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

app.get('/health', (req, res) => res.status(200).json({ ok: true, service: 'techhaven-backend', database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' }));

app.use('/', accountRoutes);
app.use('/', shopRoutes);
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
  const decorate = (items) => items.map((product) => ({ ...product, displayPrice: money(product.discount_price_usd ?? product.price_usd), cardImage: imageFor(product), canBuy: catalog.canBuy(product) }));
  res.render('homepage', {
    currentPageStyle: 'homepage.css',
    newestProducts: decorate(newest),
    bestSellers: decorate(bestSellers),
    categorySections: categorySections.map((section) => ({ ...section, products: decorate(section.products) }))
  });
});

app.get('/admin', requireAdmin, (req, res) => res.redirect('/admin/orders'));
app.get('/admin/orders', requireAdmin, async (req, res, next) => {
  try {
    const range = ['today', 'yesterday', 'week', 'month', 'custom'].includes(req.query.range) ? req.query.range : 'all';
    const now = new Date();
    let startDate = null;
    let endDate = null;
    const startOfDay = date => new Date(date.getFullYear(), date.getMonth(), date.getDate());
    if (range === 'today') { startDate = startOfDay(now); endDate = new Date(startDate); endDate.setDate(endDate.getDate() + 1); }
    if (range === 'yesterday') { endDate = startOfDay(now); startDate = new Date(endDate); startDate.setDate(startDate.getDate() - 1); }
    if (range === 'week') { startDate = startOfDay(now); startDate.setDate(startDate.getDate() - ((startDate.getDay() + 6) % 7)); endDate = new Date(startDate); endDate.setDate(endDate.getDate() + 7); }
    if (range === 'month') { startDate = new Date(now.getFullYear(), now.getMonth(), 1); endDate = new Date(now.getFullYear(), now.getMonth() + 1, 1); }
    if (range === 'custom') {
      if (req.query.start) startDate = new Date(`${req.query.start}T00:00:00`);
      if (req.query.end) { endDate = new Date(`${req.query.end}T00:00:00`); endDate.setDate(endDate.getDate() + 1); }
      if ((startDate && Number.isNaN(startDate.getTime())) || (endDate && Number.isNaN(endDate.getTime()))) return res.status(400).send('Invalid custom date range.');
      if (startDate && endDate && startDate >= endDate) return res.status(400).send('Start date must be earlier than end date.');
    }
    const filter = {};
    if (startDate || endDate) filter.createdAt = { ...(startDate && { $gte: startDate }), ...(endDate && { $lt: endDate }) };
    const pageSize = 20;
    const totalOrders = await Order.countDocuments(filter);
    const totalPages = Math.max(1, Math.ceil(totalOrders / pageSize));
    const page = Math.min(totalPages, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
    const documents = await Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean();
    const moneyLabel = (amount, currency) => currency === 'USD'
      ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(amount || 0))
      : `${new Intl.NumberFormat('en-US').format(Number(amount || 0))}đ`;
    const orders = documents.map(order => ({
      ...order,
      dateLabel: new Date(order.createdAt).toLocaleString('vi-VN'),
      totalLabel: moneyLabel(order.totalAmount, order.currency),
      itemSummary: (order.items || []).map(item => `${item.productName} × ${item.quantity}`).join(', ') || 'No items'
    }));
    const params = new URLSearchParams({ range, ...(req.query.start && { start: req.query.start }), ...(req.query.end && { end: req.query.end }) });
    res.render('admin-orders', {
      layout: 'admin', pageTitle: 'Orders', activeAdminPage: 'orders',
      orders, range, start: req.query.start || '', end: req.query.end || '', totalOrders, page, totalPages,
      pageNumbers: Array.from({ length: totalPages }, (_, i) => ({ number: i + 1, active: i + 1 === page, url: `/admin/orders?${params.toString()}&page=${i + 1}` })),
      previousUrl: page > 1 ? `/admin/orders?${params.toString()}&page=${page - 1}` : null,
      nextUrl: page < totalPages ? `/admin/orders?${params.toString()}&page=${page + 1}` : null,
      currentPageStyle: 'product.css'
    });
  } catch (error) { next(error); }
});

app.use((req, res) => res.status(404).send('Page not found'));
app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).send(process.env.NODE_ENV === 'production' ? 'Something went wrong.' : error.message);
});

mongoose.connect(MONGO_URI)
  .then(() => app.listen(port, '0.0.0.0', () => console.log(`Computer Shop running on port ${port}`)))
  .catch((error) => {
    console.error('MongoDB connection error:', error.message);
    process.exit(1);
  });
