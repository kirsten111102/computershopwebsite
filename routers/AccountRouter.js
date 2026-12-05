const express = require('express');
const passport = require('passport');
const router = express.Router();
const controller = require('../controllers/AccountController');
const { requireAuth } = require('../middleware/auth');

router.get('/register', controller.showRegister);
router.post('/register', controller.register);
router.get('/login', controller.showLogin);
router.post('/login', controller.login);
router.post('/logout', requireAuth, controller.logout);

router.get('/profile', requireAuth, controller.showProfile);
router.post('/profile', requireAuth, controller.updateProfile);
router.post('/profile/change-password', requireAuth, controller.changePassword);
router.post('/profile/addresses', requireAuth, controller.addAddress);
router.get('/profile/addresses/:addressId/edit', requireAuth, controller.showEditAddress);
router.post('/profile/addresses/:addressId/edit', requireAuth, controller.updateAddress);
router.post('/profile/addresses/:addressId/default', requireAuth, controller.setDefaultAddress);
router.post('/profile/addresses/:addressId/delete', requireAuth, controller.deleteAddress);

router.get('/forgot-password', controller.showForgotPassword);
router.post('/forgot-password', controller.forgotPassword);
router.get('/set-password/:token', controller.showSetPassword);
router.post('/set-password/:token', controller.setPassword);

function socialLogin(provider, options) {
  return (req, res, next) => {
    if (!passport._strategy(provider)) return res.status(503).send(`${provider} sign-in is not configured. Add its OAuth credentials to .env.`);
    passport.authenticate(provider, options)(req, res, next);
  };
}

router.get('/auth/google', socialLogin('google', { scope: ['profile', 'email'], state: true, session: false }));
router.get('/auth/google/callback', passport.authenticate('google', { failureRedirect: '/login?error=social', session: false }), controller.socialCallback);
router.get('/auth/facebook', socialLogin('facebook', { scope: ['email'], state: true, session: false }));
router.get('/auth/facebook/callback', passport.authenticate('facebook', { failureRedirect: '/login?error=social', session: false }), controller.socialCallback);

module.exports = router;
