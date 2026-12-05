exports.requireAuth = (req, res, next) => {
  if (!req.session.accountId) return res.redirect('/login?returnTo=' + encodeURIComponent(req.originalUrl));
  next();
};

exports.requireAdmin = async (req, res, next) => {
  try {
    const Account = require('../models/Account');
    const account = req.session.accountId ? await Account.findById(req.session.accountId) : null;
    if (!account || account.role !== 'admin') return res.status(403).send('Forbidden');
    next();
  } catch (error) { next(error); }
};
