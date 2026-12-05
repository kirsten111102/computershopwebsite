const express = require('express');
const router = express.Router();
const controller = require('../controllers/ShopController');
const { requireAuth } = require('../middleware/auth');

// Cart (open to guests; the cart lives in the session)
router.get('/cart', controller.showCart);
router.post('/cart/add', controller.addToCart);
router.post('/cart/update', controller.updateCart);
router.post('/cart/remove', controller.removeFromCart);
router.post('/cart/clear', controller.clearCart);

// Checkout and orders (customer must be logged in)
router.get('/checkout', requireAuth, controller.showCheckout);
router.post('/checkout', requireAuth, controller.placeOrder);
router.get('/orders', requireAuth, controller.listOrders);
router.get('/orders/:orderNumber', requireAuth, controller.showOrder);

module.exports = router;
