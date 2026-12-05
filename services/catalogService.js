const fs = require('fs');
const path = require('path');

// The catalogue lives in data/products.json. Prices and stock are always read
// from here on the server, never from what the browser submits.
const MAX_PER_LINE = 10;
const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'products.json'), 'utf8'));
const products = Array.isArray(raw) ? raw : raw.products || [];
const byId = new Map(products.map((product) => [String(product.id), product]));
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const getProduct = (id) => byId.get(String(id || '')) || null;
const priceCents = (product) => Math.round(Number(product.discount_price_usd ?? product.price_usd ?? 0) * 100);
const formatCents = (cents) => usd.format(Number(cents || 0) / 100);

const imageFor = (product) => {
  if (product.image) return product.image;
  const category = String(product.category || '').toLowerCase();
  if (category.includes('laptop')) return '/image/products/asuslaptop.png';
  if (category.includes('keyboard')) return '/image/products/keyboard.png';
  if (category.includes('mouse')) return '/image/products/razor.png';
  return '/image/images.jpeg';
};

// How many units of this product one cart line may hold (0 = cannot be bought).
function maxQuantity(product) {
  if (!product || product.in_stock === false) return 0;
  const stock = product.stock_quantity == null ? MAX_PER_LINE : Number(product.stock_quantity);
  if (!Number.isFinite(stock)) return MAX_PER_LINE;
  return Math.max(0, Math.min(Math.floor(stock), MAX_PER_LINE));
}
const canBuy = (product) => maxQuantity(product) > 0;

module.exports = { getProduct, priceCents, formatCents, imageFor, maxQuantity, canBuy };
