const fs = require('fs').promises;
const path = require('path');
const Product = require('../models/Product');
const catalog = require('../services/catalogService');

const productsFilePath = path.join(__dirname, '..', 'data', 'products.json');
const money = (value) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(value || 0));
const imageFor = (product) => {
  if (product.image) return product.image;
  const category = String(product.category || '').toLowerCase();
  if (category.includes('laptop')) return '/image/products/asuslaptop.png';
  if (category.includes('keyboard')) return '/image/products/keyboard.png';
  if (category.includes('mouse')) return '/image/products/razor.png';
  return '/image/images.jpeg';
};

exports.getAllProducts = async (req, res) => {
  try {
    const products = await Product.find().sort({ createdAt: -1 });
    res.status(200).json({ success: true, count: products.length, data: products });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server Error: Unable to fetch products', error: error.message });
  }
};

exports.getProductById = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    res.status(200).json({ success: true, data: product });
  } catch (error) {
    if (error.kind === 'ObjectId') return res.status(400).json({ success: false, message: 'Invalid Product ID format' });
    res.status(500).json({ success: false, message: 'Server Error', error: error.message });
  }
};

exports.createProduct = async (req, res) => {
  try {
    const product = await Product.create(req.body);
    res.status(201).json({ success: true, data: product });
  } catch (error) {
    if (error.name === 'ValidationError') return res.status(400).json({ success: false, message: Object.values(error.errors).map(v => v.message).join(', ') });
    res.status(500).json({ success: false, message: 'Server Error: Unable to create product', error: error.message });
  }
};

exports.updateProduct = async (req, res) => {
  try {
    const product = await Product.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    res.status(200).json({ success: true, data: product });
  } catch (error) { res.status(400).json({ success: false, message: 'Error updating product', error: error.message }); }
};

exports.deleteProduct = async (req, res) => {
  try {
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    res.status(200).json({ success: true, message: 'Product deleted successfully' });
  } catch (error) { res.status(500).json({ success: false, message: 'Server Error: Unable to delete product', error: error.message }); }
};

exports.renderProductsPage = async (req, res) => {
  try {
    const rawData = await fs.readFile(productsFilePath, 'utf-8');
    const parsed = JSON.parse(rawData);
    const allProducts = Array.isArray(parsed) ? parsed : parsed.products || [];
    const pageSize = 12;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const sort = ['name-asc', 'name-desc', 'price-asc', 'price-desc'].includes(req.query.sort) ? req.query.sort : 'name-asc';
    const searchQuery = String(req.query.q || '').trim();
    const category = String(req.query.category || '');
    const brand = String(req.query.brand || '');
    const minPrice = req.query.minPrice === undefined || req.query.minPrice === '' ? null : Number(req.query.minPrice);
    const maxPrice = req.query.maxPrice === undefined || req.query.maxPrice === '' ? null : Number(req.query.maxPrice);
    let filtered = allProducts.filter(product => {
      const price = Number(product.discount_price_usd ?? product.price_usd ?? 0);
      const searchable = [product.name, product.brand, product.category, product.description, ...(product.tags || [])].join(' ').toLowerCase();
      return (!searchQuery || searchable.includes(searchQuery.toLowerCase()))
        && (!category || product.category === category)
        && (!brand || product.brand === brand)
        && (minPrice === null || !Number.isFinite(minPrice) || price >= minPrice)
        && (maxPrice === null || !Number.isFinite(maxPrice) || price <= maxPrice);
    });
    filtered.sort((a, b) => {
      if (sort === 'name-desc') return String(b.name).localeCompare(String(a.name));
      if (sort === 'price-asc') return Number(a.discount_price_usd ?? a.price_usd) - Number(b.discount_price_usd ?? b.price_usd);
      if (sort === 'price-desc') return Number(b.discount_price_usd ?? b.price_usd) - Number(a.discount_price_usd ?? a.price_usd);
      return String(a.name).localeCompare(String(b.name));
    });
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const safePage = Math.min(page, totalPages);
    const products = filtered.slice((safePage - 1) * pageSize, safePage * pageSize).map(product => ({
      ...product,
      displayPrice: money(product.discount_price_usd ?? product.price_usd),
      cardImage: imageFor(product),
      canBuy: catalog.canBuy(product)
    }));
    const categories = [...new Set(allProducts.map(p => p.category).filter(Boolean))].sort();
    const brands = [...new Set(allProducts.map(p => p.brand).filter(Boolean))].sort();
    const query = new URLSearchParams({ sort, ...(searchQuery && { q: searchQuery }), ...(category && { category }), ...(brand && { brand }), ...(req.query.minPrice && { minPrice: req.query.minPrice }), ...(req.query.maxPrice && { maxPrice: req.query.maxPrice }) });
    res.render('product', {
      products, categories, brands, selectedCategory: category, selectedBrand: brand, selectedSort: sort,
      minPrice: req.query.minPrice || '', maxPrice: req.query.maxPrice || '', searchQuery, page: safePage, totalPages,
      pageNumbers: Array.from({ length: totalPages }, (_, i) => ({ number: i + 1, active: i + 1 === safePage, url: `/products?${query.toString()}&page=${i + 1}` })),
      previousUrl: safePage > 1 ? `/products?${query.toString()}&page=${safePage - 1}` : null,
      nextUrl: safePage < totalPages ? `/products?${query.toString()}&page=${safePage + 1}` : null,
      totalProducts: filtered.length,
      currentPageStyle: 'product.css', currentPageScript: 'product-search.js'
    });
  } catch (error) {
    res.status(500).send(`Unable to load products page: ${error.message}`);
  }
};
