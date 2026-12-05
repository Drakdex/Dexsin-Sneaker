/**
 * public/assets/js/admin/shell.js — โครงหน้าแผงผู้ดูแล (Phase 8)
 *   initAdmin(key)   ตรวจสิทธิ์จาก GET /api/v1/auth/me — ไม่ได้เข้าสู่ระบบ → /login?next=… · ไม่ใช่ admin → แจ้งไม่มีสิทธิ์
 *                    แล้วจึงแสดง <main> · สร้างเมนูจาก PAGES (รายการเดียว ใช้ทุกหน้า) · ปุ่มเมนูมือถือ · ออกจากระบบ
 *   adminLink()      ลิงก์ไปหน้าผู้ดูแลที่มีอยู่จริงเท่านั้น (หน้าที่ยังไม่ทำ → ข้อความธรรมดา ไม่ใช่ลิงก์เสีย)
 *   handleApiError() 401 → ไปหน้า login · 403 → แจ้งไม่มีสิทธิ์ · อื่น ๆ → false (ให้หน้านั้นแสดงเอง)
 *   loadFailed(), pager()  สถานะโหลดไม่สำเร็จ + ปุ่มลองใหม่ / แบ่งหน้า
 *   เมนูแบ่งกลุ่ม + ไอคอน (icon()) · ตัวเลขงานรอบนเมนู (setNavBadges) · ค้นหาด่วนบน header (quickResults, กด / เพื่อโฟกัส)
 * ความปลอดภัยจริงอยู่ที่ server (requireAdmin ทุก route) — ไฟล์นี้แค่ไม่แสดงหน้าจอให้คนที่ไม่มีสิทธิ์
 */

import { api, ApiError } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { initModals, toast, withBusy } from '../core/ui.js';
import { getSession, loginUrl } from '../core/session.js';
import { ORDER_STATUS } from '../core/commerce.js';

/** กลุ่มเมนู (เรียงตามลำดับที่แสดง) · null = ไม่มีหัวข้อกลุ่ม */
const GROUPS = Object.freeze([
  { key: 'main', label: null },
  { key: 'sales', label: 'งานขาย' },
  { key: 'catalog', label: 'สินค้า' },
  { key: 'crm', label: 'ลูกค้าและการตลาด' },
  { key: 'store', label: 'ร้าน' },
]);

/**
 * หน้าที่เปิดใช้แล้ว · nav: false = ไม่อยู่ในเมนู (หน้ารายละเอียด) · parent = เมนูที่ไฮไลต์
 * group = กลุ่มในเมนู (GROUPS) · ไอคอน = /assets/images/admin/icons/<key>.svg (CSS mask ใน admin.css)
 */
export const PAGES = Object.freeze([
  { key: 'overview', path: '/admin/', label: 'ภาพรวม', group: 'main' },
  { key: 'reports', path: '/admin/reports', label: 'รายงาน', group: 'main' },
  { key: 'orders', path: '/admin/orders', label: 'คำสั่งซื้อ', group: 'sales' },
  { key: 'order', path: '/admin/order', label: 'รายละเอียดคำสั่งซื้อ', nav: false, parent: 'orders' },
  { key: 'bookings', path: '/admin/bookings', label: 'การจองลองที่ร้าน', group: 'sales' },
  { key: 'redemptions', path: '/admin/redemptions', label: 'รายการแลกของรางวัล', group: 'sales' },
  { key: 'contacts', path: '/admin/contacts', label: 'ข้อความติดต่อ', group: 'sales' },
  { key: 'chat', path: '/admin/chat', label: 'Live Chat', group: 'sales' },
  { key: 'products', path: '/admin/products', label: 'สินค้า', group: 'catalog' },
  { key: 'product', path: '/admin/product', label: 'แก้ไขสินค้า', nav: false, parent: 'products' },
  { key: 'stock', path: '/admin/stock', label: 'สต็อก', group: 'catalog' },
  { key: 'taxonomy', path: '/admin/taxonomy', label: 'แบรนด์ / หมวดหมู่', group: 'catalog' },
  { key: 'banners', path: '/admin/banners', label: 'แบนเนอร์', group: 'catalog' },
  { key: 'members', path: '/admin/members', label: 'สมาชิก', group: 'crm' },
  { key: 'member', path: '/admin/member', label: 'ข้อมูลสมาชิก', nav: false, parent: 'members' },
  { key: 'promotions', path: '/admin/promotions', label: 'โปรโมชั่น', group: 'crm' },
  { key: 'loyalty', path: '/admin/loyalty', label: 'คะแนนและของรางวัล', group: 'crm' },
  { key: 'content', path: '/admin/content', label: 'เนื้อหาหน้าเกี่ยวกับเรา', group: 'store' },
  { key: 'settings', path: '/admin/settings', label: 'ตั้งค่าร้าน', group: 'store' },
  { key: 'admins', path: '/admin/admins', label: 'ผู้ดูแลระบบ', group: 'store' },
  { key: 'activity', path: '/admin/activity', label: 'บันทึกการทำงาน', group: 'store' },
]);

