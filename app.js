'use strict';

const API = 'https://dummyjson.com';

const state = {
  products: [],
  categories: [],
  skip: 0,
  limit: 10,
  total: 0,
  mode: 'all',
  searchQuery: '',
  category: '',
  sort: '',
  favorites: [],
  localProducts: [],
};

const el = {
  products: document.getElementById('products'),
  status: document.getElementById('status'),
  errorBox: document.getElementById('error-box'),
  errorText: document.getElementById('error-text'),
  retryBtn: document.getElementById('retry-btn'),
  loadMore: document.getElementById('load-more'),
  searchForm: document.getElementById('search-form'),
  searchInput: document.getElementById('search-input'),
  categorySelect: document.getElementById('category-select'),
  sortSelect: document.getElementById('sort-select'),
  favOnly: document.getElementById('fav-only'),
  resetBtn: document.getElementById('reset-btn'),
  addForm: document.getElementById('add-form'),
  addTitle: document.getElementById('add-title'),
  addPrice: document.getElementById('add-price'),
  addCategory: document.getElementById('add-category'),
  addDescription: document.getElementById('add-description'),
  addSubmit: document.getElementById('add-submit'),
  modalOverlay: document.getElementById('modal-overlay'),
  modalClose: document.getElementById('modal-close'),
  modalContent: document.getElementById('modal-content'),
};

async function apiFetch(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

async function fetchProducts(limit, skip) {
  return apiFetch(`${API}/products?limit=${limit}&skip=${skip}`);
}

async function fetchCategories() {
  return apiFetch(`${API}/products/category-list`);
}

async function searchProducts(query) {
  return apiFetch(`${API}/products/search?q=${encodeURIComponent(query)}`);
}

async function fetchByCategory(category) {
  return apiFetch(`${API}/products/category/${encodeURIComponent(category)}`);
}

async function fetchProductById(id) {
  return apiFetch(`${API}/products/${id}`);
}

async function postProduct(payload) {
  return apiFetch(`${API}/products/add`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

const LS_FAVORITES = 'catalog:favorites';
const LS_LOCAL = 'catalog:localProducts';

function loadFavorites() {
  try {
    const raw = localStorage.getItem(LS_FAVORITES);
    state.favorites = raw ? JSON.parse(raw) : [];
  } catch {
    state.favorites = [];
  }
}

function saveFavorites() {
  localStorage.setItem(LS_FAVORITES, JSON.stringify(state.favorites));
}

function loadLocalProducts() {
  try {
    const raw = localStorage.getItem(LS_LOCAL);
    state.localProducts = raw ? JSON.parse(raw) : [];
  } catch {
    state.localProducts = [];
  }
}

function saveLocalProducts() {
  localStorage.setItem(LS_LOCAL, JSON.stringify(state.localProducts));
}

function isFavorite(id) {
  return state.favorites.some((p) => String(p.id) === String(id));
}

function toggleFavorite(product) {
  if (isFavorite(product.id)) {
    state.favorites = state.favorites.filter((p) => String(p.id) !== String(product.id));
  } else {
    state.favorites.push(product);
  }
  saveFavorites();
}

function debounce(fn, delay) {
  let timer = null;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}

function showStatus(text) {
  el.status.hidden = false;
  el.status.textContent = text;
}

function hideStatus() {
  el.status.hidden = true;
  el.status.textContent = '';
}

function showError(message, retryHandler) {
  hideStatus();
  el.errorBox.hidden = false;
  el.errorText.textContent = message;
  el.retryBtn.onclick = retryHandler;
}

function hideError() {
  el.errorBox.hidden = true;
  el.errorText.textContent = '';
  el.retryBtn.onclick = null;
}

function buildCard(product) {
  const card = document.createElement('div');
  card.className = 'card';
  card.dataset.id = String(product.id);

  if (product.thumbnail) {
    const img = document.createElement('img');
    img.src = product.thumbnail;
    img.alt = product.title || '';
    img.loading = 'lazy';
    card.appendChild(img);
  }

  const title = document.createElement('h3');
  title.textContent = product.title || 'Без названия';
  card.appendChild(title);

  const category = document.createElement('div');
  category.className = 'meta';
  category.textContent = product.category || '—';
  card.appendChild(category);

  const price = document.createElement('div');
  price.className = 'price';
  price.textContent = `Цена: ${product.price ?? '—'} $`;
  card.appendChild(price);

  const rating = document.createElement('div');
  rating.className = 'meta';
  const r = product.rating;
  rating.textContent = `Рейтинг: ${r === undefined || r === null ? '—' : r}`;
  card.appendChild(rating);

  const favBtn = document.createElement('button');
  favBtn.type = 'button';
  favBtn.className = 'fav-btn' + (isFavorite(product.id) ? ' active' : '');
  favBtn.dataset.action = 'fav';
  favBtn.dataset.id = String(product.id);
  favBtn.textContent = isFavorite(product.id) ? '★ В избранном' : '☆ В избранное';
  card.appendChild(favBtn);

  return card;
}

function renderProducts() {
  el.products.innerHTML = '';

  let list = state.products.slice();

  if (state.mode === 'favorites' || el.favOnly.checked) {
    list = state.favorites.slice();
  }

  if (state.sort) {
    const [field, dir] = state.sort.split('-');
    const sign = dir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      const av = field === 'price' ? Number(a.price) : Number(a.rating);
      const bv = field === 'price' ? Number(b.price) : Number(b.rating);
      return (av - bv) * sign;
    });
  }

  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'Ничего не найдено';
    el.products.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const product of list) {
    fragment.appendChild(buildCard(product));
  }
  el.products.appendChild(fragment);
}

