/**
 * public/assets/js/pages/error.js — หน้า 404
 * แสดง path ที่ผู้ใช้เปิด (ผ่าน textContent จึงไม่เกิด XSS) และปุ่มย้อนกลับ
 */

import { initEditorial } from '../core/editorial-motion.js';
import { initThemeSwitcher } from '../core/theme.js';

initEditorial();
initThemeSwitcher(); // 12.3 — หน้านี้ไม่ใช้ initSite() (ไม่เรียก API)

const pathEl = document.querySelector('[data-err-path]');
if (pathEl) {
  let path = window.location.pathname;
  try { path = decodeURIComponent(path); } catch { /* URL เข้ารหัสผิดรูปแบบ — แสดงตามเดิม */ }
  pathEl.textContent = `ที่อยู่ที่เปิด: ${path.slice(0, 120)}`;
}

const back = document.querySelector('[data-err-back]');
if (back) {
  const cameFromSite = document.referrer && new URL(document.referrer).origin === window.location.origin;
  if (!cameFromSite && window.history.length <= 1) back.hidden = true;
  back.addEventListener('click', () => {
    if (cameFromSite || window.history.length > 1) window.history.back();
    else window.location.href = '/';
  });
}
