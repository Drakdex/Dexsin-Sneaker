/**
 * public/assets/js/admin/bookings.js — /admin/bookings การจองลองที่ร้าน (Phase 8.3)
 *   GET  /api/v1/admin/bookings?status=&date=&q=&page=   (ตัวกรองอยู่ใน URL)
 *   POST /api/v1/admin/bookings/:no/{confirm,ready,complete,no-show}   · POST …/cancel { reason }
 *   ปุ่มต่อแถวแสดงตาม allowed จาก server · รับสินค้า → คำสั่งซื้อรับที่ร้าน (ลิงก์ไปหน้าคำสั่งซื้อ)
 */

import { api, ApiError } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { toast, withBusy, confirmModal } from '../core/ui.js';
import { BOOKING_STATUS, money, thaiDay, thaiDateTime, isClosed } from '../core/commerce.js';
import { initAdmin, loadFailed, tableMessage, pager, promptReason, handleApiError } from './shell.js';

const FIELDS = ['q', 'date', 'status'];
const form = qs('[data-bk-filter]');
const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // วันที่ตามเวลาร้าน
let page = 1;

function readUrl() {
  const p = new URLSearchParams(window.location.search);
  for (const f of FIELDS) form.elements[f].value = p.get(f) || '';
  page = Math.max(1, Number(p.get('page')) || 1);
}
function filters() {
  const out = {};
  for (const f of FIELDS) { const v = form.elements[f].value.trim(); if (v) out[f] = v; }
  return out;
}
function go(p = 1) {
  page = p;
  const q = new URLSearchParams({ ...filters(), ...(p > 1 ? { page: p } : {}) }).toString();
  history.pushState(null, '', q ? `?${q}` : window.location.pathname);
  load();
}

function drawTabs() {
  const tabs = [
    ['นัดวันนี้', { date: today }],
    ['รอยืนยัน', { status: 'pending' }],
    ['ยืนยันแล้ว', { status: 'confirmed' }],
    ['พร้อมให้ลอง', { status: 'ready' }],
    ['ทั้งหมด', {}],
  ];
  const current = new URLSearchParams(filters()).toString();
  render(qs('[data-bk-tabs]'), tabs.map(([label, q]) => {
    const s = new URLSearchParams(q).toString();
    return h('a', { href: s ? `/admin/bookings?${s}` : '/admin/bookings', 'aria-current': s === current ? 'page' : null }, label);
  }));
}

/** เรียก action ของแถว → toast → โหลดรายการใหม่ */
async function act(button, path, body, success) {
  await withBusy(button, async () => {
    try {
      const { data } = await api.post(path, body);
      toast({ type: 'success', ...success(data) });
    } catch (error) {
      if (handleApiError(error)) return;
      toast({ type: 'error', title: 'ทำรายการไม่สำเร็จ', message: error.message, timeout: 8000 });
    }
    await load();
  });
}

