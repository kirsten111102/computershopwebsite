const crypto = require('crypto');
const Account = require('../models/Account');
const Order = require('../models/Order');
const catalog = require('../services/catalogService');
const cartService = require('../services/cartService');

const PAYMENT_METHODS = { cod: 'Cash on delivery', bank_transfer: 'Bank transfer' };
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const moneyLabel = (amount, currency) => currency === 'USD'
  ? usd.format(Number(amount || 0))
  : `${new Intl.NumberFormat('en-US').format(Number(amount || 0))}đ`;
const clean = (value, max = 200) => String(value ?? '').trim().slice(0, max);
const safeReturn = (value, fallback) =>
  typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') ? value : fallback;
const flash = (req, type, message) => { req.session.flash = { type, message }; };

/* ---------- Cart ---------- */

exports.showCart = (req, res) => {
  const cart = cartService.build(req);
  res.render('cart', { cart, notices: cart.notices });
};

exports.addToCart = (req, res) => {
  const result = cartService.add(req, req.body.productId, req.body.quantity);
  flash(req, result.ok ? 'success' : 'error', result.message);
  res.redirect(safeReturn(req.body.returnTo, '/cart'));
};

exports.updateCart = (req, res) => {
  const result = cartService.setQuantity(req, req.body.productId, req.body.quantity);
  flash(req, result.ok ? 'success' : 'error', result.message);
  res.redirect('/cart');
};

exports.removeFromCart = (req, res) => {
  const result = cartService.remove(req, req.body.productId);
  flash(req, 'success', result.message);
  res.redirect('/cart');
};

exports.clearCart = (req, res) => {
  cartService.clear(req);
  flash(req, 'success', 'Your cart is now empty.');
  res.redirect('/cart');
};

/* ---------- Checkout ---------- */

function renderCheckout(res, account, cart, { error = '', values = {} } = {}, status = 200) {
  const defaultAddress = account.addresses.find((address) => address.isDefault) || account.addresses[0];
  let selected = values.addressId || (defaultAddress ? defaultAddress._id.toString() : 'new');
  if (selected !== 'new' && !account.addresses.some((address) => address._id.toString() === selected)) selected = 'new';
  const addresses = account.addresses.map((address) => ({
    id: address._id.toString(),
    label: address.label,
    recipientName: address.recipientName,
    phone: address.phone,
    isDefault: address.isDefault,
    line: [address.street, address.ward, address.district, address.city, address.country].filter(Boolean).join(', '),
    checked: address._id.toString() === selected
  }));
  const paymentMethod = PAYMENT_METHODS[values.paymentMethod] ? values.paymentMethod : 'cod';
  res.status(status).render('checkout', {
    cart, addresses, error, values,
    newAddressChecked: selected === 'new',
    hasAddresses: addresses.length > 0,
    payment: { cod: paymentMethod === 'cod', bank_transfer: paymentMethod === 'bank_transfer' },
    buyer: { fullName: account.fullName, email: account.email }
  });
}

async function loadActiveAccount(req) {
  const account = await Account.findById(req.session.accountId);
  return account && account.isActive ? account : null;
}

exports.showCheckout = async (req, res, next) => {
  try {
    const account = await loadActiveAccount(req);
    if (!account) return res.redirect('/login?returnTo=/checkout');
    const cart = cartService.build(req);
    if (!cart.lines.length) {
      flash(req, cart.notices.length ? 'error' : 'info', cart.notices[0] || 'Your cart is empty.');
      return res.redirect('/cart');
    }
    renderCheckout(res, account, cart, { error: cart.notices.join(' ') });
  } catch (error) { next(error); }
};

