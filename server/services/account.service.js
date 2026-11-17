'use strict';

/**
 * server/services/account.service.js — บัญชีสมาชิก (Phase 6)
 * ---------------------------------------------------------------------------
 *   getProfile() / updateProfile()   ชื่อ เบอร์โทร วันเกิด (ตั้งวันเกิดได้ครั้งเดียว — กันเปลี่ยนเพื่อรับสิทธิ์วันเกิดซ้ำ)
 *   listAddresses() / createAddress() / updateAddress() / deleteAddress() / setDefaultAddress()
 *                                    สูงสุด 10 ที่อยู่ · ที่อยู่หลักมีได้ 1 รายการ · แก้ได้เฉพาะของตัวเอง
 *   loyalty()                        คะแนนคงเหลือ สะสมทั้งหมด และประวัติล่าสุด
 *
 * ทุก query ระบุ user_id ของผู้ที่ login เสมอ (กันการแก้ข้อมูลของผู้อื่นด้วยการเดา id)
 */

const AppError = require('../utils/AppError');
const { toDbDateTime } = require('./auth.service');
const { createPointsExpiryService } = require('./points-expiry.service');

const MAX_ADDRESSES = 10;
const pad = (n) => String(n).padStart(2, '0');

function toDate(value, timezone) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return toDbDateTime(value, timezone).slice(0, 10);
  return String(value).slice(0, 10);
}

function toIso(value, timezone) {
  if (value === null || value === undefined) return null;
  const s = value instanceof Date ? toDbDateTime(value, timezone) : String(value).slice(0, 19);
  return `${s.replace(' ', 'T')}${timezone}`;
}

function toAddress(r) {
  return {
    id: Number(r.id),
    label: r.label,
    recipientName: r.recipient_name,
    phone: r.phone,
    line1: r.address_line1,
    line2: r.address_line2,
    subdistrict: r.subdistrict,
    district: r.district,
    province: r.province,
    postalCode: r.postal_code,
    isDefault: r.is_default === 1 || r.is_default === true,
  };
}