function actions(b) {
  const base = `/api/v1/admin/bookings/${encodeURIComponent(b.bookingNumber)}`;
  const label = `${b.bookingNumber} · ${b.customer.name}`;
  const btn = (text, cls, onClick) => {
    const el = h('button', { class: ['ed-btn', 'ed-btn--sm', cls], type: 'button', 'aria-label': `${text} — ${label}` }, text);
    el.addEventListener('click', () => onClick(el));
    return el;
  };
  const out = [];
  if (b.allowed.confirm) {
    out.push(btn('ยืนยันการจอง', null, (el) => act(el, `${base}/confirm`, {}, () => ({ title: 'ยืนยันการจองแล้ว', message: label }))));
  }
  if (b.allowed.ready) {
    out.push(btn('เตรียมของแล้ว', null, (el) => act(el, `${base}/ready`, {}, () => ({ title: 'พร้อมให้ลองแล้ว', message: label }))));
  }
  if (b.allowed.complete) {
    out.push(btn('รับสินค้า + ชำระที่ร้าน', null, async (el) => {
      const ok = await confirmModal({
        title: `ลูกค้ามารับ ${b.bookingNumber}?`,
        message: `รับชำระที่ร้าน ${money(b.total)} (${b.product.name} · ${b.product.colorName} · ${b.product.sizeLabel} × ${b.quantity}) — ระบบจะสร้างคำสั่งซื้อรับที่ร้าน ตัดสต็อก และให้คะแนนลูกค้า ย้อนกลับไม่ได้`,
        confirmText: 'บันทึกการรับสินค้า',
      });
      if (ok) act(el, `${base}/complete`, {}, (d) => ({ title: 'บันทึกการรับสินค้าแล้ว', message: `สร้างคำสั่งซื้อ ${d.orderNumber}`, timeout: 9000 }));
    }));
  }
  if (b.allowed.noShow) {
    out.push(btn('ไม่มารับ', 'ed-btn--line', async (el) => {
      const ok = await confirmModal({ title: `บันทึกว่าลูกค้าไม่มารับ ${b.bookingNumber}?`, message: 'สต็อกที่กันไว้จะถูกคืนให้ลูกค้าคนอื่น', confirmText: 'ไม่มารับ', danger: true });
      if (ok) act(el, `${base}/no-show`, {}, () => ({ title: 'บันทึกว่าไม่มารับแล้ว', message: label }));
    }));
  }
  if (b.allowed.cancel) {
    out.push(btn('ยกเลิก', 'ed-btn--line', async (el) => {
      const reason = await promptReason({
        title: `ยกเลิกการจอง ${b.bookingNumber}?`,
        message: 'สต็อกที่กันไว้จะถูกคืน ลูกค้าเห็นเหตุผลในหน้าบัญชี',
        label: 'เหตุผลที่ยกเลิก',
        confirmText: 'ยกเลิกการจอง',
        danger: true,
      });
      if (reason) act(el, `${base}/cancel`, { reason }, () => ({ title: 'ยกเลิกการจองแล้ว', message: label }));
    }));
  }
  if (b.orderNumber) {
    out.push(h('a', { class: 'ed-link', href: `/admin/order?${new URLSearchParams({ no: b.orderNumber })}` }, `คำสั่งซื้อ ${b.orderNumber}`));
  }
  return out.length ? out : h('span', { class: 'adm-muted' }, '–');
}

function row(b) {
  const isToday = b.pickupDate === today && !isClosed(b.status) && b.status !== 'completed';
  return h('tr', { class: isToday ? 'is-today' : null },
    h('td', {},
      h('strong', {}, `${thaiDay(b.pickupDate)} ${b.pickupTime} น.`), isToday ? h('span', { class: 'adm-today' }, ' วันนี้') : null,
      h('br'), h('small', { class: 'adm-muted' }, `${b.bookingNumber} · จองเมื่อ ${thaiDateTime(b.createdAt)}`)),
    h('td', {}, b.customer.name, h('br'),
      b.customer.phone ? h('a', { class: 'ed-link', href: `tel:${b.customer.phone}` }, b.customer.phone) : h('small', { class: 'adm-muted' }, b.customer.email),
      b.customerNote ? [h('br'), h('small', { class: 'adm-muted' }, `หมายเหตุ: ${b.customerNote}`)] : null),
    h('td', {}, b.product.name, h('br'),
      h('small', { class: 'adm-muted' }, `${b.product.colorName} · ${b.product.sizeLabel} × ${b.quantity} · ${money(b.total)}`), h('br'),
      h('small', { class: 'adm-muted' }, b.product.sku)),
    h('td', {}, h('span', { class: 'cx-status', dataset: { state: b.status } }, BOOKING_STATUS[b.status] || b.status),
      b.cancelReason ? [h('br'), h('small', { class: 'adm-muted' }, b.cancelReason)] : null),
    h('td', {}, h('div', { class: 'adm-row-actions' }, actions(b))));
}

async function load() {
  const tbody = qs('[data-bk-rows]');
  drawTabs();
  tbody.setAttribute('aria-busy', 'true');
  try {
    const { data, meta } = await api.get('/api/v1/admin/bookings', { query: { ...filters(), page, limit: 30 } });
    qs('[data-bk-count]').textContent = `พบ ${formatNumber(meta.total)} รายการ`;
    if (!data.length) tableMessage(tbody, 'ไม่พบการจองตามเงื่อนไขนี้');
    else render(tbody, data.map(row));
    pager(qs('[data-bk-pager]'), meta, (p) => go(p));
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) { tableMessage(tbody, `ตัวกรองไม่ถูกต้อง: ${error.message}`); return; }
    loadFailed(tbody, error, load);
  } finally {
    tbody.removeAttribute('aria-busy');
  }
}

if (await initAdmin('bookings')) {
  readUrl();
  form.addEventListener('submit', (e) => { e.preventDefault(); go(1); });
  qs('[data-bk-reset]').addEventListener('click', () => { form.reset(); go(1); });
  window.addEventListener('popstate', () => { readUrl(); load(); });
  load();
}