/** ไอคอนเส้น (span ว่าง + CSS mask) — ไม่มี SVG/inline style ใน JS */
export const icon = (name, cls) => h('span', { class: ['adm-ico', cls], dataset: { icon: name }, 'aria-hidden': 'true' });

/** งานรอบนเมนู — คำนวณจาก GET /api/v1/admin/overview (ตัวเดียวกับหน้าภาพรวม) */
export function pendingCounts(data) {
  return {
    orders: data.orders.slipsPending + data.orders.toProcess,
    bookings: data.bookings.pending,
    redemptions: data.redemptions.pending,
    contacts: data.contacts.new,
    stock: data.stock.outOfStock,
  };
}

/** อัปเดตตัวเลขบนเมนู (หน้าภาพรวมเรียกซ้ำหลังรีเฟรช — ไม่ต้องโหลดอีกรอบ) */
export function setNavBadges(counts) {
  for (const a of document.querySelectorAll('[data-admin-nav] a[data-key]')) {
    if (!(a.dataset.key in counts)) continue; // อัปเดตเฉพาะเมนูที่ส่งมา (Live Chat อัปเดตแยก)
    const n = Number(counts[a.dataset.key]) || 0;
    const old = a.querySelector('.adm-nav__badge');
    if (old) old.remove();
    if (n > 0) {
      a.append(h('span', { class: 'adm-nav__badge' },
        h('span', { 'aria-hidden': 'true' }, n > 99 ? '99+' : formatNumber(n)),
        h('span', { class: 'ed-sr' }, ` (มี ${formatNumber(n)} งานรอ)`)));
    }
  }
}

async function loadNavBadges() {
  try {
    const { data } = await api.get('/api/v1/admin/overview');
    setNavBadges(pendingCounts(data));
  } catch { /* ตัวเลขบนเมนูเป็นตัวช่วย — ล้มแล้วไม่แสดง ไม่กระทบหน้า */ }
  loadChatBadge();
}

/** Phase 13: แชทที่ยังไม่ตอบ (หน้า Live Chat อัปเดตเองทุกครั้งที่โหลดรายการ) */
export async function loadChatBadge() {
  try {
    const { data } = await api.get('/api/v1/admin/chat/summary');
    setNavBadges({ chat: data.counts.unanswered });
  } catch { /* ไม่กระทบหน้า */ }
}

// ---- ค้นหาด่วน (header ทุกหน้า) ------------------------------------------------
// ต้องตรงกับ server/validators/commerce.js
const ORDER_RE = /^(?:DX\d{6}[A-Z0-9]{5}|DX-DEMO-\d{4})$/;
const BOOKING_RE = /^(?:BK\d{6}[A-Z0-9]{5}|BK-DEMO-\d{4})$/;
const SEARCH_TARGETS = Object.freeze([
  { key: 'orders', label: 'คำสั่งซื้อ', hint: 'เลขที่ ชื่อ อีเมล เบอร์ลูกค้า' },
  { key: 'members', label: 'สมาชิก', hint: 'ชื่อ อีเมล เบอร์' },
  { key: 'products', label: 'สินค้า', hint: 'ชื่อ รุ่น SKU' },
  { key: 'stock', label: 'สต็อก', hint: 'ชื่อสินค้า SKU สี' },
  { key: 'bookings', label: 'การจอง', hint: 'เลขการจอง ชื่อ อีเมล' },
  { key: 'contacts', label: 'ข้อความติดต่อ', hint: 'เลขอ้างอิง ชื่อ หัวข้อ' },
]);

