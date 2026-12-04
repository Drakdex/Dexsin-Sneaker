/**
 * public/assets/js/pages/shop.js — หน้ารายการสินค้า /shop (Phase 5)
 *   - ตัวกรองสร้างจาก GET /api/v1/catalog/filters (แบรนด์ หมวด รุ่น ราคา ไซซ์ สี สถานะ)
 *   - ผลลัพธ์จาก GET /api/v1/products — ทุกการเปลี่ยนตัวกรองอัปเดต URL (แชร์ลิงก์/กด Back ได้)
 *   - ยกเลิกคำขอเก่าเมื่อมีคำขอใหม่ (AbortController) กันผลลัพธ์สลับกัน
 */

import { api, ApiError } from '../core/api.js';
import { h, qs, qsa, render, debounce, formatNumber } from '../core/dom.js';
import { initEditorial, initTilt3d } from '../core/editorial-motion.js';
import { initSpotlight } from '../core/aura.js';
import { skeletonCards } from '../core/ui.js';
import { setFieldError } from '../core/forms.js';
import { initSite } from '../core/site.js';
import { productCard, COLOR_FAMILIES, SORT_LABELS, errorState, categoryArt, placeholderTag } from '../core/catalog-ui.js';
import {
  parseFilters, toSearch, toApiQuery, toggleValue, removeFilter, activeFilters, pageWindow, emptyFilters, FLAGS, SORTS,
} from './shop-logic.js';

initSite();
initEditorial();

const FLAG_LABELS = {
  in_stock: 'เฉพาะที่มีสินค้า', on_sale: 'กำลังลดราคา', best_seller: 'สินค้าขายดี', new_arrival: 'สินค้ามาใหม่', featured: 'รองเท้าแนะนำ',
};

const els = {
  form: qs('[data-filter-form]'),
  facets: qs('[data-facets]'),
  q: qs('#f-q'),
  sort: qs('[data-sort]'),
  grid: qs('[data-grid]'),
  chips: qs('[data-chips]'),
  count: qs('[data-shop-count]'),
  title: qs('[data-shop-title]'),
  cat: qs('[data-shop-cat]'),
  pagination: qs('[data-pagination]'),
  filterCount: qs('[data-filter-count]'),
  panel: qs('[data-filters]'),
  openBtn: qs('[data-filters-open]'),
};

const state = {
  filters: parseFilters(window.location.search),
  facets: null,
  labels: { category: {}, brand: {}, color: {}, flag: FLAG_LABELS },
  categories: {}, // 8.8 slug → หมวด (ชื่อ คำอธิบาย รูป)
  controller: null,
  total: null,
};
for (const [k, v] of Object.entries(COLOR_FAMILIES)) state.labels.color[k] = v.label;

// ---------------------------------------------------------------- facets (ตัวกรอง)
function checkGroup(name, legend, options, { className = '' } = {}) {
  if (!options.length) return null;
  return h('fieldset', { class: ['shop__group', className] },
    h('legend', { class: 'shop__legend' }, legend),
    h('div', { class: 'shop__options' }, options.map((o) => h('label', { class: 'ed-check shop__check' },
      h('input', { type: 'checkbox', name, value: o.value, dataset: { group: name } }),
      h('span', {}, o.label),
      o.count !== undefined ? h('small', { class: 'shop__n' }, formatNumber(o.count)) : null))));
}

