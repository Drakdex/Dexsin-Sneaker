/**
 * public/assets/js/admin/orders.js — /admin/orders รายการคำสั่งซื้อ (Phase 8.2)
 *   GET /api/v1/admin/orders?status=&payment_status=&q=&from=&to=&page=
 *   ตัวกรองอยู่ใน URL (แชร์ลิงก์/กดย้อนกลับได้) · ทางลัดสถานะด้านบน · คลิกเลขที่ → /admin/order?no=
 */

import { api, ApiError } from '../core/api.js';
import { h, qs, qsa, render, formatNumber } from '../core/dom.js';
import { applyServerErrors, setFieldError } from '../core/forms.js';
import { PAYMENT_METHOD, money, thaiDateTime } from '../core/commerce.js';
import { initAdmin, loadFailed, tableMessage, pager, orderBadge } from './shell.js';

const FIELDS = ['q', 'status', 'payment_status', 'from', 'to'];
const form = qs('[data-or-filter]');

function readUrl() {
  const p = new URLSearchParams(window.location.search);
  for (const f of FIELDS) form.elements[f].value = p.get(f) || '';
  return { page: Math.max(1, Number(p.get('page')) || 1) };
}

function filters(page = 1) {
  const out = {};
  for (const f of FIELDS) { const v = form.elements[f].value.trim(); if (v) out[f] = v; }
  if (page > 1) out.page = page;
  return out;
}

function markTab() {
  const current = new URLSearchParams(filters());
  current.delete('page');
  for (const a of qsa('[data-or-tabs] a')) {
    const target = new URLSearchParams(new URL(a.href).search);
    a.toggleAttribute('aria-current', target.toString() === current.toString());
    if (a.hasAttribute('aria-current')) a.setAttribute('aria-current', 'page');
  }
}

async function load(page = 1) {
  const tbody = qs('[data-or-rows]');
  tableMessage(tbody, 'กำลังโหลด…');
  markTab();
  try {
    const { data, meta } = await api.get('/api/v1/admin/orders', { query: { ...filters(page), limit: 20 } });
    qs('[data-or-count]').textContent = `พบ ${formatNumber(meta.total)} รายการ`;
    if (!data.length) tableMessage(tbody, 'ไม่พบคำสั่งซื้อตามเงื่อนไขนี้');
    else {
      render(tbody, data.map((o) => h('tr', {},
        h('td', {},
          h('a', { class: 'ed-link', href: `/admin/order?${new URLSearchParams({ no: o.orderNumber })}` }, o.orderNumber),
          h('br'), h('small', { class: 'adm-muted' }, thaiDateTime(o.placedAt)),
          o.channel === 'store_pickup' ? [h('br'), h('small', { class: 'ed-tag' }, 'รับที่ร้าน (จากการจอง)')] : null),
        h('td', {}, o.customer.name, h('br'), h('small', { class: 'adm-muted' }, o.customer.email)),
        h('td', {}, PAYMENT_METHOD[o.method] || o.method || '–'),
        h('td', {}, orderBadge(o.status, o.paymentStatus)),
        h('td', { class: 'is-num' }, formatNumber(o.itemCount)),
        h('td', { class: 'is-num' }, money(o.total)))));
    }
    pager(qs('[data-or-pager]'), meta, (p) => go(p));
  } catch (error) {
    if (error instanceof ApiError && error.status === 422 && Object.keys(error.fieldErrors()).length) {
      applyServerErrors(form, error.fieldErrors());
      tableMessage(tbody, 'ตัวกรองไม่ถูกต้อง');
      return;
    }
    loadFailed(tbody, error, () => load(page));
  }
}

function go(page = 1) {
  const qsStr = new URLSearchParams(filters(page)).toString();
  history.pushState(null, '', qsStr ? `?${qsStr}` : window.location.pathname);
  load(page);
}

function validRange() {
  const { from, to } = form.elements;
  setFieldError(to, from.value && to.value && from.value > to.value ? 'วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม' : '');
  return to.getAttribute('aria-invalid') !== 'true';
}

if (await initAdmin('orders')) {
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validRange()) { form.elements.to.focus(); return; }
    go(1);
  });
  qs('[data-or-reset]').addEventListener('click', () => { form.reset(); setFieldError(form.elements.to, ''); go(1); });
  window.addEventListener('popstate', () => load(readUrl().page));
  load(readUrl().page);
}