/** ผลค้นหาด่วนจากคำค้น (ไม่เรียก API — พาไปหน้ารายการที่รองรับ ?q= อยู่แล้ว) */
export function quickResults(raw) {
  const q = String(raw || '').trim().slice(0, 80);
  if (!q) return [];
  const upper = q.toUpperCase();
  const out = [];
  if (ORDER_RE.test(upper)) out.push({ href: `/admin/order?${new URLSearchParams({ no: upper })}`, label: `เปิดคำสั่งซื้อ ${upper}`, icon: 'orders' });
  if (BOOKING_RE.test(upper)) out.push({ href: `/admin/bookings?${new URLSearchParams({ q: upper })}`, label: `เปิดการจอง ${upper}`, icon: 'bookings' });
  const term = q.toLowerCase();
  for (const p of PAGES) {
    if (p.nav !== false && p.label.toLowerCase().includes(term)) out.push({ href: p.path, label: `ไปหน้า${p.label}`, icon: p.key, page: true });
  }
  for (const t of SEARCH_TARGETS) {
    out.push({ href: `${pathOf(t.key)}?${new URLSearchParams({ q })}`, label: `ค้นหา “${q}” ใน${t.label}`, hint: t.hint, icon: t.key });
  }
  return out;
}

function initSearch() {
  const header = qs('.adm-header');
  if (!header || qs('[data-admin-search]')) return;
  const input = h('input', {
    class: 'adm-search__input', id: 'adm-search', type: 'search', name: 'q', maxlength: 80, autocomplete: 'off',
    placeholder: 'ค้นหาเลขคำสั่งซื้อ ลูกค้า สินค้า…', 'aria-describedby': 'adm-search-hint',
  });
  const results = h('div', { class: 'adm-search__results', id: 'adm-search-results', role: 'region', 'aria-label': 'ผลค้นหาด่วน', hidden: true });
  const form = h('form', { class: 'adm-search', role: 'search', dataset: { adminSearch: '' }, novalidate: true },
    h('label', { class: 'ed-sr', for: 'adm-search' }, 'ค้นหาด่วนในหลังร้าน'),
    icon('search', 'adm-search__ico'),
    input,
    h('kbd', { class: 'adm-search__key', 'aria-hidden': 'true' }, '/'),
    h('span', { class: 'ed-sr', id: 'adm-search-hint' }, 'พิมพ์แล้วกด Enter เพื่อไปผลแรก หรือกดลูกศรลงเพื่อเลือก · กด / เพื่อมาที่ช่องนี้จากทุกที่'),
    results);

  const links = () => Array.from(results.querySelectorAll('a'));
  const close = () => { results.hidden = true; };
  function update() {
    const items = quickResults(input.value);
    if (!items.length) { render(results); close(); return; }
    render(results, h('ul', {}, items.map((r) => h('li', {},
      h('a', { href: r.href, class: r.page ? 'is-page' : null },
        icon(r.icon), h('span', {}, r.label, r.hint ? h('small', {}, r.hint) : null))))));
    results.hidden = false;
  }
  input.addEventListener('input', update);
  input.addEventListener('click', () => { if (input.value.trim() && results.hidden) update(); }); // Esc แล้วคลิกกลับ → เปิดผลเดิม
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const first = quickResults(input.value)[0];
    if (first) window.location.assign(first.href);
  });
  form.addEventListener('keydown', (e) => {
    const list = links();
    const i = list.indexOf(document.activeElement);
    if (e.key === 'Escape' && !results.hidden) { e.stopPropagation(); close(); input.focus(); }
    else if (e.key === 'ArrowDown' && list.length) { e.preventDefault(); if (results.hidden) update(); (list[i + 1] || list[0]).focus(); }
    else if (e.key === 'ArrowUp' && i >= 0) { e.preventDefault(); (i === 0 ? input : list[i - 1]).focus(); }
  });
  form.addEventListener('focusout', (e) => { if (!form.contains(e.relatedTarget)) close(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (document.querySelector('dialog[open]')) return;
    e.preventDefault();
    input.focus();
    input.select();
  });
  header.insertBefore(form, qs('.adm-header__tools', header));
}

