'use strict';

/**
 * server/services/admin/admins.service.js — จัดการผู้ดูแลระบบ (Phase 11.4)
 * ---------------------------------------------------------------------------
 *   list()                      ผู้ดูแลทั้งหมด (+ ระบุบัญชีของตัวเอง)
 *   grant({ email, reason })    ให้สิทธิ์ผู้ดูแลแก่ "บัญชีสมาชิกที่สมัครแล้ว" (ต้องเปิดใช้งานอยู่) — ไม่สร้างบัญชี/รหัสผ่านแทนผู้อื่น
 *   revoke(id, { reason })      ถอนสิทธิ์กลับเป็นสมาชิก — ถอนของตัวเองไม่ได้ · ต้องเหลือผู้ดูแลที่ใช้งานได้อย่างน้อย 1 คน
 *                               เพิ่ม token_version → ออกจากระบบทุกอุปกรณ์ทันที
 * ทุกการเปลี่ยนบันทึก admin_activity_logs · ล็อกแถวผู้ดูแลทั้งหมดก่อนนับ (ถอนสิทธิ์กันเองพร้อมกันต้องไม่เหลือ 0 คน)
 */

const AppError = require('../../utils/AppError');
const time = require('../../utils/storeTime');

function createAdminAdminsService({ db, audit, now = () => new Date(), timezone = '+07:00' }) {
  const stamp = () => time.toDb(now(), timezone);
  const iso = (v) => time.iso(v, timezone);
  const lockAdmins = (tx) => tx.query("UPDATE users SET token_version = token_version WHERE role = 'admin'");

  async function list(selfId) {
    const rows = await db.query(
      `SELECT id, first_name, last_name, email, status, last_login_at, created_at
         FROM users WHERE role = 'admin' ORDER BY created_at, id`);
    return rows.map((u) => ({
      id: Number(u.id), name: `${u.first_name} ${u.last_name}`.trim(), email: u.email, status: u.status,
      lastLoginAt: iso(u.last_login_at), since: iso(u.created_at), isSelf: Number(u.id) === Number(selfId),
    }));
  }

  async function grant({ email, reason }, { adminId, ip }) {
    let target = null;
    await db.withTransaction(async (tx) => {
      await lockAdmins(tx);
      const u = await tx.queryOne('SELECT id, role, status, email, first_name, last_name FROM users WHERE email = ?', [String(email).trim().toLowerCase()]);
      if (!u) throw AppError.notFound('ไม่พบบัญชีที่ใช้อีเมลนี้ — ให้ผู้นั้นสมัครสมาชิกที่หน้าร้านก่อน', 'USER_NOT_FOUND');
      if (u.role === 'admin') throw AppError.conflict('บัญชีนี้เป็นผู้ดูแลอยู่แล้ว', 'ALREADY_ADMIN');
      if (u.status !== 'active') throw AppError.conflict('บัญชีนี้ถูกระงับอยู่ เปิดใช้งานก่อนจึงให้สิทธิ์ได้', 'MEMBER_STATE');
      const at = stamp();
      const r = await tx.query("UPDATE users SET role = 'admin', updated_at = ? WHERE id = ? AND role = 'member'", [at, u.id]);
      if (Number(r.affectedRows) !== 1) throw AppError.conflict('ข้อมูลบัญชีเพิ่งเปลี่ยน กรุณาลองใหม่', 'MEMBER_STATE');
      target = { id: Number(u.id), email: u.email };
      await audit.log(tx, { adminId, ip, action: 'admin.grant', entityType: 'user', entityId: target.id, details: { email: u.email, reason } });
    });
    return { granted: target, admins: await list(adminId) };
  }

  async function revoke(id, { reason }, { adminId, ip }) {
    if (Number(id) === Number(adminId)) throw AppError.forbidden('ถอนสิทธิ์ของตัวเองไม่ได้ — ให้ผู้ดูแลคนอื่นทำ', 'ADMIN_SELF');
    await db.withTransaction(async (tx) => {
      await lockAdmins(tx);
      const u = await tx.queryOne('SELECT id, role, email FROM users WHERE id = ?', [id]);
      if (!u || u.role !== 'admin') throw AppError.notFound('ไม่พบผู้ดูแลคนนี้', 'ADMIN_NOT_FOUND');
      const [{ n }] = await tx.query("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status = 'active' AND id <> ?", [id]);
      if (Number(n) < 1) throw AppError.conflict('ต้องมีผู้ดูแลที่ใช้งานได้อย่างน้อย 1 คน', 'LAST_ADMIN');
      const at = stamp();
      await tx.query("UPDATE users SET role = 'member', token_version = token_version + 1, updated_at = ? WHERE id = ?", [at, id]);
      // สมาชิกทุกคนต้องมีบัญชีคะแนน (ผู้ดูแลที่ seed ไว้อาจยังไม่มี)
      if (!(await tx.queryOne('SELECT user_id FROM loyalty_accounts WHERE user_id = ?', [id]))) {
        await tx.query('INSERT INTO loyalty_accounts (user_id, points_balance, lifetime_earned, lifetime_redeemed) VALUES (?, 0, 0, 0)', [id]);
      }
      await audit.log(tx, { adminId, ip, action: 'admin.revoke', entityType: 'user', entityId: Number(id), details: { email: u.email, reason } });
    });
    return { admins: await list(adminId) };
  }

  return { list, grant, revoke };
}

module.exports = { createAdminAdminsService };
