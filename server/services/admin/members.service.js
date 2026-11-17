'use strict';

/**
 * server/services/admin/members.service.js — สมาชิก (Phase 8.5)
 * ---------------------------------------------------------------------------
 *   list()          ค้นหาชื่อ/อีเมล/เบอร์ · กรองสถานะ/บทบาท · คะแนนคงเหลือ · จำนวนคำสั่งซื้อ · ยอดซื้อที่ชำระแล้ว
 *   detail()        ข้อมูลบัญชี + คะแนน + คำสั่งซื้อ/การจองล่าสุด + ประวัติคะแนน
 *   setStatus()     ระงับ/เปิดบัญชี (เหตุผลบังคับ) · ระงับ = token_version + 1 → ทุกอุปกรณ์ออกจากระบบทันที
 *                   ห้ามระงับบัญชีผู้ดูแล (รวมถึงตัวเอง)
 *   adjustPoints()  ปรับคะแนน ± (เหตุผลบังคับ) → point_transactions type adjust · หักแบบมีเงื่อนไข ไม่ให้ติดลบ
 * ไม่มีการแก้รหัสผ่าน/อีเมลของสมาชิกจากหลังร้าน (สมาชิกจัดการเอง)
 */

const AppError = require('../../utils/AppError');
const time = require('../../utils/storeTime');
const { likeContains, num, int } = require('./common');

