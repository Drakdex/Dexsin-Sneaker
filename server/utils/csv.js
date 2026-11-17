'use strict';

/**
 * server/utils/csv.js — สร้างไฟล์ CSV สำหรับ Export รายงาน (Phase 9)
 *   - ขึ้นต้นด้วย UTF-8 BOM → Excel เปิดภาษาไทยได้ถูกต้อง
 *   - ครอบทุกเซลล์ที่มี , " หรือขึ้นบรรทัดด้วย "…" (escape " เป็น "")
 *   - กัน CSV/Formula injection: ข้อความที่ขึ้นต้นด้วย = + - @ tab หรือ CR จะเติม ' นำหน้า (ตัวเลขไม่แตะ)
 */

const BOM = '﻿';

function cell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** @param {Array<Array<unknown>>} rows แถวแรกคือหัวตาราง */
function toCsv(rows) {
  return BOM + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** ส่ง CSV เป็นไฟล์ดาวน์โหลด (ชื่อไฟล์ใช้เฉพาะ a-z 0-9 - _ .) */
function sendCsv(res, filename, rows) {
  const safe = String(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${safe}"`,
    'Cache-Control': 'no-store',
  });
  return res.send(toCsv(rows));
}

module.exports = { toCsv, sendCsv, cell, BOM };
