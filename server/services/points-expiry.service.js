'use strict';

/**
 * server/services/points-expiry.service.js — คะแนนหมดอายุอัตโนมัติ (Phase 11.3)
 * ---------------------------------------------------------------------------
 * คะแนนที่ได้จากการซื้อมี expires_at (ตาม loyalty_rules.points_expiry_days ตอนชำระเงิน) · คะแนนที่ไม่มี expires_at ไม่หมดอายุ
 * หลักคิด FIFO ตามวันหมดอายุ: คะแนนที่ใช้/หักไปแล้วถือว่าใช้จากก้อนที่หมดอายุก่อนเสมอ (ผลดีต่อสมาชิก)
 *   หมดอายุค้างตัด = max(0, ผลรวมก้อนบวกที่หมดอายุแล้ว − ผลรวมรายการลบทั้งหมด) และไม่เกินคะแนนคงเหลือ
 *   รายการ 'expire' ที่ตัดไปแล้วนับเป็นรายการลบ → เรียกซ้ำกี่ครั้งก็ไม่ตัดซ้ำ (idempotent)
 * เรียกจาก: งานตั้งเวลา (startCommerceJobs ทุก 5 นาที + ตอนเปิด server) · ก่อนแสดงคะแนนสมาชิก · ใน transaction แลกรางวัล
 */

const time = require('../utils/storeTime');
const { lockMember } = require('./locks');

const SOON_DAYS = 30;

function createPointsExpiryService({ db, now = () => new Date(), timezone = '+07:00' }) {
  const stamp = (d = now()) => time.toDb(d, timezone);

  /** คำนวณ + ตัดคะแนนหมดอายุของสมาชิก 1 คน ภายใน transaction ที่มีอยู่ (ต้อง lockMember ก่อนเรียก) → จำนวนที่ตัด */
  async function expireUserTx(tx, userId, at = stamp()) {
    const row = await tx.queryOne(
      `SELECT COALESCE(SUM(CASE WHEN points > 0 AND expires_at IS NOT NULL AND expires_at <= ? THEN points ELSE 0 END), 0) AS expired,
              COALESCE(SUM(CASE WHEN points < 0 THEN -points ELSE 0 END), 0) AS spent
         FROM point_transactions WHERE user_id = ?`, [at, userId]);
    const owed = Number(row.expired) - Number(row.spent);
    if (owed <= 0) return 0;
    const acc = await tx.queryOne('SELECT points_balance FROM loyalty_accounts WHERE user_id = ?', [userId]);
    const cut = Math.min(owed, acc ? Number(acc.points_balance) : 0);
    if (cut <= 0) return 0;
    const r = await tx.query('UPDATE loyalty_accounts SET points_balance = points_balance - ? WHERE user_id = ? AND points_balance >= ?', [cut, userId, cut]);
    if (Number(r.affectedRows) !== 1) return 0;
    const { points_balance: left } = await tx.queryOne('SELECT points_balance FROM loyalty_accounts WHERE user_id = ?', [userId]);
    await tx.query(
      `INSERT INTO point_transactions (user_id, type, points, balance_after, reference_type, reference_id, description, created_by, created_at)
       VALUES (?, 'expire', ?, ?, 'system', NULL, ?, NULL, ?)`,
      [userId, -cut, left, `คะแนนหมดอายุ ${cut.toLocaleString('th-TH')} คะแนน`, at]);
    return cut;
  }

  /** ตัดคะแนนหมดอายุของสมาชิก 1 คน (transaction ของตัวเอง) */
  async function expireUser(userId) {
    return db.withTransaction(async (tx) => {
      await lockMember(tx, userId);
      return expireUserTx(tx, userId);
    });
  }

  /** งานตั้งเวลา: หาสมาชิกที่มีคะแนนหมดอายุค้างตัด แล้วตัดทีละคน → { members, points } */
  async function expireAll({ batch = 500 } = {}) {
    const at = stamp();
    const due = await db.query(
      `SELECT user_id FROM point_transactions GROUP BY user_id
       HAVING SUM(CASE WHEN points > 0 AND expires_at IS NOT NULL AND expires_at <= ? THEN points ELSE 0 END)
            > SUM(CASE WHEN points < 0 THEN -points ELSE 0 END)
       ORDER BY user_id LIMIT ?`, [at, batch]);
    let members = 0;
    let points = 0;
    for (const { user_id: userId } of due) {
      const cut = await expireUser(Number(userId));
      if (cut > 0) { members += 1; points += cut; }
    }
    return { members, points };
  }

  /**
   * คะแนนที่จะหมดอายุเร็ว ๆ นี้ (ภายใน SOON_DAYS วัน) ของสมาชิก — ใช้ FIFO เดียวกับการตัด
   * → { points, earliestAt (ISO) } หรือ null
   */
  async function upcoming(userId, { days = SOON_DAYS } = {}) {
    const at = stamp();
    const until = stamp(time.addMinutes(now(), days * 1440));
    const lots = await db.query(
      `SELECT points, expires_at FROM point_transactions WHERE user_id = ? AND points > 0
        ORDER BY CASE WHEN expires_at IS NULL THEN 1 ELSE 0 END, expires_at, id`, [userId]);
    const [{ spent }] = await db.query('SELECT COALESCE(SUM(-points), 0) AS spent FROM point_transactions WHERE user_id = ? AND points < 0', [userId]);
    let left = Number(spent);
    let total = 0;
    let earliest = null;
    for (const l of lots) {
      const used = Math.min(left, Number(l.points));
      left -= used;
      const remain = Number(l.points) - used;
      if (remain <= 0 || l.expires_at === null) continue;
      const exp = time.fromDb(l.expires_at, timezone);
      if (exp > at && exp <= until) {
        total += remain;
        if (!earliest) earliest = l.expires_at;
      }
    }
    return total > 0 ? { points: total, earliestAt: time.iso(earliest, timezone), withinDays: days } : null;
  }

  return { expireUserTx, expireUser, expireAll, upcoming };
}

module.exports = { createPointsExpiryService, SOON_DAYS };