/** ป้ายสถานะคำสั่งซื้อ (รอตรวจสลิป/สลิปไม่ผ่าน แสดงแทน "รอชำระเงิน") */
export function orderBadge(status, paymentStatus) {
  const review = status === 'pending_payment' && paymentStatus === 'pending_review';
  const rejected = status === 'pending_payment' && paymentStatus === 'rejected';
  const label = review ? 'รอตรวจสลิป' : rejected ? 'สลิปไม่ผ่าน รอลูกค้าแนบใหม่' : ORDER_STATUS[status] || status;
  return h('span', { class: ['cx-status', review ? 'is-review' : null], dataset: { state: status } }, label);
}

const pathOf = (key) => (PAGES.find((p) => p.key === key) || {}).path || null;

/** ลิงก์ไปหน้าผู้ดูแล ถ้าหน้านั้นยังไม่เปิดใช้ คืนข้อความธรรมดา */
export function adminLink(key, text, { query, cls = 'ed-link' } = {}) {
  const path = pathOf(key);
  if (!path) return h('span', { class: cls === 'ed-link' ? null : cls }, text);
  return h('a', { class: cls, href: query ? `${path}?${new URLSearchParams(query)}` : path }, text);
}

function gate(message, ...extra) {
  const el = qs('[data-admin-gate]');
  render(el, message, ...extra);
  el.hidden = false;
  const main = qs('[data-admin-main]');
  if (main) main.hidden = true;
}

export function handleApiError(error) {
  if (!(error instanceof ApiError)) return false;
  if (error.status === 401) { window.location.replace(loginUrl()); return true; }
  if (error.status === 403) {
    gate('บัญชีนี้ไม่มีสิทธิ์เข้าแผงผู้ดูแล ', h('a', { class: 'ed-link', href: '/account' }, 'ไปหน้าบัญชีของฉัน'));
    return true;
  }
  return false;
}

/** แสดงข้อความโหลดไม่สำเร็จ + ปุ่มลองใหม่ในกล่อง (ตาราง → แถวเดียวเต็มความกว้าง) */
export function loadFailed(box, error, retry) {
  if (handleApiError(error)) return;
  const btn = h('button', { class: 'ed-link', type: 'button', on: { click: retry } }, 'ลองใหม่');
  const msg = [`โหลดไม่สำเร็จ: ${error.message} `, btn];
  if (box.tagName === 'TBODY') {
    const cols = box.closest('table').querySelectorAll('thead th').length || 1;
    render(box, h('tr', {}, h('td', { colspan: cols, class: 'adm-empty' }, ...msg)));
  } else render(box, h('p', { class: 'adm-empty' }, ...msg));
}

/** แถวว่าง/กำลังโหลดของตาราง */
export function tableMessage(tbody, text) {
  const cols = tbody.closest('table').querySelectorAll('thead th').length || 1;
  render(tbody, h('tr', {}, h('td', { colspan: cols, class: 'adm-empty' }, text)));
}

/** ปุ่มแบ่งหน้า — meta จาก paginationMeta() ของ server */
export function pager(box, meta, onPage) {
  if (!meta || meta.totalPages <= 1) { render(box); return; }
  const btn = (label, page, disabled) => h('button', {
    class: 'ed-btn ed-btn--line ed-btn--sm', type: 'button', disabled,
    on: { click: () => onPage(page) },
  }, label);
  render(box,
    btn('ก่อนหน้า', meta.page - 1, meta.page <= 1),
    h('span', { class: 'adm-pager__info' }, `หน้า ${formatNumber(meta.page)} / ${formatNumber(meta.totalPages)} · ทั้งหมด ${formatNumber(meta.total)} รายการ`),
    btn('ถัดไป', meta.page + 1, meta.page >= meta.totalPages));
}

