'use strict';

/**
 * server/services/rewards.service.js — แลกคะแนนสะสม · คูปองของฉัน · สิทธิ์วันเกิด (Phase 7)
 * ---------------------------------------------------------------------------
 *   catalog()     ของรางวัลที่เปิดอยู่ + คะแนนคงเหลือ + สิทธิ์ที่ยังแลกได้
 *   redeem()      transaction เดียว: หักคะแนนแบบมีเงื่อนไข (ไม่ติดลบ) · ตัดสต็อกรางวัล · จำกัดสิทธิ์ต่อคน
 *                 รางวัลแบบคูปอง → สร้าง promotions ส่วนตัว (assigned_user_id) ใช้ได้ 1 ครั้ง
 *                 รางวัลแบบของจริง → สถานะ pending ให้ร้านจัดเตรียม (Phase 8)
 *   coupons()     คูปองส่วนตัวที่ยังใช้ได้
 *   redemptions() ประวัติการแลก
 *   birthday()    สถานะสิทธิ์วันเกิดของปีนี้
 */

const AppError = require('../utils/AppError');
const time = require('../utils/storeTime');
const { randomCode, birthdayInScope } = require('./checkout.service');
const { lockMember } = require('./locks');
const { createPointsExpiryService } = require('./points-expiry.service');

const truthy = (v) => v === 1 || v === true;