function buildFacets(f) {
  const sizeGroup = h('fieldset', { class: 'shop__group' },
    h('legend', { class: 'shop__legend' }, 'ไซซ์ (EU) ที่พร้อมขาย'),
    h('div', { class: 'shop__sizes' }, f.sizes.map((s) => {
      const id = `f-size-${String(s.eu).replace('.', '-')}`;
      return h('span', { class: 'ed-size shop__size' },
        h('input', { type: 'checkbox', id, name: 'size', value: String(s.eu), dataset: { group: 'size' } }),
        h('label', { for: id, title: `US ${s.us} · UK ${s.uk} · ${s.cm} ซม.` }, String(s.eu)));
    })));

  const colorGroup = h('fieldset', { class: 'shop__group' },
    h('legend', { class: 'shop__legend' }, 'สี'),
    h('div', { class: 'shop__colors' }, f.colors.map((c) => {
      const id = `f-color-${c.family}`;
      const meta = COLOR_FAMILIES[c.family] || { label: c.family, hex: '#777' };
      return h('span', { class: 'shop__color' },
        h('input', { type: 'checkbox', id, name: 'color', value: c.family, dataset: { group: 'color' } }),
        h('label', { for: id, title: `${meta.label} (${c.productCount} รุ่น)` },
          h('i', { style: { '--swatch': meta.hex }, 'aria-hidden': 'true' }),
          h('span', {}, meta.label)));
    })));

  const modelSelect = h('select', { class: 'ed-select', id: 'f-model', name: 'model' });
  const priceGroup = h('fieldset', { class: 'shop__group' },
    h('legend', { class: 'shop__legend' }, 'ช่วงราคา (บาท)'),
    h('div', { class: 'shop__price' },
      h('div', { class: 'ed-field' },
        h('label', { class: 'ed-sr', for: 'f-min' }, 'ราคาต่ำสุด'),
        h('input', { class: 'ed-input', id: 'f-min', name: 'min_price', type: 'number', inputmode: 'numeric', min: '0', max: '99999999', step: '1', placeholder: f.price.min !== null ? `ต่ำสุด ${formatNumber(Math.floor(f.price.min))}` : 'ต่ำสุด' })),
      h('span', { 'aria-hidden': 'true' }, '–'),
      h('div', { class: 'ed-field' },
        h('label', { class: 'ed-sr', for: 'f-max' }, 'ราคาสูงสุด'),
        h('input', { class: 'ed-input', id: 'f-max', name: 'max_price', type: 'number', inputmode: 'numeric', min: '0', max: '99999999', step: '1', placeholder: f.price.max !== null ? `สูงสุด ${formatNumber(Math.ceil(f.price.max))}` : 'สูงสุด', 'aria-describedby': 'f-max-error' }))),
    h('p', { class: 'ed-error', id: 'f-max-error' }));

  render(els.facets,
    checkGroup('flag', 'สถานะสินค้า', FLAGS.map((k) => ({ value: k, label: FLAG_LABELS[k] }))),
    checkGroup('category', 'หมวดหมู่', f.categories.map((c) => ({ value: c.slug, label: c.name, count: c.productCount }))),
    checkGroup('brand', 'แบรนด์', f.brands.map((b) => ({ value: b.slug, label: b.name, count: b.productCount }))),
    h('div', { class: 'ed-field shop__group' }, h('label', { class: 'shop__legend', for: 'f-model' }, 'รุ่น'), modelSelect),
    priceGroup,
    sizeGroup,
    colorGroup);
  els.form.removeAttribute('aria-busy');
}

/** ตัวเลือกรุ่น: ถ้าเลือกแบรนด์ไว้ แสดงเฉพาะรุ่นของแบรนด์นั้น */
function renderModelOptions() {
  const select = qs('#f-model');
  if (!select || !state.facets) return;
  const brands = state.filters.brand;
  const models = state.facets.models.filter((m) => !brands.length || brands.includes(m.brand.slug));
  const groups = new Map();
  for (const m of models) {
    if (!groups.has(m.brand.name)) groups.set(m.brand.name, []);
    groups.get(m.brand.name).push(m);
  }
  render(select,
    h('option', { value: '' }, 'ทุกรุ่น'),
    [...groups].map(([brand, list]) => h('optgroup', { label: brand }, list.map((m) => h('option', { value: m.model }, m.model)))));
  if (state.filters.model && !models.some((m) => m.model === state.filters.model)) {
    select.append(h('option', { value: state.filters.model }, state.filters.model));
  }
  select.value = state.filters.model;
}

