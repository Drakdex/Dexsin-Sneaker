'use strict';

/**
 * server/services/admin/audit.js — บันทึกการกระทำของผู้ดูแล (admin_activity_logs)
 * ---------------------------------------------------------------------------
 * เรียกภายใน transaction เดียวกับการเปลี่ยนข้อมูล → ถ้าบันทึกไม่ได้ การเปลี่ยนแปลงทั้งหมด ROLLBACK
 *   await audit.log(tx, { adminId, action: 'payment.approve', entityType: 'order', entityId, details: { orderNumber }, ip })
 * action ตั้งชื่อแบบ <โดเมน>.<การกระทำ> · details เก็บเป็น JSON (จำกัด 4,000 ตัวอักษร ไม่เก็บรหัสผ่าน/ไฟล์)
 */

const time = require('../../utils/storeTime');

const ACTION_RE = /^[a-z_]+\.[a-z_]+$/;

function createAudit({ now = () => new Date(), timezone = '+07:00' } = {}) {
  async function log(tx, { adminId, action, entityType, entityId = null, details = null, ip = null }) {
    if (!ACTION_RE.test(action)) throw new Error(`audit: action ไม่ถูกต้อง "${action}"`);
    const json = details === null || details === undefined ? null : JSON.stringify(details).slice(0, 4000);
    await tx.query(
      `INSERT INTO admin_activity_logs (admin_id, action, entity_type, entity_id, details, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [adminId, action, String(entityType).slice(0, 40), entityId, json, ip ? String(ip).slice(0, 45) : null, time.toDb(now(), timezone)],
    );
  }

  return { log };
}

/** ข้อมูลผู้กระทำจาก request (id จาก session เท่านั้น) */
const actor = (req) => ({ adminId: req.user.id, ip: req.ip || null });

module.exports = { createAudit, actor };
