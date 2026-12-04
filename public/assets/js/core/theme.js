/**
 * public/assets/js/core/theme.js — Phase 12.3 ปุ่มเลือกธีมบน header ทุกหน้าร้าน
 * - ธีมถูกตั้งตั้งแต่ <head> โดย theme-boot.js · ไฟล์นี้สร้างปุ่ม + เมนูเลือก แล้วจำค่าใน localStorage
 * - เมนูเป็น radio จริง (ลูกศรเลือกได้) · Esc / คลิกนอกเมนู = ปิด · โฟกัสกลับปุ่ม
 * - สีทั้งหมดอยู่ใน css/editorial/tokens.css (:root[data-theme="…"])
 */

import { h, qs } from './dom.js';

export const THEME_KEY = 'dx_theme';
export const DEFAULT_THEME = 'purple-night';
export const THEMES = Object.freeze([
  { id: 'purple-night', label: 'Purple Night', desc: 'ดำอมม่วง แสง aura ม่วง (ธีมหลัก)', color: '#050408', swatch: ['#050408', '#8B5CF6'] },
  { id: 'obsidian-luxe', label: 'Obsidian Luxe', desc: 'ดำนิล ตัวอักษรเงิน เส้นทองหม่น', color: '#09090B', swatch: ['#09090B', '#D6C08F'] },
  { id: 'ivory-editorial', label: 'Ivory Editorial', desc: 'พื้นงาช้าง ตัวอักษรดำอมม่วง', color: '#F6F2EA', swatch: ['#F6F2EA', '#6D28D9'] },
]);
const IDS = THEMES.map((t) => t.id);

export function currentTheme() {
  const t = document.documentElement.getAttribute('data-theme');
  return IDS.includes(t) ? t : DEFAULT_THEME;
}

export function setTheme(id) {
  const theme = THEMES.find((t) => t.id === id) || THEMES[0];
  document.documentElement.setAttribute('data-theme', theme.id);
  qs('meta[name="theme-color"]')?.setAttribute('content', theme.color);
  try { window.localStorage.setItem(THEME_KEY, theme.id); } catch { /* storage ถูกปิด — ใช้ได้เฉพาะหน้านี้ */ }
  document.dispatchEvent(new CustomEvent('dx:themechange', { detail: { theme: theme.id } }));
  return theme.id;
}

const ICON = () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 3v18', 'M12 3a9 9 0 0 1 0 18']) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    if (d === 'M12 3a9 9 0 0 1 0 18') p.setAttribute('fill', 'currentColor');
    svg.append(p);
  }
  return svg;
};

/** ใส่ปุ่มธีมหน้าปุ่มค้นหาบน header (ทุกหน้าร้านมี .ed-header__tools) */
export function initThemeSwitcher() {
  const tools = qs('.ed-header__tools');
  if (!tools || qs('[data-theme-toggle]', tools)) return;
  const menuId = 'ed-theme-menu';
  const button = h('button', {
    class: 'ed-iconbtn ed-theme-btn', type: 'button', 'data-theme-toggle': true,
    'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-controls': menuId, 'aria-label': 'เปลี่ยนธีมสี',
  }, ICON());
  const options = THEMES.map((t) => h('label', { class: 'ed-theme__opt' },
    h('input', { type: 'radio', name: 'ed-theme', value: t.id, checked: t.id === currentTheme() }),
    h('span', { class: `ed-theme__swatch ed-theme__swatch--${t.id}`, 'aria-hidden': 'true' }),
    h('span', { class: 'ed-theme__text' }, h('span', { class: 'ed-theme__name' }, t.label), h('span', { class: 'ed-theme__desc' }, t.desc))));
  const menu = h('div', { class: 'ed-theme', id: menuId, hidden: true },
    h('fieldset', {}, h('legend', { class: 'ed-theme__legend' }, 'ธีมสีของเว็บไซต์'), options),
    h('p', { class: 'ed-theme__note' }, 'จำค่าไว้ในเบราว์เซอร์นี้'));
  const wrap = h('div', { class: 'ed-theme-wrap' }, button, menu);
  tools.prepend(wrap);

  const open = () => {
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    qs('input:checked', menu)?.focus();
  };
  const close = ({ focus = true } = {}) => {
    if (menu.hidden) return;
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (focus) button.focus();
  };
  button.addEventListener('click', () => (menu.hidden ? open() : close()));
  menu.addEventListener('change', (e) => { if (e.target.name === 'ed-theme') setTheme(e.target.value); });
  // คลิกที่ตัวเลือก (เมาส์/แตะ) = เลือกแล้วปิด · ลูกศรบนคีย์บอร์ด = เลือกโดยยังเปิดอยู่ · Enter/Esc = ปิด
  menu.addEventListener('click', (e) => { if (e.target.closest('label') && e.detail > 0) setTimeout(() => close(), 0); });
  menu.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); close(); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  document.addEventListener('pointerdown', (e) => { if (!wrap.contains(e.target)) close({ focus: false }); });
  menu.addEventListener('focusout', (e) => { if (!wrap.contains(e.relatedTarget) && e.relatedTarget) close({ focus: false }); });
  // ธีมเปลี่ยนจากแท็บอื่น → ตามด้วย
  window.addEventListener('storage', (e) => {
    if (e.key !== THEME_KEY || !IDS.includes(e.newValue)) return;
    setTheme(e.newValue);
    const input = qs(`input[value="${e.newValue}"]`, menu);
    if (input) input.checked = true;
  });
}
