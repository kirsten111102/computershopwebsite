(() => {
  const form = document.getElementById('catalogFilters');
  const input = document.getElementById('searchName');
  const results = document.getElementById('productSearchResults');
  const status = document.getElementById('searchStatus');
  const count = document.getElementById('catalogCount');
  const searchPagination = document.getElementById('searchPagination');
  const catalogPagination = document.getElementById('catalogPagination');
  if (!form || !input || !results) return;

  const controls = [...form.querySelectorAll('input, select')];
  const pageSize = 12;
  let timer;
  let currentPage = 1;
  let requestId = 0;
  let hasLiveResults = false;
  const money = value => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(value || 0));
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const imageFor = p => p.image || (String(p.category || '').toLowerCase().includes('laptop') ? '/image/products/asuslaptop.png' : String(p.category || '').toLowerCase().includes('keyboard') ? '/image/products/keyboard.png' : String(p.category || '').toLowerCase().includes('mouse') ? '/image/products/razor.png' : '/image/images.jpeg');
  const priceFor = p => p.price ?? p.discount_price_usd ?? p.price_usd ?? 0;

  function paramsFor(page) {
    const params = new URLSearchParams();
    controls.forEach(control => { if (control.value.trim()) params.set(control.name, control.value.trim()); });
    params.set('page', String(page));
    params.set('limit', String(pageSize));
    return params;
  }
  function render(products) {
    results.innerHTML = products.length ? products.map(p => `<article class="catalog-card"><div class="catalog-card-image"><img loading="lazy" src="${escapeHtml(imageFor(p))}" alt="${escapeHtml(p.name)}"></div><div class="catalog-card-body"><span class="product-category">${escapeHtml(p.category)}</span><h2>${escapeHtml(p.name)}</h2><p class="catalog-brand">${escapeHtml(p.brand)}</p><p class="catalog-description">${escapeHtml(p.description || '')}</p><strong class="catalog-price">${money(priceFor(p))}</strong><form class="add-to-cart-form" action="/cart/add" method="POST"><input type="hidden" name="productId" value="${escapeHtml(p.id || p.productId)}"><input type="hidden" name="returnTo" value="${escapeHtml(location.pathname + location.search)}"><button class="add-to-cart-btn" type="submit" ${p.in_stock === false || p.stock_quantity === 0 ? 'disabled' : ''}>${p.in_stock === false || p.stock_quantity === 0 ? 'Out of stock' : 'Add to cart'}</button></form></div></article>`).join('') : '<p class="empty-state">No products match these filters. Try changing your search.</p>';
  }
  function renderPages(total, page) {
    const pages = Math.ceil(total / pageSize);
    searchPagination.hidden = pages <= 1;
    searchPagination.innerHTML = Array.from({ length: pages }, (_, i) => `<button type="button" class="${i + 1 === page ? 'active' : ''}" data-page="${i + 1}" ${i + 1 === page ? 'aria-current="page"' : ''}>${i + 1}</button>`).join('');
  }
  async function search(page = 1) {
    const id = ++requestId;
    currentPage = page;
    status.textContent = 'Updating products…';
    const params = paramsFor(page);
    try {
      const response = await fetch(`/api/search?${params.toString()}`);
      if (!response.ok) throw new Error('The product search service is unavailable. Please try again.');
      const payload = await response.json();
      if (id !== requestId) return;
      render(payload.data || []);
      count.textContent = Number(payload.total || 0).toLocaleString();
      renderPages(Number(payload.total || 0), page);
      catalogPagination.hidden = true;
      searchPagination.hidden = Math.ceil(Number(payload.total || 0) / pageSize) <= 1;
      hasLiveResults = true;
      status.textContent = `${Number(payload.total || 0).toLocaleString()} matching product(s)`;
      const urlParams = new URLSearchParams(params);
      urlParams.delete('limit');
      history.replaceState({}, '', `/products?${urlParams.toString()}`);
    } catch (error) {
      if (id !== requestId) return;
      status.textContent = error.message;
    }
  }
  function scheduleSearch() {
    clearTimeout(timer);
    timer = setTimeout(() => search(1), input === document.activeElement ? 280 : 100);
  }
  controls.forEach(control => control.addEventListener(control === input ? 'input' : 'change', scheduleSearch));
  form.addEventListener('submit', event => { event.preventDefault(); clearTimeout(timer); search(1); });
  searchPagination.addEventListener('click', event => {
    const button = event.target.closest('button[data-page]');
    if (button) search(Number(button.dataset.page));
  });
  // The API powers the same combined filters as the server-rendered fallback.
  // Run once on load so homepage searches and direct filter URLs are applied immediately.
  search(1);
})();