function updateLoadMoreButton() {
  const showLoadMore =
    state.mode === 'all' &&
    !el.favOnly.checked &&
    state.products.length < state.total;
  el.loadMore.hidden = !showLoadMore;
}

async function loadInitial() {
  hideError();
  showStatus('Загрузка...');
  el.loadMore.hidden = true;
  try {
    const [data, categories] = await Promise.all([
      fetchProducts(state.limit, 0),
      fetchCategories(),
    ]);
    state.products = data.products || [];
    state.total = data.total ?? 0;
    state.skip = state.limit;
    state.mode = 'all';

    state.categories = Array.isArray(categories) ? categories : [];
    renderCategoryOptions();

    renderProducts();
    hideStatus();
    updateLoadMoreButton();
  } catch (err) {
    showError(`Не удалось загрузить товары: ${err.message}`, loadInitial);
  }
}

async function loadMore() {
  hideError();
  el.loadMore.disabled = true;
  showStatus('Загрузка...');
  try {
    const data = await fetchProducts(state.limit, state.skip);
    state.products = state.products.concat(data.products || []);
    state.total = data.total ?? state.total;
    state.skip += state.limit;
    renderProducts();
    hideStatus();
    updateLoadMoreButton();
  } catch (err) {
    showError(`Не удалось загрузить ещё: ${err.message}`, loadMore);
  } finally {
    el.loadMore.disabled = false;
  }
}

async function runSearch() {
  const q = el.searchInput.value.trim();
  if (!q) {
    state.searchQuery = '';
    await loadInitial();
    return;
  }

  state.category = '';
  el.categorySelect.value = '';

  hideError();
  showStatus('Загрузка...');
  el.loadMore.hidden = true;
  state.mode = 'search';
  state.searchQuery = q;

  try {
    const data = await searchProducts(q);
    state.products = data.products || [];
    state.total = data.total ?? 0;
    renderProducts();
    hideStatus();
  } catch (err) {
    showError(`Ошибка поиска: ${err.message}`, runSearch);
  }
}

async function runCategoryFilter(category) {
  if (!category) {
    state.category = '';
    await loadInitial();
    return;
  }

  state.searchQuery = '';
  el.searchInput.value = '';

  hideError();
  showStatus('Загрузка...');
  el.loadMore.hidden = true;
  state.mode = 'category';
  state.category = category;

  try {
    const data = await fetchByCategory(category);
    state.products = data.products || [];
    state.total = data.total ?? 0;
    renderProducts();
    hideStatus();
  } catch (err) {
    showError(`Ошибка фильтра: ${err.message}`, () => runCategoryFilter(category));
  }
}

function renderCategoryOptions() {
  el.categorySelect.innerHTML = '';
  const allOption = document.createElement('option');
  allOption.value = '';
  allOption.textContent = 'Все';
  el.categorySelect.appendChild(allOption);

  el.addCategory.innerHTML = '';
  const emptyOption = document.createElement('option');
  emptyOption.value = '';
  emptyOption.textContent = '';
  el.addCategory.appendChild(emptyOption);

  for (const category of state.categories) {
    const opt1 = document.createElement('option');
    opt1.value = category;
    opt1.textContent = category;
    el.categorySelect.appendChild(opt1);

    const opt2 = document.createElement('option');
    opt2.value = category;
    opt2.textContent = category;
    el.addCategory.appendChild(opt2);
  }
}

function resetFilters() {
  el.searchInput.value = '';
  el.categorySelect.value = '';
  el.sortSelect.value = '';
  el.favOnly.checked = false;
  state.searchQuery = '';
  state.category = '';
  state.sort = '';
  state.mode = 'all';
  loadInitial();
}

function openModal() {
  el.modalOverlay.hidden = false;
  document.addEventListener('keydown', onModalKeydown);
}

function closeModal() {
  el.modalOverlay.hidden = true;
  el.modalContent.innerHTML = '';
  document.removeEventListener('keydown', onModalKeydown);
}

function onModalKeydown(event) {
  if (event.key === 'Escape') {
    closeModal();
  }
}

