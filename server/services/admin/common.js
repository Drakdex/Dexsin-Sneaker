'use strict';

/**
 * server/services/admin/common.js — ตัวช่วยที่ service ฝั่งผู้ดูแลใช้ร่วมกัน
 * SQL ทุกตัวต้องรันได้ทั้ง MySQL และ SQLite
 */

/** escape อักขระพิเศษของ LIKE ด้วย '!' — ใช้คู่กับ `LIKE ? ESCAPE '!'` (แบบเดียวกับ catalog.service) */
function likeContains(term) {
  return `%${String(term).replace(/[!%_]/g, (ch) => `!${ch}`)}%`;
}

const num = (v) => (v === null || v === undefined ? null : Number(v));
const int = (v) => Number(v) || 0;
const truthy = (v) => v === 1 || v === true || v === '1';

/** ช่วงวันที่ (เวลาร้าน) → ขอบเขต DATETIME แบบ string */
const dayStart = (ymd) => `${ymd} 00:00:00`;
const dayEnd = (ymd) => `${ymd} 23:59:59`;

module.exports = { likeContains, num, int, truthy, dayStart, dayEnd };
