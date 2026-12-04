/**
 * public/assets/js/admin/stock.js — /admin/stock สต็อกราย SKU ทั้งร้าน (Phase 8.4)
 *   GET /api/v1/admin/stock?stock=low|out|all&q=&page=   (ค่าเริ่มต้น low · เรียงพร้อมขายน้อยสุดก่อน)
 *   เติม / ปรับยอด / ประวัติ / ตั้งค่า ต่อแถว ผ่าน stock-ui.js
 */

import { api } from '../core/api.js';
import { h, qs, qsa, render, formatNumber } from '../core/dom.js';
import { toast } from '../core/ui.js';
import { initAdmin, loadFailed, tableMessage, pager, handleApiError } from './shell.js';
import { restockDialog, adjustDialog, variantDialog, movementsDialog } from './stock-ui.js';

const form = qs('[data-st-filter]');
let stock = 'low';
let page = 1;

function readUrl() {
  const p = new URLSearchParams(window.location.search);
  stock = ['low', 'out', 'all'].includes(p.get('stock')) ? p.get('stock') : 'low';
  form.elements.q.value = p.get('q') || '';
  page = Math.max(1, Number(p.get('page')) || 1);
  for (const a of qsa('[data-st-tabs] a')) {
    if (new URL(a.href).searchParams.get('stock') === stock) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}
function go(p = 1) {
  page = p;
  const q = form.elements.q.value.trim();
  history.pushState(null, '', `?${new URLSearchParams({ stock, ...(q ? { q } : {}), ...(p > 1 ? { page: p } : {}) })}`);
  load();
}

async function after(promise, message) {
  try { if (await promise) { toast({ type: 'success', title: message }); await load(); } } catch (error) {
    if (!handleApiError(error)) toast({ type: 'error', title: 'ทำรายการไม่สำเร็จ', message: error.message });
  }
}

function row(v) {
  const b = (text, fn) => h('button', { class: 'ed-link', type: 'button', on: { click: fn } }, text);
  return h('tr', { class: v.isActive ? null : 'is-off' },
    h('td', {}, h('a', { class: 'ed-link', href: `/admin/product?${new URLSearchParams({ id: v.productId })}` }, v.product),
      v.productStatus !== 'active' ? h('small', { class: 'adm-muted' }, ` (${v.productStatus === 'draft' ? 'ฉบับร่าง' : 'เก็บเข้าคลัง'})`) : null,
      h('br'), h('small', { class: 'adm-muted' }, v.sku)),
    h('td', {}, `${v.color} · ${v.size}`, v.isActive ? null : h('small', { class: 'adm-muted' }, ' (ปิดขาย)')),
    h('td', { class: 'is-num' }, formatNumber(v.onHand)),
    h('td', { class: 'is-num' }, formatNumber(v.reserved)),
    h('td', { class: ['is-num', v.available <= 0 ? 'adm-danger' : v.available <= v.threshold ? 'adm-warn' : null] },
      v.available <= 0 ? 'หมด' : formatNumber(v.available), h('br'), h('small', { class: 'adm-muted' }, `เตือนที่ ${formatNumber(v.threshold)}`)),
    h('td', {}, h('div', { class: 'adm-row-actions' },
      b('เติม', () => after(restockDialog(v), `เติมสต็อก ${v.sku} แล้ว`)),
      b('ปรับยอด', () => after(adjustDialog(v), `ปรับยอด ${v.sku} แล้ว`)),
      b('ประวัติ', () => movementsDialog(v)),
      b('ตั้งค่า', () => after(variantDialog(v), `บันทึก ${v.sku} แล้ว`)))));
}

async function load() {
  const tbody = qs('[data-st-rows]');
  tbody.setAttribute('aria-busy', 'true');
  try {
    const q = form.elements.q.value.trim();
    const { data, meta } = await api.get('/api/v1/admin/stock', { query: { stock, ...(q ? { q } : {}), page, limit: 50 } });
    qs('[data-st-count]').textContent = `พบ ${formatNumber(meta.total)} SKU`;
    if (!data.length) tableMessage(tbody, stock === 'all' ? 'ไม่พบ SKU' : 'ไม่มี SKU ที่ใกล้หมด/หมดตามเงื่อนไขนี้');
    else render(tbody, data.map(row));
    pager(qs('[data-st-pager]'), meta, go);
  } catch (error) { loadFailed(tbody, error, load); } finally { tbody.removeAttribute('aria-busy'); }
}

if (await initAdmin('stock')) {
  readUrl();
  form.addEventListener('submit', (e) => { e.preventDefault(); go(1); });
  window.addEventListener('popstate', () => { readUrl(); load(); });
  load();
}