/** ตั้งค่าฟอร์มให้ตรงกับ state.filters (ใช้ตอนโหลดหน้าและกด Back) */
function syncForm() {
  const f = state.filters;
  els.q.value = f.q;
  els.sort.value = f.sort;
  for (const input of qsa('input[data-group]', els.form)) {
    const group = input.dataset.group;
    if (group === 'flag') input.checked = !!f[input.value];
    else if (group === 'size') input.checked = f.size.includes(Number(input.value));
    else input.checked = (f[group] || []).includes(input.value);
  }
  const min = qs('#f-min');
  const max = qs('#f-max');
  if (min) { min.value = f.min_price ?? ''; setFieldError(min, ''); }
  if (max) { max.value = f.max_price ?? ''; setFieldError(max, ''); }
  renderModelOptions();
}

// ---------------------------------------------------------------- update + URL
function update(next, { push = true, scroll = false } = {}) {
  state.filters = next;
  const search = toSearch(next);
  if (push) history.pushState(null, '', search ? `/shop?${search}` : '/shop');
  syncForm();
  loadProducts();
  if (scroll) qs('.shop__results').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function onFormChange(event) {
  const t = event.target;
  const f = { ...state.filters, page: 1 };
  if (t.dataset.group === 'flag') f[t.value] = t.checked;
  else if (t.dataset.group === 'size') f.size = toggleValue(f.size, Number(t.value), t.checked).sort((a, b) => a - b);
  else if (t.dataset.group) {
    f[t.dataset.group] = toggleValue(f[t.dataset.group], t.value, t.checked);
    if (t.dataset.group === 'brand' && f.model) {
      const ok = state.facets.models.some((m) => m.model === f.model && (!f.brand.length || f.brand.includes(m.brand.slug)));
      if (!ok) f.model = '';
    }
  } else if (t.name === 'model') f.model = t.value;
  else if (t.name === 'min_price' || t.name === 'max_price') {
    if (!applyPrice(f)) return;
  } else return;
  update(f);
}

/** ตรวจช่วงราคา: ตัวเลข ≥ 0 และต่ำสุด ≤ สูงสุด */
function applyPrice(f) {
  const min = qs('#f-min');
  const max = qs('#f-max');
  const read = (input) => {
    const s = input.value.trim();
    if (s === '') return { ok: true, value: undefined };
    if (!/^\d{1,8}$/.test(s)) return { ok: false };
    return { ok: true, value: Number(s) };
  };
  const a = read(min);
  const b = read(max);
  setFieldError(max, '');
  if (!a.ok || !b.ok) { setFieldError(max, 'กรอกราคาเป็นจำนวนเต็มบาท ไม่ติดลบ'); return false; }
  if (a.value !== undefined && b.value !== undefined && a.value > b.value) {
    setFieldError(max, 'ราคาสูงสุดต้องไม่น้อยกว่าราคาต่ำสุด');
    return false;
  }
  f.min_price = a.value;
  f.max_price = b.value;
  return true;
}

// ---------------------------------------------------------------- results
function titleFor(f) {
  if (f.q) return `ผลการค้นหา “${f.q}”`;
  if (f.category.length === 1 && state.labels.category[f.category[0]]) return state.labels.category[f.category[0]];
  if (f.brand.length === 1 && state.labels.brand[f.brand[0]]) return `รองเท้า ${state.labels.brand[f.brand[0]]}`;
  if (f.new_arrival) return 'สินค้ามาใหม่';
  if (f.best_seller) return 'สินค้าขายดี';
  if (f.on_sale) return 'สินค้าลดราคา';
  return 'สินค้าทั้งหมด';
}

/** 8.8 เลือกหมวดเดียว → หัวหมวดพร้อมรูปจริง (ไม่มีรูป = ภาพวาดแทน + ป้าย "ภาพตัวอย่าง") */
function renderCategoryHead(f) {
  const c = f.category.length === 1 && !f.q ? state.categories[f.category[0]] : null;
  if (!c) { els.cat.hidden = true; render(els.cat); return; }
  const art = categoryArt(c, { alt: `หมวด ${c.name}`, eager: true });
  render(els.cat,
    h('div', { class: ['shop__cat-art', art.isPlaceholder ? 'is-placeholder' : null] }, art.node, art.isPlaceholder ? placeholderTag() : null),
    c.description ? h('figcaption', { class: 'ed-caption shop__cat-desc' }, c.description) : null);
  els.cat.hidden = false;
}

function renderChips() {
  const active = activeFilters(state.filters, state.labels);
  els.filterCount.textContent = active.length ? `(${active.length})` : '';
  if (!active.length) { els.chips.hidden = true; render(els.chips); return; }
  render(els.chips,
    active.map((a) => h('span', { class: 'ed-chip' }, a.label,
      h('button', { type: 'button', 'aria-label': `เอาตัวกรอง ${a.label} ออก`, on: { click: () => update(removeFilter(state.filters, a.key, a.value)) } }, '×'))),
    h('button', { type: 'button', class: 'ed-link shop__clear-inline', on: { click: clearAll } }, 'ล้างทั้งหมด'));
  els.chips.hidden = false;
}

function pageHref(page) {
  const s = toSearch({ ...state.filters, page });
  return s ? `/shop?${s}` : '/shop';
}

function renderPagination(meta) {
  if (meta.totalPages <= 1) { els.pagination.hidden = true; render(els.pagination); return; }
  const link = (page, label, attrs = {}) => h('a', {
    href: pageHref(page),
    ...attrs,
    on: { click: (e) => { e.preventDefault(); update({ ...state.filters, page }, { scroll: true }); } },
  }, label);
  render(els.pagination,
    meta.page > 1 ? link(meta.page - 1, '‹', { 'aria-label': 'หน้าก่อนหน้า' }) : h('span', { class: 'is-disabled', 'aria-hidden': 'true' }, '‹'),
    pageWindow(meta.page, meta.totalPages).map((n) => (n === '…'
      ? h('span', { 'aria-hidden': 'true' }, '…')
      : n === meta.page ? h('span', { 'aria-current': 'page' }, String(n)) : link(n, String(n), { 'aria-label': `หน้า ${n}` }))),
    meta.page < meta.totalPages ? link(meta.page + 1, '›', { 'aria-label': 'หน้าถัดไป' }) : h('span', { class: 'is-disabled', 'aria-hidden': 'true' }, '›'));
  els.pagination.hidden = false;
}

function clearAll() {
  update({ ...emptyFilters(), sort: state.filters.sort });
}

async function loadProducts() {
  if (state.controller) state.controller.abort();
  const controller = new AbortController();
  state.controller = controller;
  const f = state.filters;
  const title = titleFor(f);
  els.title.textContent = title;
  renderCategoryHead(f);
  document.title = `${title} — Dexsin Sneaker`;
  renderChips();
  els.grid.setAttribute('aria-busy', 'true');
  render(els.grid, skeletonCards(6));
  els.count.textContent = 'กำลังโหลดสินค้า…';

  try {
    const { data, meta } = await api.get('/api/v1/products', { query: toApiQuery(f), signal: controller.signal });
    if (controller !== state.controller) return;
    state.total = meta.total;
    els.grid.removeAttribute('aria-busy');
    if (meta.total > 0 && data.length === 0 && f.page > 1) {
      update({ ...f, page: meta.totalPages }, { push: false });
      history.replaceState(null, '', pageHref(meta.totalPages));
      return;
    }
    if (meta.total === 0) {
      els.count.textContent = 'ไม่พบสินค้า';
      render(els.grid, h('div', { class: 'ed-empty shop__empty' },
        h('h3', {}, 'ไม่พบสินค้าที่ตรงกับตัวกรอง'),
        h('p', {}, 'ลองเอาตัวกรองบางตัวออก หรือค้นหาด้วยคำที่สั้นลง'),
        h('button', { type: 'button', class: 'ed-btn ed-btn--line ed-btn--sm', on: { click: clearAll } }, 'ล้างตัวกรองทั้งหมด')));
      renderPagination(meta);
      qs('.shop__apply').textContent = 'ไม่พบสินค้า';
      return;
    }
    const from = (meta.page - 1) * meta.limit + 1;
    const to = from + data.length - 1;
    els.count.textContent = `${formatNumber(meta.total)} รุ่น${meta.totalPages > 1 ? ` · แสดง ${from}–${to}` : ''}`;
    qs('.shop__apply').textContent = `ดูผลลัพธ์ ${formatNumber(meta.total)} รุ่น`;
    render(els.grid, data.map((p) => productCard(p, { headingLevel: 3 })));
    initTilt3d(els.grid, { max: 6 });
    initSpotlight(els.grid);
    renderPagination(meta);
  } catch (error) {
    if (error instanceof ApiError && error.code === 'ABORTED') return;
    if (controller !== state.controller) return;
    els.grid.removeAttribute('aria-busy');
    els.count.textContent = '';
    render(els.grid, errorState(error, () => loadProducts()));
    els.pagination.hidden = true;
  }
}

// ---------------------------------------------------------------- mobile panel
function setPanel(open) {
  document.body.classList.toggle('is-filter-open', open);
  els.openBtn.setAttribute('aria-expanded', String(open));
  if (open) qs('.shop__filters-close').focus();
  else if (document.activeElement && els.panel.contains(document.activeElement)) els.openBtn.focus();
}

function initPanel() {
  els.openBtn.addEventListener('click', () => setPanel(true));
  qsa('[data-filters-close]').forEach((b) => b.addEventListener('click', () => setPanel(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('is-filter-open')) setPanel(false); });
  qs('[data-clear-filters]').addEventListener('click', clearAll);
}

// ---------------------------------------------------------------- init
async function init() {
  render(els.sort, SORTS.map((s) => h('option', { value: s }, SORT_LABELS[s])));
  els.sort.addEventListener('change', () => update({ ...state.filters, sort: els.sort.value, page: 1 }));
  els.form.addEventListener('change', onFormChange);
  els.form.addEventListener('submit', (e) => e.preventDefault());
  const searchNow = () => {
    const q = els.q.value.normalize('NFC').replace(/\s+/g, ' ').trim();
    if ([...q].length > 80) { setFieldError(els.q, 'คำค้นหายาวได้ไม่เกิน 80 ตัวอักษร'); return; }
    setFieldError(els.q, '');
    if (q !== state.filters.q) update({ ...state.filters, q, page: 1 });
  };
  els.q.addEventListener('input', debounce(searchNow, 450));
  els.q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); searchNow(); } });
  window.addEventListener('popstate', () => {
    state.filters = parseFilters(window.location.search);
    syncForm();
    loadProducts();
  });
  initPanel();

  // ตัวกรอง + สินค้าโหลดพร้อมกัน
  els.sort.value = state.filters.sort;
  els.q.value = state.filters.q;
  const facetsReady = api.get('/api/v1/catalog/filters').then(({ data }) => {
    state.facets = data;
    for (const c of data.categories) { state.labels.category[c.slug] = c.name; state.categories[c.slug] = c; }
    for (const b of data.brands) state.labels.brand[b.slug] = b.name;
    buildFacets(data);
    syncForm();
  }).catch((error) => {
    els.form.removeAttribute('aria-busy');
    render(els.facets, h('p', { class: 'ed-error', role: 'alert' }, `โหลดตัวกรองไม่สำเร็จ: ${error.message}`),
      h('button', { type: 'button', class: 'ed-btn ed-btn--line ed-btn--sm', on: { click: () => window.location.reload() } }, 'โหลดหน้าใหม่'));
  });
  // URL เดิมอาจมีค่าที่ถูกตัดทิ้ง → เขียน URL ที่สะอาดแทน
  const clean = toSearch(state.filters);
  if (clean !== window.location.search.replace(/^\?/, '')) history.replaceState(null, '', clean ? `/shop?${clean}` : '/shop');
  await loadProducts();
  await facetsReady;
  // ชื่อหัวข้อใช้ชื่อหมวด/แบรนด์ได้หลังโหลดตัวกรอง
  const title = titleFor(state.filters);
  els.title.textContent = title;
  renderCategoryHead(state.filters);
  document.title = `${title} — Dexsin Sneaker`;
  renderChips();
}

init();