function createAdminMembersService({ db, audit, now = () => new Date(), timezone = '+07:00' }) {
  const stamp = (d = now()) => time.toDb(d, timezone);
  const iso = (v) => time.iso(v, timezone);

  async function list({ q, status, role = 'member', page = 1, limit = 30 } = {}) {
    const where = ['u.role = ?'];
    const params = [role];
    if (status) { where.push('u.status = ?'); params.push(status); }
    if (q) {
      const like = likeContains(q);
      where.push(`(u.email LIKE ? ESCAPE '!' OR u.first_name LIKE ? ESCAPE '!' OR u.last_name LIKE ? ESCAPE '!' OR u.phone LIKE ? ESCAPE '!')`);
      params.push(like, like, like, like);
    }
    const sqlWhere = `WHERE ${where.join(' AND ')}`;
    const [{ n }] = await db.query(`SELECT COUNT(*) AS n FROM users u ${sqlWhere}`, params);
    const rows = await db.query(
      `SELECT u.id, u.role, u.first_name, u.last_name, u.email, u.phone, u.status, u.birth_date, u.last_login_at, u.created_at,
              COALESCE(la.points_balance, 0) AS points,
              (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count,
              (SELECT COALESCE(SUM(o.total_amount), 0) FROM orders o WHERE o.user_id = u.id AND o.payment_status = 'paid') AS spent
         FROM users u LEFT JOIN loyalty_accounts la ON la.user_id = u.id
         ${sqlWhere}
        ORDER BY u.created_at DESC, u.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit],
    );
    return {
      items: rows.map((u) => ({
        id: Number(u.id), role: u.role, name: `${u.first_name} ${u.last_name}`.trim(), email: u.email, phone: u.phone, status: u.status,
        points: int(u.points), orderCount: int(u.order_count), spent: num(u.spent),
        lastLoginAt: iso(u.last_login_at), memberSince: iso(u.created_at),
      })),
      meta: { page, limit, total: int(n) },
    };
  }

  async function find(run, id) {
    const u = await run.queryOne('SELECT * FROM users WHERE id = ?', [id]);
    if (!u) throw AppError.notFound('ไม่พบสมาชิกนี้', 'MEMBER_NOT_FOUND');
    return u;
  }

  async function detail(id) {
    const u = await find(db, id);
    const [acc, orders, bookings, points, [{ n: addresses }]] = await Promise.all([
      db.queryOne('SELECT * FROM loyalty_accounts WHERE user_id = ?', [id]),
      db.query('SELECT order_number, status, payment_status, total_amount, placed_at, channel FROM orders WHERE user_id = ? ORDER BY placed_at DESC, id DESC LIMIT 10', [id]),
      db.query(`SELECT bk.booking_number, bk.status, bk.pickup_date, bk.pickup_time, p.name FROM bookings bk JOIN product_variants pv ON pv.id = bk.variant_id
                  JOIN products p ON p.id = pv.product_id WHERE bk.user_id = ? ORDER BY bk.created_at DESC, bk.id DESC LIMIT 10`, [id]),
      db.query(`SELECT pt.type, pt.points, pt.balance_after, pt.description, pt.created_at, c.first_name AS by_first, c.last_name AS by_last, c.role AS by_role
                  FROM point_transactions pt LEFT JOIN users c ON c.id = pt.created_by
                 WHERE pt.user_id = ? ORDER BY pt.created_at DESC, pt.id DESC LIMIT 20`, [id]),
      db.query('SELECT COUNT(*) AS n FROM addresses WHERE user_id = ?', [id]),
    ]);
    const [{ spent }] = await db.query("SELECT COALESCE(SUM(total_amount), 0) AS spent FROM orders WHERE user_id = ? AND payment_status = 'paid'", [id]);
    return {
      member: {
        id: Number(u.id), role: u.role, firstName: u.first_name, lastName: u.last_name, email: u.email, phone: u.phone, status: u.status,
        birthDate: u.birth_date ? time.fromDb(u.birth_date, timezone).slice(0, 10) : null,
        lastLoginAt: iso(u.last_login_at), memberSince: iso(u.created_at), addressCount: int(addresses), spent: num(spent),
      },
      loyalty: { balance: int(acc && acc.points_balance), lifetimeEarned: int(acc && acc.lifetime_earned), lifetimeRedeemed: int(acc && acc.lifetime_redeemed) },
      orders: orders.map((o) => ({ orderNumber: o.order_number, status: o.status, paymentStatus: o.payment_status, total: num(o.total_amount), placedAt: iso(o.placed_at), channel: o.channel })),
      bookings: bookings.map((b) => ({ bookingNumber: b.booking_number, status: b.status, product: b.name, pickupDate: time.fromDb(b.pickup_date, timezone).slice(0, 10), pickupTime: String(b.pickup_time).slice(0, 5) })),
      pointHistory: points.map((p) => ({
        type: p.type, points: Number(p.points), balanceAfter: int(p.balance_after), description: p.description, at: iso(p.created_at),
        by: p.by_role === 'admin' ? `${p.by_first} ${p.by_last}`.trim() : p.by_role ? 'สมาชิก' : 'ระบบ',
      })),
    };
  }

  async function setStatus(id, { status, reason }, { adminId, ip }) {
    if (!reason || String(reason).trim().length < 3) throw AppError.validation([{ field: 'reason', message: 'กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร' }]);
    await db.withTransaction(async (tx) => {
      const u = await find(tx, id);
      if (u.role === 'admin' || Number(u.id) === Number(adminId)) throw AppError.forbidden('ระงับบัญชีผู้ดูแลจากหน้านี้ไม่ได้', 'ADMIN_PROTECTED');
      if (u.status === status) throw AppError.conflict(status === 'suspended' ? 'บัญชีนี้ถูกระงับอยู่แล้ว' : 'บัญชีนี้เปิดใช้งานอยู่แล้ว', 'MEMBER_STATE');
      // ระงับ: เพิ่ม token_version → JWT เดิมทุกอุปกรณ์ใช้ไม่ได้ทันที (middleware/auth ตรวจทุก request)
      await tx.query(`UPDATE users SET status = ?, ${status === 'suspended' ? 'token_version = token_version + 1, ' : ''}updated_at = ? WHERE id = ? AND status <> ?`,
        [status, stamp(), id, status]);
      await audit.log(tx, { adminId, ip, action: status === 'suspended' ? 'member.suspend' : 'member.activate', entityType: 'user', entityId: Number(id), details: { email: u.email, reason } });
    });
    return detail(id);
  }

  async function adjustPoints(id, { points, reason }, { adminId, ip }) {
    if (!Number.isInteger(points) || points === 0) throw AppError.validation([{ field: 'points', message: 'จำนวนคะแนนต้องเป็นจำนวนเต็มที่ไม่ใช่ 0' }]);
    if (!reason || String(reason).trim().length < 3) throw AppError.validation([{ field: 'reason', message: 'กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร' }]);
    await db.withTransaction(async (tx) => {
      const u = await find(tx, id);
      if (u.role !== 'member') throw AppError.conflict('ปรับคะแนนได้เฉพาะบัญชีสมาชิก', 'MEMBER_STATE');
      if (!(await tx.queryOne('SELECT user_id FROM loyalty_accounts WHERE user_id = ?', [id]))) {
        await tx.query('INSERT INTO loyalty_accounts (user_id, points_balance, lifetime_earned, lifetime_redeemed) VALUES (?, 0, 0, 0)', [id]);
      }
      const r = points > 0
        ? await tx.query('UPDATE loyalty_accounts SET points_balance = points_balance + ?, lifetime_earned = lifetime_earned + ? WHERE user_id = ?', [points, points, id])
        : await tx.query('UPDATE loyalty_accounts SET points_balance = points_balance - ? WHERE user_id = ? AND points_balance >= ?', [-points, id, -points]);
      if (Number(r.affectedRows) !== 1) {
        const acc = await tx.queryOne('SELECT points_balance FROM loyalty_accounts WHERE user_id = ?', [id]);
        throw AppError.conflict(`หักได้ไม่เกินคะแนนคงเหลือ (${int(acc.points_balance)} คะแนน)`, 'POINTS_INSUFFICIENT', [{ field: 'points', message: `หักได้ไม่เกิน ${int(acc.points_balance)}` }]);
      }
      const { points_balance: balance } = await tx.queryOne('SELECT points_balance FROM loyalty_accounts WHERE user_id = ?', [id]);
      await tx.query(
        `INSERT INTO point_transactions (user_id, type, points, balance_after, reference_type, reference_id, description, created_by, created_at)
         VALUES (?, 'adjust', ?, ?, 'admin', NULL, ?, ?, ?)`,
        [id, points, balance, `ร้านปรับคะแนน: ${reason}`.slice(0, 255), adminId, stamp()],
      );
      await audit.log(tx, { adminId, ip, action: 'member.points', entityType: 'user', entityId: Number(id), details: { email: u.email, points, balance: int(balance), reason } });
    });
    return detail(id);
  }

  return { list, detail, setStatus, adjustPoints };
}

module.exports = { createAdminMembersService };
