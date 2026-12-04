/**
 * public/assets/js/admin/products.js — /admin/products รายการสินค้า (Phase 8.4)
 *   GET /api/v1/admin/products?q=&brand_id=&category_id=&status=&stock=&page=   (ตัวกรองอยู่ใน URL)
 *   GET /api/v1/admin/products/options   ตัวเลือกแบรนด์/หมวดของตัวกรอง
 *   8.7 ปุ่มลบ / นำกลับต่อแถว → js/admin/product-delete.js
 */

import { api, ApiError } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { money } from '../core/commerce.js';
import { initAdmin, loadFailed, tableMessage, pager } from './shell.js';
import { deleteProduct, restoreProduct, deletedToast } from './product-delete.js';

export const PRODUCT_STATUS = { active: 'เปิดขาย', draft: 'ฉบับร่าง', archived: 'เก็บเข้าคลัง' };
const FIELDS = ['q', 'brand_id', 'category_id', 'status', 'stock'];
const form = qs('[data-pr-filter]');
let page = 1;

function readUrl() {
  const p = new URLSearchParams(window.location.search);
  for (const f of FIELDS) form.elements[f].value = p.get(f) || '';
  page = Math.max(1, Number(p.get('page')) || 1);
}
const filters = () => Object.fromEntries(FIELDS.map((f) => [f, form.elements[f].value.trim()]).filter(([, v]) => v));
function go(p = 1) {
  page = p;
  const q = new URLSearchParams({ ...filters(), ...(p > 1 ? { page: p } : {}) }).toString();
  history.pushState(null, '', q ? `?${q}` : window.location.pathname);
  load();
}

async function loadOptions() {
  try {
    const { data } = await api.get('/api/v1/admin/products/options');
    const fill = (sel, items) => {
      const current = new URLSearchParams(window.location.search).get(sel.name) || '';
      render(sel, h('option', { value: '' }, 'ทั้งหมด'),
        items.map((x) => h('option', { value: String(x.id), selected: String(x.id) === current }, `${x.name}${x.isActive ? '' : ' (ปิดใช้งาน)'}`)));
    };
    fill(form.elements.brand_id, data.brands);
    fill(form.elements.category_id, data.categories);
  } catch { /* ตัวกรองแบรนด์/หมวดใช้ไม่ได้ชั่วคราว รายการยังโหลดได้ */ }
}

function row(p) {
  const href = `/admin/product?${new URLSearchParams({ id: p.id })}`;
  const flags = [p.flags.featured ? 'แนะนำ' : null, p.flags.bestSeller ? 'ขายดี (ปักหมุด)' : null, p.flags.bookable ? null : 'ไม่เปิดจอง'].filter(Boolean);
  return h('tr', {},
    h('td', { class: 'adm-thumb' }, p.image
      ? h('img', { src: p.image.url, alt: '', loading: 'lazy', width: 64, height: 48 })
      : h('span', { class: 'adm-thumb__none' }, 'ไม่มีรูป')),
    h('td', {}, h('a', { class: 'ed-link', href }, p.name), h('br'),
      h('small', { class: 'adm-muted' }, `${p.brand} · ${p.category} · ${p.model}`),
      flags.length ? [h('br'), h('small', { class: 'adm-muted' }, flags.join(' · '))] : null),
    h('td', {}, h('span', { class: 'cx-status', dataset: { state: p.status === 'active' ? 'confirmed' : p.status === 'archived' ? 'cancelled' : 'pending' } }, PRODUCT_STATUS[p.status])),
    h('td', { class: 'is-num' }, p.price.sale !== null ? [money(p.price.sale), h('br'), h('small', { class: 'adm-muted' }, h('s', {}, money(p.price.base)))] : money(p.price.base)),
    h('td', {},
      `${formatNumber(p.available)} คู่ พร้อมขาย`, h('br'),
      h('small', { class: p.lowCount ? 'adm-warn' : 'adm-muted' }, `${p.colorCount} สี · ${p.variantCount} SKU${p.lowCount ? ` · ใกล้หมด/หมด ${p.lowCount}` : ''}`)),
    h('td', { class: 'adm-row-actions' }, p.status === 'archived'
      ? h('button', { class: 'ed-link', type: 'button', 'aria-label': `นำ ${p.name} กลับจากคลัง`, on: { click: async () => { if (await restoreProduct(p)) { load(); } } } }, 'นำกลับ')
      : h('button', { class: 'ed-link adm-danger', type: 'button', 'aria-label': `ลบ ${p.name}`, on: { click: async () => { const r = await deleteProduct(p.id); if (r) { deletedToast(r); load(); } } } }, 'ลบ')));
}

async function load() {
  const tbody = qs('[data-pr-rows]');
  tbody.setAttribute('aria-busy', 'true');
  try {
    const { data, meta } = await api.get('/api/v1/admin/products', { query: { ...filters(), page, limit: 20 } });
    qs('[data-pr-count]').textContent = `พบ ${formatNumber(meta.total)} รายการ`;
    if (!data.length) tableMessage(tbody, 'ไม่พบสินค้าตามเงื่อนไขนี้');
    else render(tbody, data.map(row));
    pager(qs('[data-pr-pager]'), meta, go);
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) { tableMessage(tbody, `ตัวกรองไม่ถูกต้อง: ${error.message}`); return; }
    loadFailed(tbody, error, load);
  } finally {
    tbody.removeAttribute('aria-busy');
  }
}

if (await initAdmin('products')) {
  readUrl();
  form.addEventListener('submit', (e) => { e.preventDefault(); go(1); });
  qs('[data-pr-reset]').addEventListener('click', () => { form.reset(); go(1); });
  window.addEventListener('popstate', () => { readUrl(); load(); });
  await loadOptions();
  load();
}
