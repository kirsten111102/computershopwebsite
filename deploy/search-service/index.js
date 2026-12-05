const http = require('http');
const fs = require('fs');
const path = require('path');
const PORT = Number(process.env.PORT || 3100);
const ES = process.env.ELASTICSEARCH_URL || 'http://elasticsearch:9200';
const INDEX = 'techhaven-products-v2';
const localProductsFile = path.join(__dirname, 'data', 'products.json');
const productsFile = fs.existsSync(localProductsFile) ? localProductsFile : path.join(__dirname, '..', '..', 'data', 'products.json');
const products = (JSON.parse(fs.readFileSync(productsFile, 'utf8')).products || []);

async function esRequest(url, options = {}) {
  const response = await fetch(`${ES}${url}`, options);
  if (!response.ok && response.status !== 404) throw new Error(`Elasticsearch ${response.status}: ${await response.text()}`);
  return response;
}

async function initializeIndex() {
  const exists = await esRequest(`/${INDEX}`);
  if (exists.status === 404) {
    await esRequest(`/${INDEX}`, {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mappings: { properties: {
        productId: { type: 'keyword' }, name: { type: 'text', fields: { keyword: { type: 'keyword' } } }, brand: { type: 'text', fields: { keyword: { type: 'keyword' } } },
        category: { type: 'keyword' }, description: { type: 'text' }, tags: { type: 'keyword' },
        price: { type: 'double' }, rating: { type: 'float' }
      } } })
    });
    const bulk = products.flatMap(p => [
      JSON.stringify({ index: { _index: INDEX, _id: p.id } }),
      JSON.stringify({ productId: p.id, name: p.name, brand: p.brand, category: p.category,
        description: p.description, tags: p.tags || [], price: Number(p.discount_price_usd ?? p.price_usd ?? 0), rating: Number(p.rating || 0) })
    ]).join('\n') + '\n';
    await esRequest('/_bulk', { method: 'POST', headers: { 'content-type': 'application/x-ndjson' }, body: bulk });
    await esRequest(`/${INDEX}/_refresh`, { method: 'POST' });
    console.log(`Indexed ${products.length} products in Elasticsearch.`);
  }
}

const server = http.createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json; charset=utf-8');
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/health') return res.end(JSON.stringify({ ok: true, service: 'product-search' }));
    if (url.pathname !== '/api/search' || req.method !== 'GET') { res.statusCode = 404; return res.end(JSON.stringify({ message: 'Not found' })); }
    const q = (url.searchParams.get('q') || '').trim();
    const category = (url.searchParams.get('category') || '').trim();
    const brand = (url.searchParams.get('brand') || '').trim();
    const minRaw = url.searchParams.get('minPrice');
    const maxRaw = url.searchParams.get('maxPrice');
    const minPrice = minRaw === null || minRaw === '' ? null : Number(minRaw);
    const maxPrice = maxRaw === null || maxRaw === '' ? null : Number(maxRaw);
    const page = Math.max(1, Number(url.searchParams.get('page') || 1));
    const size = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || 12)));
    const sort = url.searchParams.get('sort') || 'name-asc';
    const filters = [];
    if (category) filters.push({ term: { category } });
    if (brand) filters.push({ term: { 'brand.keyword': brand } });
    if (minPrice !== null && Number.isFinite(minPrice)) filters.push({ range: { price: { gte: minPrice } } });
    if (maxPrice !== null && Number.isFinite(maxPrice)) filters.push({ range: { price: { lte: maxPrice } } });
    const query = q ? { bool: { must: [{ bool: { should: [
      { multi_match: { query: q, fields: ['name^4', 'brand^3', 'description'], fuzziness: 'AUTO' } },
      { match: { category: { query: q, boost: 2 } } },
      { match: { tags: { query: q } } }
    ], minimum_should_match: 1 } }], filter: filters } } : { bool: { filter: filters } };
    const sortOptions = {
      'name-asc': [{ 'name.keyword': 'asc' }], 'name-desc': [{ 'name.keyword': 'desc' }],
      'price-asc': [{ price: 'asc' }], 'price-desc': [{ price: 'desc' }]
    };
    const response = await esRequest(`/${INDEX}/_search`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ from: (page - 1) * size, size, query, sort: sortOptions[sort] || sortOptions['name-asc'] })
    });
    const payload = await response.json();
    const hits = payload.hits?.hits || [];
    res.end(JSON.stringify({ success: true, total: payload.hits?.total?.value || 0, data: hits.map(hit => ({ id: hit._id, ...hit._source, score: hit._score })) }));
  } catch (error) { res.statusCode = 503; res.end(JSON.stringify({ success: false, message: 'Search service unavailable', error: error.message })); }
});

(async function start() {
  let ready = false;
  for (let attempt = 0; attempt < 30 && !ready; attempt++) {
    try { await initializeIndex(); ready = true; }
    catch (error) { console.log(`Waiting for Elasticsearch (${attempt + 1}/30): ${error.message}`); await new Promise(r => setTimeout(r, 3000)); }
  }
  if (!ready) process.exit(1);
  server.listen(PORT, '0.0.0.0', () => console.log(`Search service listening on ${PORT}`));
})();