function newOrderNumber() {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `TH-${ymd}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function createOrder(data) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try { return await Order.create({ ...data, orderNumber: newOrderNumber() }); }
    catch (error) {
      const duplicateNumber = error.code === 11000 && (error.keyPattern?.orderNumber || /orderNumber/.test(error.message || ''));
      if (!duplicateNumber) throw error;
    }
  }
  throw new Error('Could not generate a unique order number. Please try again.');
}

exports.placeOrder = async (req, res, next) => {
  try {
    const account = await loadActiveAccount(req);
    if (!account) return res.redirect('/login?returnTo=/checkout');

    // Always re-price from the catalogue; nothing price-related comes from the form.
    const cart = cartService.build(req);
    if (!cart.lines.length) {
      flash(req, 'error', cart.notices[0] || 'Your cart is empty.');
      return res.redirect('/cart');
    }
    if (cart.notices.length) return renderCheckout(res, account, cart, { error: cart.notices.join(' '), values: req.body }, 409);

    const paymentMethod = PAYMENT_METHODS[req.body.paymentMethod] ? req.body.paymentMethod : null;
    if (!paymentMethod) return renderCheckout(res, account, cart, { error: 'Please choose a payment method.', values: req.body }, 400);

    let shippingAddress;
    let saveNewAddress = false;
    if (req.body.addressId && req.body.addressId !== 'new') {
      const saved = account.addresses.id(req.body.addressId);
      if (!saved) return renderCheckout(res, account, cart, { error: 'Please choose a valid delivery address.', values: req.body }, 400);
      shippingAddress = {
        recipientName: saved.recipientName, phone: saved.phone, street: saved.street,
        ward: saved.ward, district: saved.district, city: saved.city, country: saved.country
      };
    } else {
      shippingAddress = {
        recipientName: clean(req.body.recipientName, 100), phone: clean(req.body.phone, 30),
        street: clean(req.body.street), ward: clean(req.body.ward, 100), district: clean(req.body.district, 100),
        city: clean(req.body.city, 100), country: clean(req.body.country, 100) || 'Vietnam'
      };
      if (!shippingAddress.recipientName || !shippingAddress.street || !shippingAddress.city) {
        return renderCheckout(res, account, cart, { error: 'Please enter the recipient name, street address and city.', values: { ...req.body, addressId: 'new' } }, 400);
      }
      saveNewAddress = true;
    }

    const order = await createOrder({
      userId: account._id,
      buyerName: account.fullName,
      buyerEmail: account.email,
      items: cart.lines.map((line) => ({ productId: line.id, productName: line.name, quantity: line.quantity, unitPrice: line.unitCents / 100 })),
      totalAmount: cart.subtotalCents / 100,
      currency: 'USD',
      shippingAddress,
      paymentMethod,
      note: clean(req.body.note, 500),
      status: 'pending'
    });

    cartService.clear(req);

    if (saveNewAddress) {
      // Remember the address for next time. A failure here must not undo the order.
      try {
        account.addresses.push({ label: 'Delivery', ...shippingAddress, isDefault: account.addresses.length === 0 });
        await account.save();
      } catch (error) { console.error('Could not save checkout address:', error.message); }
    }

    flash(req, 'success', `Thank you! Your order ${order.orderNumber} has been placed.`);
    res.redirect(`/orders/${encodeURIComponent(order.orderNumber)}`);
  } catch (error) { next(error); }
};

/* ---------- Order history ---------- */

const dateLabel = (date) => new Date(date).toLocaleString('vi-VN');

exports.listOrders = async (req, res, next) => {
  try {
    const filter = { userId: req.session.accountId };
    const pageSize = 10;
    const totalOrders = await Order.countDocuments(filter);
    const totalPages = Math.max(1, Math.ceil(totalOrders / pageSize));
    const page = Math.min(totalPages, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
    const documents = await Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean();
    const orders = documents.map((order) => ({
      ...order,
      dateLabel: dateLabel(order.createdAt),
      totalLabel: moneyLabel(order.totalAmount, order.currency),
      itemCount: (order.items || []).reduce((sum, item) => sum + item.quantity, 0),
      itemSummary: (order.items || []).map((item) => `${item.productName} × ${item.quantity}`).join(', ') || 'No items'
    }));
    res.render('orders', {
      orders, totalOrders, page, totalPages,
      pageNumbers: Array.from({ length: totalPages }, (_, i) => ({ number: i + 1, active: i + 1 === page, url: `/orders?page=${i + 1}` })),
      previousUrl: page > 1 ? `/orders?page=${page - 1}` : null,
      nextUrl: page < totalPages ? `/orders?page=${page + 1}` : null
    });
  } catch (error) { next(error); }
};

exports.showOrder = async (req, res, next) => {
  try {
    // Scoped to the logged-in customer, so one customer can never open another's order.
    const order = await Order.findOne({ orderNumber: String(req.params.orderNumber), userId: req.session.accountId }).lean();
    if (!order) return res.status(404).send('Order not found');
    const address = order.shippingAddress || {};
    res.render('order-detail', {
      order: {
        ...order,
        dateLabel: dateLabel(order.createdAt),
        totalLabel: moneyLabel(order.totalAmount, order.currency),
        paymentLabel: PAYMENT_METHODS[order.paymentMethod] || order.paymentMethod,
        items: (order.items || []).map((item) => ({
          ...item,
          unitLabel: moneyLabel(item.unitPrice, order.currency),
          lineTotalLabel: moneyLabel(item.unitPrice * item.quantity, order.currency)
        }))
      },
      address: { ...address, line: [address.street, address.ward, address.district, address.city, address.country].filter(Boolean).join(', ') },
      hasAddress: Boolean(address.street)
    });
  } catch (error) { next(error); }
};