function createAccountService({ db, now = () => new Date(), timezone = '+07:00' }) {
  const expiry = createPointsExpiryService({ db, now, timezone });
  const today = () => toDbDateTime(now(), timezone).slice(0, 10);

  async function getProfile(userId) {
    const u = await db.queryOne(
      `SELECT u.id, u.role, u.first_name, u.last_name, u.email, u.phone, u.birth_date, u.birth_date_set_at, u.created_at,
              la.points_balance
         FROM users u LEFT JOIN loyalty_accounts la ON la.user_id = u.id
        WHERE u.id = ? LIMIT 1`,
      [userId],
    );
    if (!u) throw AppError.unauthorized();
    return {
      id: Number(u.id),
      role: u.role,
      firstName: u.first_name,
      lastName: u.last_name,
      email: u.email,
      phone: u.phone,
      birthDate: toDate(u.birth_date, timezone),
      birthDateLocked: u.birth_date_set_at !== null && u.birth_date_set_at !== undefined,
      memberSince: toDate(u.created_at, timezone),
      points: Number(u.points_balance) || 0,
    };
  }

  async function updateProfile(userId, { firstName, lastName, phone, birthDate }) {
    const current = await getProfile(userId);
    if (birthDate !== undefined && birthDate !== null && birthDate !== current.birthDate) {
      if (current.birthDateLocked) {
        throw AppError.validation([{ field: 'birthDate', message: 'ตั้งวันเกิดได้ครั้งเดียว หากต้องการแก้ไขกรุณาติดต่อร้าน' }]);
      }
      const [y, m, d] = birthDate.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      const valid = dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
      if (!valid || birthDate > today() || y < 1900) {
        throw AppError.validation([{ field: 'birthDate', message: 'วันเกิดไม่ถูกต้อง' }]);
      }
    }
    const sets = ['first_name = ?', 'last_name = ?', 'phone = ?'];
    const params = [firstName, lastName, phone || null];
    if (birthDate && !current.birthDateLocked && birthDate !== current.birthDate) {
      sets.push('birth_date = ?', 'birth_date_set_at = ?');
      params.push(birthDate, toDbDateTime(now(), timezone));
    }
    await db.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...params, userId]);
    return getProfile(userId);
  }

  // ---------------------------------------------------------------- addresses
  async function listAddresses(userId) {
    const rows = await db.query(
      `SELECT id, label, recipient_name, phone, address_line1, address_line2, subdistrict, district, province, postal_code, is_default
         FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id ASC`,
      [userId],
    );
    return rows.map(toAddress);
  }

  const addressParams = (a) => [a.label || null, a.recipientName, a.phone, a.line1, a.line2 || null, a.subdistrict, a.district, a.province, a.postalCode];

  async function createAddress(userId, a) {
    return db.withTransaction(async (tx) => {
      const [{ n }] = await tx.query('SELECT COUNT(*) AS n FROM addresses WHERE user_id = ?', [userId]);
      if (Number(n) >= MAX_ADDRESSES) throw AppError.conflict(`บันทึกที่อยู่ได้สูงสุด ${MAX_ADDRESSES} รายการ`, 'ADDRESS_LIMIT');
      const makeDefault = a.isDefault === true || Number(n) === 0;
      if (makeDefault) await tx.query('UPDATE addresses SET is_default = 0 WHERE user_id = ?', [userId]);
      const r = await tx.query(
        `INSERT INTO addresses (user_id, label, recipient_name, phone, address_line1, address_line2, subdistrict, district, province, postal_code, is_default)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [userId, ...addressParams(a), makeDefault ? 1 : 0],
      );
      return Number(r.insertId);
    }).then(() => listAddresses(userId));
  }

  async function ownAddress(tx, userId, id) {
    const row = await tx.queryOne('SELECT id, is_default FROM addresses WHERE id = ? AND user_id = ? LIMIT 1', [id, userId]);
    if (!row) throw AppError.notFound('ไม่พบที่อยู่นี้', 'ADDRESS_NOT_FOUND');
    return row;
  }

  async function updateAddress(userId, id, a) {
    await db.withTransaction(async (tx) => {
      await ownAddress(tx, userId, id);
      if (a.isDefault === true) await tx.query('UPDATE addresses SET is_default = 0 WHERE user_id = ?', [userId]);
      await tx.query(
        `UPDATE addresses SET label = ?, recipient_name = ?, phone = ?, address_line1 = ?, address_line2 = ?,
                subdistrict = ?, district = ?, province = ?, postal_code = ?${a.isDefault === true ? ', is_default = 1' : ''}
          WHERE id = ? AND user_id = ?`,
        [...addressParams(a), id, userId],
      );
    });
    return listAddresses(userId);
  }

  async function setDefaultAddress(userId, id) {
    await db.withTransaction(async (tx) => {
      await ownAddress(tx, userId, id);
      await tx.query('UPDATE addresses SET is_default = 0 WHERE user_id = ?', [userId]);
      await tx.query('UPDATE addresses SET is_default = 1 WHERE id = ? AND user_id = ?', [id, userId]);
    });
    return listAddresses(userId);
  }

  async function deleteAddress(userId, id) {
    await db.withTransaction(async (tx) => {
      const row = await ownAddress(tx, userId, id);
      await tx.query('DELETE FROM addresses WHERE id = ? AND user_id = ?', [id, userId]);
      // ลบที่อยู่หลัก → ให้ที่อยู่เก่าที่สุดที่เหลือเป็นที่อยู่หลักแทน
      if (row.is_default === 1 || row.is_default === true) {
        const next = await tx.queryOne('SELECT id FROM addresses WHERE user_id = ? ORDER BY id ASC LIMIT 1', [userId]);
        if (next) await tx.query('UPDATE addresses SET is_default = 1 WHERE id = ?', [next.id]);
      }
    });
    return listAddresses(userId);
  }

  // ---------------------------------------------------------------- loyalty
  async function loyalty(userId, { limit = 10 } = {}) {
    await expiry.expireUser(userId); // 11.3 ตัดคะแนนหมดอายุก่อนแสดง
    const expiringSoon = await expiry.upcoming(userId);
    const acc = await db.queryOne('SELECT points_balance, lifetime_earned, lifetime_redeemed FROM loyalty_accounts WHERE user_id = ?', [userId]);
    const rows = await db.query(
      `SELECT id, type, points, balance_after, description, created_at, expires_at
         FROM point_transactions WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?`,
      [userId, Math.max(1, Math.min(50, limit))],
    );
    return {
      balance: acc ? Number(acc.points_balance) : 0,
      lifetimeEarned: acc ? Number(acc.lifetime_earned) : 0,
      lifetimeRedeemed: acc ? Number(acc.lifetime_redeemed) : 0,
      expiringSoon, // { points, earliestAt, withinDays } | null
      history: rows.map((r) => ({
        id: Number(r.id),
        type: r.type,
        points: Number(r.points),
        balanceAfter: Number(r.balance_after),
        description: r.description,
        createdAt: toIso(r.created_at, timezone),
        expiresAt: toIso(r.expires_at, timezone),
      })),
    };
  }

  return { getProfile, updateProfile, listAddresses, createAddress, updateAddress, setDefaultAddress, deleteAddress, loyalty, MAX_ADDRESSES };
}

module.exports = { createAccountService, _internal: { toDate, toIso, pad } };