/**
 * สถานะตัวกรองของหน้ารายการเก็บใน URL (แชร์ลิงก์/ปุ่มย้อนกลับได้)
 *   const list = urlFilters({ form, fields: ['q', 'status'], tabs: '[data-x-tabs]', onChange: load })
 *   list.query() → { ...ตัวกรอง, page } · list.go(page) · list.read() (จาก URL → ฟอร์ม)
 */
export function urlFilters({ form, fields, tabs = null, defaults = {}, onChange }) {
  let page = 1;
  const values = () => {
    const out = {};
    for (const f of fields) {
      const el = form ? form.elements[f] : null;
      const v = el ? el.value.trim() : (new URLSearchParams(window.location.search).get(f) || '');
      if (v) out[f] = v;
    }
    return out;
  };
  /** แท็บตรงกับตัวกรองปัจจุบัน (ไม่นับคำค้นหาและหน้า) */
  function markTabs() {
    if (!tabs) return;
    const strip = (params) => {
      const o = new URLSearchParams(params);
      o.delete('q');
      o.delete('page');
      for (const [k, v] of Object.entries(defaults)) if (o.get(k) === v) o.delete(k);
      o.sort();
      return o.toString();
    };
    const current = strip(values());
    for (const a of document.querySelectorAll(`${tabs} a`)) {
      if (strip(new URL(a.href, window.location.origin).searchParams) === current) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
  }
  function read() {
    const p = new URLSearchParams(window.location.search);
    if (form) for (const f of fields) if (form.elements[f]) form.elements[f].value = p.get(f) || defaults[f] || '';
    page = Math.max(1, Number(p.get('page')) || 1);
    markTabs();
  }
  function go(p = 1) {
    page = p;
    const q = new URLSearchParams({ ...values(), ...(p > 1 ? { page: p } : {}) }).toString();
    history.pushState(null, '', q ? `?${q}` : window.location.pathname);
    markTabs();
    onChange();
  }
  window.addEventListener('popstate', () => { read(); onChange(); });
  if (form) {
    form.addEventListener('submit', (e) => { e.preventDefault(); go(1); });
  }
  read();
  return { query: () => ({ ...values(), page }), go, read };
}

let promptSeq = 0;
/**
 * กล่องถามเหตุผล (ยกเลิก/ปฏิเสธ) → Promise<string|null> · ตรวจ 3–200 ตัวอักษรก่อนปิด
 *   const reason = await promptReason({ title: 'ยกเลิกการจอง BK…?', label: 'เหตุผล (ลูกค้าเห็น)', confirmText: 'ยกเลิกการจอง', danger: true })
 */
export function promptReason({ title, message, label = 'เหตุผล', confirmText = 'ยืนยัน', cancelText = 'ไม่ทำรายการ', danger = false, min = 3, max = 200 }) {
  return new Promise((resolve) => {
    promptSeq += 1;
    const id = `adm-reason-${promptSeq}`;
    const input = h('textarea', { class: 'ed-input adm-textarea', id, name: 'reason', rows: 3, required: true, minlength: min, maxlength: max, 'aria-describedby': `${id}-error` });
    const error = h('p', { class: 'ed-error', id: `${id}-error` });
    const form = h('form', { method: 'dialog', novalidate: true },
      h('div', { class: 'dx-modal__head' }, h('h3', { id: `${id}-title` }, title)),
      h('div', { class: 'dx-modal__body adm-form' },
        message ? h('p', { class: 'ed-caption' }, message) : null,
        h('div', { class: 'ed-field' }, h('label', { class: 'ed-label', for: id }, label), input, error)),
      h('div', { class: 'dx-modal__foot' },
        h('button', { type: 'button', class: 'dx-btn dx-btn--ghost', dataset: { act: 'cancel' } }, cancelText),
        h('button', { type: 'submit', class: ['dx-btn', danger ? 'dx-btn--danger' : 'dx-btn--primary'] }, confirmText)));
    const dialog = h('dialog', { class: 'dx-modal', 'aria-labelledby': `${id}-title` }, form);
    let value = null;
    form.addEventListener('submit', (e) => {
      const v = input.value.trim();
      const len = [...v].length;
      if (len < min || len > max) {
        e.preventDefault();
        error.textContent = len < min ? `กรุณาระบุ${label}อย่างน้อย ${min} ตัวอักษร` : `${label}ต้องไม่เกิน ${max} ตัวอักษร`;
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return;
      }
      value = v;
    });
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog || (e.target.closest && e.target.closest('[data-act="cancel"]'))) dialog.close();
    });
    dialog.addEventListener('close', () => {
      const back = dialog.__returnFocus;
      dialog.remove();
      if (back && back.isConnected) back.focus();
      resolve(value);
    });
    document.body.append(dialog);
    dialog.__returnFocus = document.activeElement;
    dialog.showModal();
    input.focus();
  });
}

