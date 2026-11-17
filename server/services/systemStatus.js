'use strict';

/**
 * server/services/systemStatus.js
 * ---------------------------------------------------------------------------
 * ตรวจสถานะฐานข้อมูล: การเชื่อมต่อ + เวอร์ชันโครงสร้าง (schema_migrations)
 * ใช้โดย GET /api/v1/health และตอนเริ่ม server (server/bootstrap.js)
 */

const { REQUIRED_SCHEMA_VERSION } = require('../config/constants');

/**
 * ประเมินเวอร์ชัน schema จากรายการ migration ที่ถูกรันแล้ว (pure function)
 * @param {string[]|null} versions  null = ไม่พบตาราง schema_migrations
 * @param {string} required
 */
function evaluateSchema(versions, required = REQUIRED_SCHEMA_VERSION) {
  if (!Array.isArray(versions)) {
    return { ok: false, current: null, required, reason: 'SCHEMA_MIGRATIONS_MISSING' };
  }
  const sorted = [...versions].sort();
  const current = sorted.length ? sorted[sorted.length - 1] : null;
  const ok = sorted.includes(required);
  return { ok, current, required, reason: ok ? null : 'SCHEMA_OUTDATED' };
}

/**
 * @param {{ ping: Function, query: Function }} [db] ใส่ db จำลองได้ตอนทดสอบ
 * @returns {Promise<{connected:boolean, latencyMs:number, version:string, name:string, timeZone:string,
 *                    schema:{ok:boolean,current:string|null,required:string,reason:string|null}}>}
 */
async function getDatabaseStatus(db = require('../config/database')) {
  const info = await db.ping();
  let versions = null;
  try {
    const rows = await db.query('SELECT version FROM schema_migrations');
    versions = rows.map((r) => String(r.version));
  } catch (error) {
    if (error.code !== 'ER_NO_SUCH_TABLE') throw error;
  }
  return { ...info, schema: evaluateSchema(versions) };
}

module.exports = { evaluateSchema, getDatabaseStatus };