function buildModalContent(product) {
  el.modalContent.innerHTML = '';

  if (product.thumbnail) {
    const img = document.createElement('img');
    img.src = product.thumbnail;
    img.alt = product.title || '';
    el.modalContent.appendChild(img);
  }

  const title = document.createElement('h2');
  title.textContent = product.title || 'Без названия';
  el.modalContent.appendChild(title);

  const dl = document.createElement('dl');

  const rows = [
    ['Описание', product.description || '—'],
    ['Бренд', product.brand || '—'],
    ['Остаток', product.stock ?? '—'],
    ['Цена', `${product.price ?? '—'} $`],
    ['Рейтинг', product.rating ?? '—'],
  ];

  for (const [label, value] of rows) {
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = String(value);
    dl.appendChild(dt);
    dl.appendChild(dd);
  }

  el.modalContent.appendChild(dl);
}

async function openProductModal(id) {
  const local = state.localProducts.find((p) => String(p.id) === String(id));
  if (local) {
    buildModalContent(local);
    openModal();
    return;
  }

  el.modalContent.innerHTML = '';
  const loading = document.createElement('p');
  loading.textContent = 'Загрузка...';
  el.modalContent.appendChild(loading);
  openModal();

  try {
    const product = await fetchProductById(id);
    buildModalContent(product);
  } catch (err) {
    el.modalContent.innerHTML = '';
    const error = document.createElement('p');
    error.textContent = `Не удалось загрузить товар: ${err.message}`;
    el.modalContent.appendChild(error);
  }
}

function setFieldError(fieldId, message) {
  const errorEl = document.querySelector(`[data-error-for="${fieldId}"]`);
  const input = document.getElementById(fieldId);
  if (errorEl) errorEl.textContent = message || '';
  if (input) input.classList.toggle('invalid', Boolean(message));
}

function clearFormErrors() {
  setFieldError('add-title', '');
  setFieldError('add-price', '');
  setFieldError('add-description', '');
}

function validateAddForm() {
  let valid = true;
  const title = el.addTitle.value.trim();
  const price = Number(el.addPrice.value);
  const description = el.addDescription.value.trim();

  if (title.length < 3) {
    setFieldError('add-title', 'Название должно быть не короче 3 символов');
    valid = false;
  } else {
    setFieldError('add-title', '');
  }

  if (!(price > 0)) {
    setFieldError('add-price', 'Цена должна быть больше 0');
    valid = false;
  } else {
    setFieldError('add-price', '');
  }

  if (description.length < 10) {
    setFieldError('add-description', 'Описание должно быть не короче 10 символов');
    valid = false;
  } else {
    setFieldError('add-description', '');
  }

  return valid;
}

async function handleAddSubmit(event) {
  event.preventDefault();
  if (!validateAddForm()) return;

  const payload = {
    title: el.addTitle.value.trim(),
    price: Number(el.addPrice.value),
    category: el.addCategory.value,
    description: el.addDescription.value.trim(),
  };

  el.addSubmit.disabled = true;
  el.addSubmit.textContent = 'Отправка...';

  try {
    const created = await postProduct(payload);

    const localProduct = {
      ...payload,
      ...created,
      id: Date.now(),
      thumbnail: created.thumbnail || '',
      rating: created.rating ?? null,
      stock: created.stock ?? null,
      brand: created.brand || '',
    };

    state.localProducts.unshift(localProduct);
    saveLocalProducts();

    state.products.unshift(localProduct);
    renderProducts();

    el.addForm.reset();
    clearFormErrors();
  } catch (err) {
    showError(`Не удалось добавить товар: ${err.message}`, () => {
      hideError();
    });
  } finally {
    el.addSubmit.disabled = false;
    el.addSubmit.textContent = 'Добавить товар';
  }
}

function onProductsClick(event) {
  const favBtn = event.target.closest('[data-action="fav"]');
  if (favBtn) {
    event.stopPropagation();
    const id = favBtn.dataset.id;
    const product = state.products.find((p) => String(p.id) === String(id))
      || state.favorites.find((p) => String(p.id) === String(id));
    if (product) {
      toggleFavorite(product);
      renderProducts();
    }
    return;
  }

  const card = event.target.closest('.card');
  if (card && card.dataset.id) {
    openProductModal(card.dataset.id);
  }
}

function initEvents() {
  el.products.addEventListener('click', onProductsClick);
  el.loadMore.addEventListener('click', loadMore);
  el.retryBtn.addEventListener('click', loadInitial);
  el.resetBtn.addEventListener('click', resetFilters);

  el.sortSelect.addEventListener('change', () => {
    state.sort = el.sortSelect.value;
    renderProducts();
  });

  el.favOnly.addEventListener('change', () => {
    renderProducts();
    updateLoadMoreButton();
  });

  const debouncedSearch = debounce(runSearch, 400);
  el.searchInput.addEventListener('input', debouncedSearch);
  el.searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    runSearch();
  });

  el.categorySelect.addEventListener('change', () => {
    runCategoryFilter(el.categorySelect.value);
  });

  el.addForm.addEventListener('submit', handleAddSubmit);

  el.modalClose.addEventListener('click', closeModal);
  el.modalOverlay.addEventListener('click', (e) => {
    if (e.target === el.modalOverlay) closeModal();
  });
}

async function init() {
  loadFavorites();
  loadLocalProducts();
  initEvents();
  await loadInitial();
}

document.addEventListener('DOMContentLoaded', init);