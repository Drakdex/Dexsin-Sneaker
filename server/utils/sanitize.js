'use strict';

/**
 * server/utils/sanitize.js
 * ---------------------------------------------------------------------------
 * กลยุทธ์ป้องกัน XSS ของ Dexsin Sneaker (Defense in depth):
 *   1. Validate input ทุกตัว (utils/validator.js)
 *   2. เก็บข้อความดิบใน DB (ไม่ encode ซ้ำซ้อน) แต่ "escape ตอนแสดงผล"
 *   3. Frontend แสดงข้อความผู้ใช้ด้วย textContent / ฟังก์ชัน escapeHtml เท่านั้น ห้ามใช้ innerHTML กับข้อมูลดิบ
 *   4. Content-Security-Policy ไม่อนุญาต inline script (ตั้งใน app.js)
 *   5. Cookie ที่เก็บ JWT เป็น httpOnly → JavaScript อ่านไม่ได้แม้มี XSS
 *
 * ฟังก์ชันในไฟล์นี้ใช้เมื่อ server ต้องสร้าง HTML/ข้อความเอง เช่น อีเมล, Export รายงาน
 */

const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;',
};

function escapeHtml(input) {
  if (input === null || input === undefined) return '';
  return String(input).replace(/[&<>"'`]/g, (ch) => HTML_ESCAPES[ch]);
}

/**
 * ป้องกัน CSV/Excel formula injection เวลา Export รายงาน
 * ค่าที่ขึ้นต้นด้วย = + - @ tab CR จะถูกเติม ' ข้างหน้า
 */
function escapeCsvCell(input) {
  if (input === null || input === undefined) return '';
  let s = String(input);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * escape อักขระพิเศษของ LIKE (% _ \) ก่อนใช้กับ placeholder
 *   query('... WHERE name LIKE ?', [`%${escapeLike(term)}%`])
 */
function escapeLike(input) {
  return String(input).replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * สร้าง slug จากข้อความ (รองรับเฉพาะ a-z 0-9 — ภาษาไทยถูกตัดออก)
 */
function slugify(input) {
  return String(input)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 200);
}

module.exports = { escapeHtml, escapeCsvCell, escapeLike, slugify };
