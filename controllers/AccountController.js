const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const Account = require('../models/Account');
const sendMail = require('../utils/mailer');

const safeAccount = (account) => ({
  id: account._id,
  email: account.email,
  fullName: account.fullName,
  role: account.role,
  addresses: account.addresses.map((address) => ({
    _id: address._id,
    label: address.label,
    recipientName: address.recipientName,
    phone: address.phone,
    street: address.street,
    ward: address.ward,
    district: address.district,
    city: address.city,
    country: address.country,
    isDefault: address.isDefault
  }))
});

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();
const makeToken = () => crypto.randomBytes(32).toString('hex');
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const appUrl = (req) => (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
const isAdminEmail = (email) => Boolean(process.env.ADMIN_EMAIL) && normalizeEmail(process.env.ADMIN_EMAIL) === normalizeEmail(email);

// Best-effort event publishing keeps account creation independent from notification delivery.
async function publishAccountEvent(event) {
  const base = process.env.EVENT_SERVICE_URL;
  if (!base) return;
  try {
    await fetch(`${base}/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(1500)
    });
  } catch (error) {
    console.error('Account event could not be queued:', error.message);
  }
}

function renderProfile(res, account, extra = {}) {
  return res.render('profile', {
    account: safeAccount(account),
    currentPageStyle: 'account.css',
    updated: false,
    ...extra
  });
}

exports.showRegister = (req, res) => res.render('register', { layout: 'loginlayout', title: 'Create account' });
exports.showLogin = (req, res) => res.render('login', {
  layout: 'loginlayout',
  title: 'Log in',
  returnTo: req.query.returnTo || '/',
  socialError: req.query.error === 'social'
});

exports.register = async (req, res, next) => {
  try {
    const { email, fullName, street, city, ward, district, phone } = req.body;
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail || !fullName?.trim() || !street?.trim() || !city?.trim()) {
      return res.status(400).render('register', {
        layout: 'loginlayout', error: 'Please complete email, full name, street address and city.', values: req.body
      });
    }
    if (await Account.exists({ email: normalizedEmail })) {
      return res.status(409).render('register', {
        layout: 'loginlayout', error: 'An account with this email already exists.', values: req.body
      });
    }

    // A public registration can never choose its own role. The configured admin
    // email is promoted only after its mailbox is proven by the password setup link.
    const account = await Account.create({
      email: normalizedEmail,
      fullName: fullName.trim(),
      role: 'customer',
      addresses: [{
        label: 'Home', recipientName: fullName.trim(), phone: String(phone || '').trim(),
        street: street.trim(), ward: String(ward || '').trim(), district: String(district || '').trim(),
        city: city.trim(), country: 'Vietnam', isDefault: true
      }]
    });

    const rawToken = makeToken();
    account.passwordResetTokenHash = hashToken(rawToken);
    account.passwordResetExpires = Date.now() + 60 * 60 * 1000;
    await account.save();
    void publishAccountEvent({ type: 'customer.registered', email: account.email, accountId: account._id.toString() });

    const link = `${appUrl(req)}/set-password/${rawToken}`;
    const sent = await sendMail({
      to: account.email,
      subject: 'Set your TechHaven password',
      text: `Hello ${account.fullName}, set your password using this one-time link (valid for 1 hour): ${link}`
    });

    return res.render('auth-message', {
      layout: 'loginlayout', title: 'Account created',
      message: sent
        ? 'Your account has been created. Check your email for a secure link to set your password.'
        : 'Your account has been created. SMTP is not configured, so use this development-only password setup link.',
      link: sent || process.env.NODE_ENV === 'production' ? '/forgot-password' : `/set-password/${rawToken}`,
      linkText: sent || process.env.NODE_ENV === 'production' ? 'Request password setup email' : 'Set password now'
    });
  } catch (error) {
    if (error.code === 11000) return res.status(409).render('register', { layout: 'loginlayout', error: 'An account with this email already exists.', values: req.body });
    next(error);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { email, password, returnTo } = req.body;
    const account = await Account.findOne({ email: normalizeEmail(email) }).select('+passwordHash');
    if (!account || !account.isActive || !account.passwordHash || !await bcrypt.compare(password || '', account.passwordHash)) {
      return res.status(401).render('login', {
        layout: 'loginlayout', error: 'Invalid email or password.', values: { email }, returnTo: returnTo || '/'
      });
    }
    const guestCart = req.session.cart;
    req.session.regenerate((err) => {
      if (err) return next(err);
      if (guestCart) req.session.cart = guestCart;
      req.session.accountId = account._id.toString();
      req.session.save((saveErr) => {
        if (saveErr) return next(saveErr);
        const safeReturn = typeof returnTo === 'string' && returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/';
        res.redirect(account.role === 'admin' ? '/admin' : safeReturn);
      });
    });
  } catch (error) { next(error); }
};

exports.logout = (req, res, next) => req.session.destroy((error) => {
  if (error) return next(error);
  res.clearCookie('computer_shop.sid');
  res.redirect('/');
});

exports.showProfile = async (req, res, next) => {
  try {
    const account = await Account.findById(req.session.accountId);
    if (!account) return res.redirect('/login');
    return renderProfile(res, account, {
      updated: req.query.updated === '1',
      addressAdded: req.query.addressAdded === '1',
      addressUpdated: req.query.addressUpdated === '1',
      addressDeleted: req.query.addressDeleted === '1',
      passwordChanged: req.query.passwordChanged === '1',
      error: req.query.error || ''
    });
  } catch (error) { next(error); }
};

exports.updateProfile = async (req, res, next) => {
  try {
    const fullName = String(req.body.fullName || '').trim();
    const email = normalizeEmail(req.body.email);
    if (!fullName || !email) return res.status(400).send('Full name and email are required.');
    const duplicate = await Account.findOne({ email, _id: { $ne: req.session.accountId } });
    if (duplicate) return res.status(409).send('That email is already in use.');
    await Account.findByIdAndUpdate(req.session.accountId, { $set: { fullName, email } }, { runValidators: true });
    res.redirect('/profile?updated=1');
  } catch (error) {
    if (error.code === 11000) return res.status(409).send('That email is already in use.');
    next(error);
  }
};

exports.addAddress = async (req, res, next) => {
  try {
    const { label, recipientName, phone, street, ward, district, city, country } = req.body;
    const account = await Account.findById(req.session.accountId);
    if (!account) return res.redirect('/login');
    if (!String(recipientName || '').trim() || !String(street || '').trim() || !String(city || '').trim()) {
      return res.status(400).send('Recipient, street and city are required.');
    }
    const makeDefault = req.body.isDefault === 'on' || account.addresses.length === 0;
    if (makeDefault) account.addresses.forEach((address) => { address.isDefault = false; });
    account.addresses.push({
      label: String(label || 'Other').trim(), recipientName: recipientName.trim(), phone: String(phone || '').trim(),
      street: street.trim(), ward: String(ward || '').trim(), district: String(district || '').trim(),
      city: city.trim(), country: String(country || 'Vietnam').trim(), isDefault: makeDefault
    });
    await account.save();
    res.redirect('/profile?addressAdded=1');
  } catch (error) { next(error); }
};

exports.showEditAddress = async (req, res, next) => {
  try {
    const account = await Account.findById(req.session.accountId);
    const address = account?.addresses.id(req.params.addressId);
    if (!address) return res.status(404).send('Address not found.');
    return res.render('edit-address', { account: safeAccount(account), address, currentPageStyle: 'account.css' });
  } catch (error) { next(error); }
};

exports.updateAddress = async (req, res, next) => {
  try {
    const account = await Account.findById(req.session.accountId);
    const address = account?.addresses.id(req.params.addressId);
    if (!address) return res.status(404).send('Address not found.');
    const { label, recipientName, phone, street, ward, district, city, country } = req.body;
    if (!String(recipientName || '').trim() || !String(street || '').trim() || !String(city || '').trim()) {
      return res.status(400).send('Recipient, street and city are required.');
    }
    address.label = String(label || 'Other').trim();
    address.recipientName = recipientName.trim();
    address.phone = String(phone || '').trim();
    address.street = street.trim();
    address.ward = String(ward || '').trim();
    address.district = String(district || '').trim();
    address.city = city.trim();
    address.country = String(country || 'Vietnam').trim();
    if (req.body.isDefault === 'on') account.addresses.forEach((item) => { item.isDefault = item._id.equals(address._id); });
    await account.save();
    res.redirect('/profile?addressUpdated=1');
  } catch (error) { next(error); }
};

exports.setDefaultAddress = async (req, res, next) => {
  try {
    const account = await Account.findById(req.session.accountId);
    const found = account?.addresses.id(req.params.addressId);
    if (!found) return res.status(404).send('Address not found.');
    account.addresses.forEach((address) => { address.isDefault = address._id.equals(found._id); });
    await account.save();
    res.redirect('/profile');
  } catch (error) { next(error); }
};

exports.deleteAddress = async (req, res, next) => {
  try {
    const account = await Account.findById(req.session.accountId);
    const address = account?.addresses.id(req.params.addressId);
    if (!address) return res.status(404).send('Address not found.');
    const wasDefault = address.isDefault;
    address.deleteOne();
    if (wasDefault && account.addresses.length > 0) account.addresses[0].isDefault = true;
    await account.save();
    res.redirect('/profile?addressDeleted=1');
  } catch (error) { next(error); }
};

exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    const account = await Account.findById(req.session.accountId).select('+passwordHash');
    if (!account) return res.redirect('/login');
    if (!account.passwordHash) return res.redirect('/forgot-password');
    if (!await bcrypt.compare(currentPassword || '', account.passwordHash)) {
      return res.redirect('/profile?error=' + encodeURIComponent('Your current password is incorrect.'));
    }
    if (!newPassword || newPassword.length < 8 || newPassword !== confirmPassword) {
      return res.redirect('/profile?error=' + encodeURIComponent('New passwords must match and contain at least 8 characters.'));
    }
    account.passwordHash = await bcrypt.hash(newPassword, 12);
    await account.save();
    res.redirect('/profile?passwordChanged=1');
  } catch (error) { next(error); }
};

exports.showForgotPassword = (req, res) => res.render('forgot-password', { layout: 'loginlayout' });
exports.forgotPassword = async (req, res, next) => {
  try {
    const account = await Account.findOne({ email: normalizeEmail(req.body.email) });
    if (account) {
      const token = makeToken();
      account.passwordResetTokenHash = hashToken(token);
      account.passwordResetExpires = Date.now() + 60 * 60 * 1000;
      await account.save();
      const link = `${appUrl(req)}/set-password/${token}`;
      const sent = await sendMail({
        to: account.email,
        subject: 'Reset your TechHaven password',
        text: `Use this one-time link to reset your password. It expires in 1 hour: ${link}`
      });
      if (!sent && process.env.NODE_ENV !== 'production') {
        return res.render('auth-message', {
          layout: 'loginlayout', title: 'Password reset link',
          message: 'SMTP is not configured. This development-only link can be used to reset your password.',
          link: `/set-password/${token}`, linkText: 'Reset password'
        });
      }
    }
    // Same response whether the email exists or not, to prevent account enumeration.
    res.render('auth-message', {
      layout: 'loginlayout', title: 'Check your email',
      message: 'If an account exists for that email, a password reset link has been sent.'
    });
  } catch (error) { next(error); }
};

exports.showSetPassword = async (req, res, next) => {
  try {
    const tokenHash = hashToken(req.params.token);
    const account = await Account.findOne({
      passwordResetTokenHash: tokenHash, passwordResetExpires: { $gt: Date.now() }
    }).select('+passwordResetTokenHash +passwordResetExpires');
    if (!account) return res.status(400).render('auth-message', {
      layout: 'loginlayout', title: 'Link expired',
      message: 'This password link is invalid or has expired. Please request another one.',
      link: '/forgot-password', linkText: 'Request another link'
    });
    res.render('set-password', { layout: 'loginlayout', token: req.params.token });
  } catch (error) { next(error); }
};

exports.setPassword = async (req, res, next) => {
  try {
    const { password, confirmPassword } = req.body;
    if (!password || password.length < 8 || password !== confirmPassword) {
      return res.status(400).render('set-password', {
        layout: 'loginlayout', token: req.params.token,
        error: 'Passwords must match and contain at least 8 characters.'
      });
    }
    const account = await Account.findOne({
      passwordResetTokenHash: hashToken(req.params.token), passwordResetExpires: { $gt: Date.now() }
    }).select('+passwordResetTokenHash +passwordResetExpires +passwordHash');
    if (!account) return res.status(400).render('auth-message', {
      layout: 'loginlayout', title: 'Link expired',
      message: 'This password link is invalid or has expired. Please request another one.',
      link: '/forgot-password', linkText: 'Request another link'
    });
    account.passwordHash = await bcrypt.hash(password, 12);
    account.passwordResetTokenHash = null;
    account.passwordResetExpires = null;
    if (isAdminEmail(account.email)) account.role = 'admin';
    await account.save();
    res.render('auth-message', {
      layout: 'loginlayout', title: 'Password saved',
      message: 'Your password has been saved. You can now log in.',
      link: '/login', linkText: 'Log in'
    });
  } catch (error) { next(error); }
};

exports.socialCallback = async (req, res, next) => {
  try {
    if (!req.user || !req.user.isActive) return res.redirect('/login?error=social');
    const guestCart = req.session.cart;
    req.session.regenerate((err) => {
      if (err) return next(err);
      if (guestCart) req.session.cart = guestCart;
      req.session.accountId = req.user._id.toString();
      req.session.save((saveErr) => saveErr ? next(saveErr) : res.redirect(req.user.role === 'admin' ? '/admin' : '/profile'));
    });
  } catch (error) { next(error); }
};

exports.safeAccount = safeAccount;