function createRewardsService({ db, now = () => new Date(), timezone = '+07:00' }) {
  const stamp = (d = now()) => time.toDb(d, timezone);
  const expiry = createPointsExpiryService({ db, now, timezone });

  async function balance(run, userId) {
    const r = await run.queryOne('SELECT points_balance, lifetime_earned, lifetime_redeemed FROM loyalty_accounts WHERE user_id = ?', [userId]);
    return r ? Number(r.points_balance) : 0;
  }

  const live = (r, at) => truthy(r.is_active)
    && (!r.starts_at || time.fromDb(r.starts_at, timezone) <= at)
    && (!r.ends_at || time.fromDb(r.ends_at, timezone) > at);

  async function catalog(userId) {
    await expiry.expireUser(userId);
    const at = stamp();
    const [rows, used, points] = await Promise.all([
      db.query('SELECT * FROM rewards ORDER BY sort_order, id'),
      db.query("SELECT reward_id, COUNT(*) AS n FROM reward_redemptions WHERE user_id = ? AND status <> 'cancelled' GROUP BY reward_id", [userId]),
      balance(db, userId),
    ]);
    const usedMap = new Map(used.map((u) => [Number(u.reward_id), Number(u.n)]));
    return {
      points,
      rewards: rows.filter((r) => live(r, at)).map((r) => {
        const mine = usedMap.get(Number(r.id)) || 0;
        let reason = null;
        if (r.stock_quantity !== null && Number(r.stock_quantity) <= 0) reason = 'ของรางวัลหมดแล้ว';
        else if (r.per_user_limit !== null && mine >= Number(r.per_user_limit)) reason = 'แลกครบสิทธิ์แล้ว';
        else if (points < Number(r.points_required)) reason = `ต้องการอีก ${(Number(r.points_required) - points).toLocaleString('th-TH')} คะแนน`;
        return {
          id: Number(r.id),
          name: r.name,
          description: r.description,
          type: r.reward_type,
          pointsRequired: Number(r.points_required),
          coupon: r.reward_type === 'coupon' ? {
            discountType: r.coupon_discount_type,
            discountValue: Number(r.coupon_discount_value),
            validDays: Number(r.coupon_valid_days),
            minOrder: Number(r.coupon_min_order || 0),
          } : null,
          remaining: r.stock_quantity === null ? null : Number(r.stock_quantity),
          perUserLimit: r.per_user_limit === null ? null : Number(r.per_user_limit),
          redeemedByMe: mine,
          canRedeem: reason === null,
          reason,
        };
      }),
    };
  }

  async function redeem(userId, rewardId) {
    const result = await db.withTransaction(async (tx) => {
      // 10.2: กดแลกซ้ำพร้อมกัน → คำขอที่ 2 รอ แล้วนับสิทธิ์ต่อคน (per_user_limit) รวมรายการที่เพิ่งแลกด้วย
      await lockMember(tx, userId);
      const at = now();
      await expiry.expireUserTx(tx, userId, stamp(at)); // 11.3 คะแนนที่หมดอายุแล้วใช้แลกไม่ได้
      const r = await tx.queryOne('SELECT * FROM rewards WHERE id = ?', [rewardId]);
      if (!r || !live(r, stamp(at))) throw AppError.notFound('ไม่พบของรางวัลนี้', 'REWARD_NOT_FOUND');
      if (r.per_user_limit !== null) {
        const [{ n }] = await tx.query("SELECT COUNT(*) AS n FROM reward_redemptions WHERE user_id = ? AND reward_id = ? AND status <> 'cancelled'", [userId, r.id]);
        if (Number(n) >= Number(r.per_user_limit)) throw AppError.conflict('คุณแลกของรางวัลนี้ครบสิทธิ์แล้ว', 'REWARD_USER_LIMIT');
      }
      if (r.stock_quantity !== null) {
        const s = await tx.query('UPDATE rewards SET stock_quantity = stock_quantity - 1 WHERE id = ? AND stock_quantity > 0', [r.id]);
        if (Number(s.affectedRows) !== 1) throw AppError.conflict('ของรางวัลหมดแล้ว', 'REWARD_OUT_OF_STOCK');
      }
      const cost = Number(r.points_required);
      const d = await tx.query(
        'UPDATE loyalty_accounts SET points_balance = points_balance - ?, lifetime_redeemed = lifetime_redeemed + ? WHERE user_id = ? AND points_balance >= ?',
        [cost, cost, userId, cost],
      );
      if (Number(d.affectedRows) !== 1) throw AppError.conflict('คะแนนสะสมไม่พอ', 'POINTS_INSUFFICIENT');

      let promotionId = null;
      let couponCode = null;
      if (r.reward_type === 'coupon') {
        const ends = stamp(time.addMinutes(at, Number(r.coupon_valid_days) * 1440));
        for (let attempt = 0; attempt < 5 && promotionId === null; attempt += 1) {
          couponCode = `RW${randomCode(8)}`;
          try {
            const p = await tx.query(
              `INSERT INTO promotions (name, description, code, discount_type, discount_value, max_discount_amount, min_order_amount, applies_to,
                                       starts_at, ends_at, usage_limit_total, usage_limit_per_user, used_count, assigned_user_id, is_active, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, NULL, ?, 'all', ?, ?, 1, 1, 0, ?, 1, ?, ?)`,
              [r.name, 'คูปองจากการแลกคะแนนสะสม', couponCode, r.coupon_discount_type, r.coupon_discount_value,
                Number(r.coupon_min_order || 0), stamp(at), ends, userId, stamp(at), stamp(at)],
            );
            promotionId = Number(p.insertId);
          } catch (error) {
            if (error.code !== 'ER_DUP_ENTRY') throw error;
          }
        }
        if (promotionId === null) throw new Error('สร้างคูปองไม่สำเร็จ');
      }

      let redemptionId = null;
      let code = null;
      for (let attempt = 0; attempt < 5 && redemptionId === null; attempt += 1) {
        code = `RD${randomCode(8)}`;
        try {
          const x = await tx.query(
            `INSERT INTO reward_redemptions (redemption_code, user_id, reward_id, points_spent, status, promotion_id, fulfilled_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [code, userId, r.id, cost, promotionId ? 'fulfilled' : 'pending', promotionId, promotionId ? stamp(at) : null, stamp(at), stamp(at)],
          );
          redemptionId = Number(x.insertId);
        } catch (error) {
          if (error.code !== 'ER_DUP_ENTRY') throw error;
        }
      }
      if (redemptionId === null) throw new Error('สร้างรหัสการแลกไม่สำเร็จ');

      const left = await balance(tx, userId);
      await tx.query(
        `INSERT INTO point_transactions (user_id, type, points, balance_after, reference_type, reference_id, description, created_by, created_at)
         VALUES (?, 'redeem', ?, ?, 'reward_redemption', ?, ?, ?, ?)`,
        [userId, -cost, left, redemptionId, `แลก ${r.name}`, userId, stamp(at)],
      );
      return { redemptionCode: code, reward: r.name, type: r.reward_type, pointsSpent: cost, pointsBalance: left, couponCode };
    });
    return result;
  }

  async function coupons(userId) {
    const at = stamp();
    const rows = await db.query(
      `SELECT code, name, discount_type, discount_value, max_discount_amount, min_order_amount, starts_at, ends_at, used_count, usage_limit_total
         FROM promotions WHERE assigned_user_id = ? AND deleted_at IS NULL AND is_active = 1 AND ends_at > ? ORDER BY ends_at`,
      [userId, at],
    );
    return rows
      .filter((p) => p.usage_limit_total === null || Number(p.used_count) < Number(p.usage_limit_total))
      .map((p) => ({
        code: p.code,
        name: p.name,
        discountType: p.discount_type,
        discountValue: Number(p.discount_value),
        maxDiscount: p.max_discount_amount === null ? null : Number(p.max_discount_amount),
        minOrder: Number(p.min_order_amount),
        endsAt: time.iso(p.ends_at, timezone),
      }));
  }

  async function redemptions(userId) {
    const rows = await db.query(
      `SELECT rr.redemption_code, rr.points_spent, rr.status, rr.created_at, r.name, r.reward_type, p.code AS coupon_code
         FROM reward_redemptions rr JOIN rewards r ON r.id = rr.reward_id LEFT JOIN promotions p ON p.id = rr.promotion_id
        WHERE rr.user_id = ? ORDER BY rr.created_at DESC, rr.id DESC LIMIT 50`,
      [userId],
    );
    return rows.map((x) => ({
      code: x.redemption_code, reward: x.name, type: x.reward_type, pointsSpent: Number(x.points_spent),
      status: x.status, couponCode: x.coupon_code, createdAt: time.iso(x.created_at, timezone),
    }));
  }

  async function birthday(userId) {
    const at = now();
    const year = time.parts(at, timezone).y;
    const [user, priv] = await Promise.all([
      db.queryOne('SELECT birth_date FROM users WHERE id = ?', [userId]),
      db.queryOne('SELECT * FROM birthday_privileges WHERE is_active = 1 ORDER BY id LIMIT 1'),
    ]);
    if (!priv) return { privilege: null, state: 'none' };
    const birth = user && user.birth_date ? time.fromDb(user.birth_date, timezone).slice(0, 10) : null;
    const claims = await db.query('SELECT benefit_type FROM birthday_claims WHERE user_id = ? AND privilege_id = ? AND claim_year = ?', [userId, priv.id, year]);
    const claimed = new Set(claims.map((c) => c.benefit_type));
    let state = 'no_birth_date';
    if (birth) state = birthdayInScope(birth, priv.valid_scope, at, timezone) ? 'in_window' : 'outside_window';
    return {
      privilege: {
        name: priv.name,
        description: priv.description,
        scope: priv.valid_scope,
        discountType: priv.discount_type,
        discountValue: priv.discount_value === null ? null : Number(priv.discount_value),
        maxDiscount: priv.max_discount_amount === null ? null : Number(priv.max_discount_amount),
        minOrder: Number(priv.min_order_amount),
        bonusPoints: Number(priv.bonus_points),
        stackable: truthy(priv.stackable_with_promo),
      },
      state,
      year,
      discountUsed: claimed.has('discount'),
      bonusReceived: claimed.has('bonus_points'),
    };
  }

  return { catalog, redeem, coupons, redemptions, birthday };
}

module.exports = { createRewardsService };