function initMenu() {
  const btn = qs('[data-admin-menu]');
  const nav = qs('[data-admin-nav]');
  const set = (open) => {
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'ปิดเมนูผู้ดูแล' : 'เปิดเมนูผู้ดูแล');
    nav.classList.toggle('is-open', open);
  };
  btn.addEventListener('click', () => set(btn.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && btn.getAttribute('aria-expanded') === 'true') { set(false); btn.focus(); } });
}

function initLogout() {
  const btn = qs('[data-admin-logout]');
  btn.addEventListener('click', () => withBusy(btn, async () => {
    try {
      await api.post('/api/v1/auth/logout', {});
      window.location.assign('/login');
    } catch (error) { toast({ type: 'error', title: 'ออกจากระบบไม่สำเร็จ', message: error.message }); }
  }));
}

/**
 * @param {string} current  key ของหน้าปัจจุบัน (ตรงกับ PAGES)
 * @returns {Promise<object|null>} ผู้ดูแลที่เข้าสู่ระบบ หรือ null (กำลังพาไปหน้าอื่น / ไม่มีสิทธิ์)
 */
export async function initAdmin(current) {
  initModals();
  initMenu();
  initLogout();
  const user = await getSession();
  if (!user) { window.location.replace(loginUrl()); return null; }
  if (user.role !== 'admin') {
    gate('บัญชีนี้ไม่มีสิทธิ์เข้าแผงผู้ดูแล ', h('a', { class: 'ed-link', href: '/account' }, 'ไปหน้าบัญชีของฉัน'));
    return null;
  }
  const page = PAGES.find((p) => p.key === current);
  const active = page && page.parent ? page.parent : current;
  const item = (p) => h('li', {},
    h('a', { href: p.path, dataset: { key: p.key }, 'aria-current': p.key === active ? 'page' : null },
      icon(p.key), h('span', { class: 'adm-nav__label' }, p.label)));
  render(qs('[data-admin-nav]'), GROUPS.map((g) => {
    const pages = PAGES.filter((p) => p.nav !== false && p.group === g.key);
    if (!pages.length) return null;
    const id = `adm-nav-${g.key}`;
    return h('div', { class: 'adm-nav__group' },
      g.label ? h('p', { class: 'adm-nav__title', id }, g.label) : null,
      h('ul', { 'aria-labelledby': g.label ? id : null }, pages.map(item)));
  }));
  qs('[data-admin-user]').textContent = `${user.firstName} ${user.lastName}`.trim();
  initSearch();
  qs('[data-admin-gate]').hidden = true;
  qs('[data-admin-main]').hidden = false;
  if (current !== 'overview') loadNavBadges(); // หน้าภาพรวมโหลดข้อมูลชุดเดียวกันอยู่แล้ว → setNavBadges เอง
  else loadChatBadge();
  return user;
}
