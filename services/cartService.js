const catalog = require('./catalogService');

// The cart is stored in the session as { [productId]: quantity }, so guests can
// shop before logging in. Only product ids that exist in the catalogue are kept.
function read(req) {
  if (!req.session.cart || typeof req.session.cart !== 'object' || Array.isArray(req.session.cart)) req.session.cart = {};
  return req.session.cart;
}

function countItems(req) {
  const cart = req.session && req.session.cart;
  if (!cart || typeof cart !== 'object') return 0;
  return Object.values(cart).reduce((sum, quantity) => sum + (Number(quantity) || 0), 0);
}

function add(req, productId, quantity = 1) {
  const product = catalog.getProduct(productId);
  if (!product) return { ok: false, message: 'That product could not be found.' };
  const max = catalog.maxQuantity(product);
  if (max < 1) return { ok: false, message: `${product.name} is out of stock.` };
  const cart = read(req);
  const current = Number(cart[product.id]) || 0;
  if (current >= max) return { ok: false, message: `Your cart already holds the maximum available quantity (${max}) of ${product.name}.` };
  const wanted = current + Math.max(1, Math.floor(Number(quantity)) || 1);
  cart[product.id] = Math.min(wanted, max);
  const capped = wanted > max;
  return { ok: true, message: capped ? `${product.name} added. Only ${max} available, so your cart is capped at ${max}.` : `${product.name} added to your cart.` };
}

function setQuantity(req, productId, quantity) {
  const cart = read(req);
  const product = catalog.getProduct(productId);
  if (!product || !(product.id in cart)) return { ok: false, message: 'That item is not in your cart.' };
  const wanted = Math.floor(Number(quantity));
  if (!Number.isFinite(wanted) || wanted <= 0) { delete cart[product.id]; return { ok: true, message: `${product.name} removed from your cart.` }; }
  const max = catalog.maxQuantity(product);
  if (max < 1) { delete cart[product.id]; return { ok: false, message: `${product.name} is out of stock and was removed.` }; }
  cart[product.id] = Math.min(wanted, max);
  return { ok: true, message: wanted > max ? `Only ${max} of ${product.name} available. Quantity set to ${max}.` : 'Cart updated.' };
}

function remove(req, productId) {
  const cart = read(req);
  const product = catalog.getProduct(productId);
  if (product) delete cart[product.id];
  return { ok: true, message: product ? `${product.name} removed from your cart.` : 'Item removed.' };
}

function clear(req) { req.session.cart = {}; }

// Prices the cart from the catalogue and quietly fixes anything that changed
// (product gone, out of stock, stock lowered). Fixes are reported in `notices`.
function build(req) {
  const cart = read(req);
  const lines = [];
  const notices = [];
  let subtotalCents = 0;
  let count = 0;
  for (const [id, stored] of Object.entries(cart)) {
    const product = catalog.getProduct(id);
    if (!product) { delete cart[id]; continue; }
    const max = catalog.maxQuantity(product);
    let quantity = Math.max(1, Math.floor(Number(stored)) || 1);
    if (max < 1) { delete cart[id]; notices.push(`${product.name} is out of stock and was removed from your cart.`); continue; }
    if (quantity > max) { quantity = max; cart[id] = max; notices.push(`Only ${max} of ${product.name} available. Quantity updated.`); }
    const unitCents = catalog.priceCents(product);
    const lineCents = unitCents * quantity;
    subtotalCents += lineCents;
    count += quantity;
    lines.push({
      id: product.id, name: product.name, brand: product.brand, category: product.category,
      image: catalog.imageFor(product), quantity, maxQty: max, unitCents,
      unitLabel: catalog.formatCents(unitCents), lineTotalLabel: catalog.formatCents(lineCents)
    });
  }
  return { lines, notices, count, subtotalCents, subtotalLabel: catalog.formatCents(subtotalCents), totalLabel: catalog.formatCents(subtotalCents) };
}

module.exports = { countItems, add, setQuantity, remove, clear, build };
