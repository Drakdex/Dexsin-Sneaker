/**
 * public/assets/js/core/site.js
 * ---------------------------------------------------------------------------
 * ส่วนที่ทุกหน้าร้านใช้ร่วมกัน
 *   - เมนูมือถือ (เปิด/ปิด, Esc, คลิกลิงก์แล้วปิด)
 *   - ช่องค้นหาบน header → /shop?q=…  (ตรวจความยาว 1–80 ตัวอักษร)
 *   - ข้อมูลร้านใน footer จาก /api/v1/settings/public (แสดงเฉพาะค่าที่ตั้งค่าแล้ว)
 *   - ฉากต่อจาก Intro เมื่อมาจากปุ่ม ENTER EXPERIENCE
 *   - ปุ่มเลือกธีมบน header (js/core/theme.js · Phase 12.3)
 */

import { api } from './api.js';
import { h, qs, qsa, render, safeUrl } from './dom.js';
import { initModals } from './ui.js';
import { ARRIVAL_KEY } from '../pages/intro-logic.js';
import { updateAccountUi } from './session.js';
import { initThemeSwitcher } from './theme.js';
import { initChatWidget } from './chat-widget.js';

let settingsPromise = null;

/** ค่าตั้งสาธารณะ (โหลดครั้งเดียวต่อหน้า) — ถ้าโหลดไม่ได้คืน {} */
export function loadPublicSettings() {
  if (!settingsPromise) {
    settingsPromise = api.get('/api/v1/settings/public', { timeoutMs: 8000 })
      .then(({ data }) => data || {})
      .catch(() => ({}));
  }
  return settingsPromise;
}

/** ค่าที่ยังเป็นข้อความตัวอย่าง เช่น "[ตั้งค่าเบอร์โทร]" ถือว่ายังไม่ได้ตั้งค่า */
export function isConfigured(value) {
  if (value === null || value === undefined) return false;
  const s = String(value).trim();
  return s !== '' && !/^\[.*\]$/.test(s);
}

export function normalizeSearch(raw) {
  return String(raw || '').normalize('NFC').replace(/\s+/g, ' ').trim();
}

function initMenu() {
  const button = qs('[data-menu-toggle]');
  const panel = button && document.getElementById(button.getAttribute('aria-controls'));
  if (!button || !panel) return;
  const setOpen = (open) => {
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'ปิดเมนู' : 'เปิดเมนู');
    document.body.classList.toggle('is-menu-open', open);
  };
  button.addEventListener('click', () => setOpen(button.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && button.getAttribute('aria-expanded') === 'true') { setOpen(false); button.focus(); }
  });
  panel.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
  window.matchMedia('(min-width: 960px)').addEventListener('change', (m) => { if (m.matches) setOpen(false); });
}

function initSearch() {
  for (const form of qsa('[data-site-search]')) {
    const input = qs('input[name="q"]', form);
    const current = new URLSearchParams(window.location.search).get('q');
    if (current && window.location.pathname === '/shop') input.value = current;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const q = normalizeSearch(input.value);
      input.value = q;
      if (!q) { input.setCustomValidity('พิมพ์ชื่อรุ่น แบรนด์ หรือหมวดที่ต้องการค้นหา'); input.reportValidity(); return; }
      if ([...q].length > 80) { input.setCustomValidity('คำค้นหายาวได้ไม่เกิน 80 ตัวอักษร'); input.reportValidity(); return; }
      window.location.assign(`/shop?${new URLSearchParams({ q })}`);
    });
    input.addEventListener('input', () => input.setCustomValidity(''));
  }
}

async function fillFooterCategories() {
  const list = qs('[data-footer-categories]');
  if (!list) return;
  try {
    const { data } = await api.get('/api/v1/categories', { timeoutMs: 8000 });
    const items = data.filter((c) => c.productCount > 0)
      .map((c) => h('li', {}, h('a', { href: `/shop?${new URLSearchParams({ category: c.slug })}` }, c.name)));
    if (items.length) render(list, items);
  } catch { /* คงลิงก์ "สินค้าทั้งหมด" ที่มีอยู่แล้ว */ }
}

async function fillFooter() {
  const box = qs('[data-store-contact]');
  if (!box) return;
  const s = await loadPublicSettings();
  const rows = [];
  if (isConfigured(s['store.address'])) rows.push(h('li', {}, s['store.address']));
  if (isConfigured(s['store.phone'])) rows.push(h('li', {}, h('a', { href: `tel:${String(s['store.phone']).replace(/[^\d+]/g, '')}` }, s['store.phone'])));
  if (isConfigured(s['store.email'])) rows.push(h('li', {}, h('a', { href: `mailto:${s['store.email']}` }, s['store.email'])));
  if (isConfigured(s['store.line_id'])) rows.push(h('li', {}, `LINE: ${s['store.line_id']}`));
  const socials = [['social.facebook', 'Facebook'], ['social.instagram', 'Instagram'], ['social.tiktok', 'TikTok']]
    .filter(([k]) => isConfigured(s[k]) && /^https:\/\//.test(s[k]))
    .map(([k, label]) => h('li', {}, h('a', { href: safeUrl(s[k]), rel: 'noopener noreferrer', target: '_blank' }, label)));
  rows.push(...socials);
  render(box, rows);
  const wrap = box.closest('[data-store-contact-wrap]');
  if (wrap) wrap.hidden = rows.length === 0;
  const tagline = qs('[data-store-tagline]');
  if (tagline && isConfigured(s['store.tagline'])) tagline.textContent = s['store.tagline'];
}

function playArrival() {
  let arrival = null;
  try {
    arrival = sessionStorage.getItem(ARRIVAL_KEY);
    sessionStorage.removeItem(ARRIVAL_KEY);
  } catch { /* private mode */ }
  if (arrival === 'enter') {
    document.body.classList.add('is-arriving');
    // หน้า Editorial: ต่อฉากจาก Intro ด้วยม่านเปิด (editorial-motion.js อ่านค่านี้)
    if (document.querySelector('.ed-curtain')) {
      try { sessionStorage.setItem('dx_curtain', '1'); } catch { /* ignore */ }
    }
  }
}

export function initSite() {
  playArrival();
  initThemeSwitcher(); // 12.3 ปุ่มเลือกธีมบน header
  initMenu();
  initSearch();
  initModals();
  fillFooter();
  fillFooterCategories();
  if (document.querySelector('[data-account-link]')) updateAccountUi();
  initChatWidget().catch(() => {}); // Phase 13 Live Chat — แชทล้มต้องไม่ทำให้หน้าเว็บเสีย
  const year = qs('[data-year]');
  if (year) year.textContent = String(new Date().getFullYear());
}
