/**
 * public/assets/js/core/dom.js
 * ---------------------------------------------------------------------------
 * ตัวช่วยจัดการ DOM อย่างปลอดภัย
 *   - h()      สร้าง element ด้วย textContent เสมอ (ข้อมูลจาก API ไม่ถูกตีความเป็น HTML → กัน XSS)
 *   - escapeHtml() สำหรับกรณีจำเป็นต้องประกอบ string
 *   - formatTHB(), formatNumber() แสดงตัวเลขแบบไทย
 * ห้ามใช้ element.innerHTML กับข้อมูลที่มาจากผู้ใช้หรือ API
 */

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"'`]/g, (ch) => HTML_ESCAPES[ch]);
}

export const qs = (selector, root = document) => root.querySelector(selector);
export const qsa = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'xlink:href']);

/** อนุญาตเฉพาะ URL ภายในเว็บ, http(s), mailto, tel — ปฏิเสธ javascript: / data: */
export function safeUrl(value) {
  const s = String(value ?? '').trim();
  if (s.startsWith('//') || s.includes('\\')) return '#'; // protocol-relative / backslash → อาจพาออกนอกเว็บ
  if (s.startsWith('/')) return s;
  if (s.startsWith('#') || s.startsWith('?')) return s;
  try {
    const url = new URL(s, typeof window !== 'undefined' ? window.location.origin : 'http://localhost');
    if (['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)) return s;
  } catch { /* invalid */ }
  return '#';
}

/**
 * สร้าง element
 *   h('a', { class: 'dx-link', href: '/shop', dataset: { id: 5 } }, 'ดูสินค้า')
 * - children ที่เป็น string → text node (ไม่ตีความ HTML)
 * - on: { click: fn } ผูก event
 * - style: { '--swatch': '#fff' } ตั้ง CSS custom property ผ่าน CSSOM (ผ่าน CSP)
 */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = Array.isArray(value) ? value.filter(Boolean).join(' ') : value;
    else if (key === 'dataset') Object.entries(value).forEach(([k, v]) => { el.dataset[k] = String(v); });
    else if (key === 'on') Object.entries(value).forEach(([evt, fn]) => el.addEventListener(evt, fn));
    else if (key === 'style') Object.entries(value).forEach(([prop, v]) => el.style.setProperty(prop, String(v)));
    else if (key.startsWith('on')) throw new Error(`ใช้ on: { ${key.slice(2)}: fn } แทน ${key}`);
    else if (URL_ATTRS.has(key)) el.setAttribute(key, safeUrl(value));
    else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, String(value));
  }
  appendChildren(el, children);
  return el;
}

function appendChildren(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

/** แทนที่ลูกทั้งหมดของ element */
export function render(el, ...children) {
  el.replaceChildren();
  appendChildren(el, children);
  return el;
}

const thb = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', maximumFractionDigits: 0 });
const thbDecimal = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', minimumFractionDigits: 2 });
const num = new Intl.NumberFormat('th-TH');

/** 3900 → "฿3,900" · 3900.5 → "฿3,900.50" */
export function formatTHB(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '-';
  return Number.isInteger(n) ? thb.format(n) : thbDecimal.format(n);
}

export function formatNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? num.format(n) : '-';
}

/** ส่วนลดเป็นเปอร์เซ็นต์ (ปัดลง) — 3800 → 3400 = 10 */
export function discountPercent(basePrice, salePrice) {
  if (salePrice === null || salePrice === undefined || salePrice === '') return 0;
  const b = Number(basePrice); const s = Number(salePrice);
  if (!(b > 0) || !(s >= 0) || s >= b) return 0;
  return Math.floor(((b - s) / b) * 100);
}

export function debounce(fn, wait = 250) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
