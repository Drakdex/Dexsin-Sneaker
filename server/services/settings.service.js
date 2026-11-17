'use strict';

/**
 * server/services/settings.service.js — อ่าน store_settings ทั้งหมด (รวมค่าภายใน) แปลงชนิดแล้ว
 * ใช้ใน service ฝั่ง server เท่านั้น — หน้าเว็บอ่านได้เฉพาะ is_public ผ่าน /api/v1/settings/public
 */

function parseSetting(value, type) {
  if (value === null || value === undefined) return null;
  if (type === 'number') { const n = Number(value); return Number.isFinite(n) ? n : null; }
  if (type === 'boolean') return value === 'true' || value === '1';
  if (type === 'json') { try { return JSON.parse(value); } catch { return null; } }
  return String(value);
}

/** ค่าที่ยังเป็นข้อความตัวอย่าง เช่น "[ตั้งค่าเบอร์โทร]" ถือว่ายังไม่ได้ตั้งค่า */
function isConfigured(value) {
  if (value === null || value === undefined) return false;
  const s = typeof value === 'string' ? value.trim() : JSON.stringify(value);
  return s !== '' && !/^\[.*\]$/.test(s) && !s.includes('[ตั้งค่า');
}

function createSettings(db) {
  return async function settings() {
    const rows = await db.query('SELECT setting_key, setting_value, value_type FROM store_settings');
    const out = {};
    for (const r of rows) out[r.setting_key] = parseSetting(r.setting_value, r.value_type);
    return out;
  };
}

module.exports = { createSettings, parseSetting, isConfigured };
