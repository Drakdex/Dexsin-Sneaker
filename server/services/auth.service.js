'use strict';

/**
 * server/services/auth.service.js — ระบบยืนยันตัวตน (Phase 6)
 * ---------------------------------------------------------------------------
 *   register()               สมัครสมาชิก + เปิดบัญชีคะแนน (transaction เดียว)
 *   login()                  ตรวจรหัสผ่าน (เวลาเท่ากันทั้งอีเมลที่มี/ไม่มี) + อัปเกรด hash อัตโนมัติ
 *   requestPasswordReset()   สร้าง token แบบใช้ครั้งเดียว (เก็บเฉพาะ SHA-256) หมดอายุตามค่าตั้ง
 *   resetPassword()          ตั้งรหัสใหม่ + ยกเลิก token เดิมทุกตัว + ทุกเซสชันเดิม (token_version + 1)
 *   changePassword()         ต้องใส่รหัสปัจจุบัน + ยกเลิกเซสชันอื่นทั้งหมด
 *
 * SQL เขียนให้รันได้ทั้ง MySQL และ SQLite (ทดสอบใน tests/unit/auth-service.test.js)
 * จึงคำนวณเวลาใน JS แล้วส่งเป็นพารามิเตอร์ ไม่ใช้ NOW()
 *
 * createAuthService({ db: { query, queryOne, withTransaction }, password, token, now, resetTtlMinutes, timezone })
 */

const AppError = require('../utils/AppError');
const { USER_STATUS } = require('../config/constants');

const pad = (n) => String(n).padStart(2, '0');

/** Date → 'YYYY-MM-DD HH:MM:SS' ตามเวลาของร้าน (เก็บใน DATETIME) */
function toDbDateTime(date, timezone = '+07:00') {
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(timezone) || ['', '+', '00', '00'];
  const offset = (Number(m[2]) * 60 + Number(m[3])) * (m[1] === '-' ? -1 : 1);
  const d = new Date(date.getTime() + offset * 60000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function isDuplicate(error) {
  return error && (error.code === 'ER_DUP_ENTRY' || error.errno === 1062);
}

/** ข้อมูลผู้ใช้ที่ส่งให้หน้าเว็บได้ (ไม่มี hash / token_version) */
function publicUser(row) {
  return {
    id: Number(row.id),
    role: row.role,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
  };
}

function createAuthService({ db, password, token, now = () => new Date(), resetTtlMinutes = 30, timezone = '+07:00' }) {
  const stamp = () => toDbDateTime(now(), timezone);

  async function register({ firstName, lastName, email, phone = null, password: plain }) {
    const strength = password.validatePasswordStrength(plain);
    if (strength) throw AppError.validation([{ field: 'password', message: strength }]);
    const existing = await db.queryOne('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
    if (existing) throw AppError.conflict('อีเมลนี้มีบัญชีอยู่แล้ว ลองเข้าสู่ระบบ หรือใช้ลืมรหัสผ่าน', 'EMAIL_TAKEN');
    const hash = await password.hashPassword(plain);
    try {
      return await db.withTransaction(async (tx) => {
        const at = stamp();
        const result = await tx.query(
          `INSERT INTO users (role, first_name, last_name, email, phone, password_hash, status, token_version, last_login_at, created_at)
           VALUES ('member', ?, ?, ?, ?, ?, 'active', 0, ?, ?)`,
          [firstName, lastName, email, phone, hash, at, at],
        );
        const id = Number(result.insertId);
        await tx.query('INSERT INTO loyalty_accounts (user_id, points_balance, lifetime_earned, lifetime_redeemed) VALUES (?, 0, 0, 0)', [id]);
        return { id, role: 'member', first_name: firstName, last_name: lastName, email, token_version: 0 };
      });
    } catch (error) {
      if (isDuplicate(error)) throw AppError.conflict('อีเมลนี้มีบัญชีอยู่แล้ว ลองเข้าสู่ระบบ หรือใช้ลืมรหัสผ่าน', 'EMAIL_TAKEN');
      throw error;
    }
  }

  async function login({ email, password: plain }) {
    const user = await db.queryOne(
      'SELECT id, role, first_name, last_name, email, password_hash, status, token_version FROM users WHERE email = ? LIMIT 1',
      [email],
    );
    // ตรวจกับ hash หลอกเมื่อไม่มีอีเมลนี้ → เวลาตอบกลับใกล้เคียงกัน เดาไม่ได้ว่าอีเมลไหนมีบัญชี
    const ok = await password.verifyPassword(plain, user ? user.password_hash : password.getDummyHash());
    if (!user || !ok) throw AppError.unauthorized('อีเมลหรือรหัสผ่านไม่ถูกต้อง', 'INVALID_CREDENTIALS');
    if (user.status !== USER_STATUS.ACTIVE) throw AppError.forbidden('บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อร้าน', 'ACCOUNT_SUSPENDED');
    if (password.needsRehash(user.password_hash)) {
      const fresh = await password.hashPassword(plain);
      await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [fresh, user.id]);
    }
    await db.query('UPDATE users SET last_login_at = ? WHERE id = ?', [stamp(), user.id]);
    return user;
  }

  /**
   * @returns {Promise<{ user: object, token: string } | null>} null เมื่อไม่มีบัญชี/ถูกระงับ (controller ตอบข้อความเดียวกันเสมอ)
   */
  async function requestPasswordReset({ email, ip = null }) {
    const user = await db.queryOne('SELECT id, first_name, email, status FROM users WHERE email = ? LIMIT 1', [email]);
    if (!user || user.status !== USER_STATUS.ACTIVE) return null;
    const raw = token.generateRandomToken(32);
    const expires = toDbDateTime(new Date(now().getTime() + resetTtlMinutes * 60000), timezone);
    await db.withTransaction(async (tx) => {
      // ลิงก์เก่าที่ยังไม่ใช้ หมดสิทธิ์ทันที — ใช้ได้เฉพาะลิงก์ล่าสุด
      await tx.query('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL', [stamp(), user.id]);
      await tx.query(
        'INSERT INTO password_resets (user_id, token_hash, expires_at, request_ip) VALUES (?, ?, ?, ?)',
        [user.id, token.sha256(raw), expires, ip ? String(ip).slice(0, 45) : null],
      );
    });
    return { user, token: raw };
  }

  async function resetPassword({ token: raw, password: plain }) {
    const strength = password.validatePasswordStrength(plain);
    if (strength) throw AppError.validation([{ field: 'password', message: strength }]);
    const at = stamp();
    const row = await db.queryOne(
      `SELECT pr.id, pr.user_id, pr.expires_at, pr.used_at, u.status
         FROM password_resets pr JOIN users u ON u.id = pr.user_id
        WHERE pr.token_hash = ? LIMIT 1`,
      [token.sha256(raw)],
    );
    const expiresAt = row && (row.expires_at instanceof Date ? toDbDateTime(row.expires_at, timezone) : String(row.expires_at));
    if (!row || row.used_at !== null || expiresAt <= at || row.status !== USER_STATUS.ACTIVE) {
      throw AppError.badRequest('ลิงก์รีเซ็ตรหัสผ่านไม่ถูกต้องหรือหมดอายุแล้ว กรุณาขอลิงก์ใหม่', undefined, 'RESET_TOKEN_INVALID');
    }
    const hash = await password.hashPassword(plain);
    return db.withTransaction(async (tx) => {
      // ใช้ได้ครั้งเดียว: ถ้ามีคำขอซ้อนกัน affectedRows = 0 → ปฏิเสธ
      const used = await tx.query('UPDATE password_resets SET used_at = ? WHERE id = ? AND used_at IS NULL', [at, row.id]);
      if (Number(used.affectedRows) !== 1) throw AppError.badRequest('ลิงก์นี้ถูกใช้ไปแล้ว', undefined, 'RESET_TOKEN_INVALID');
      await tx.query('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL', [at, row.user_id]);
      await tx.query('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [hash, row.user_id]);
      return tx.queryOne('SELECT id, role, first_name, last_name, email, token_version FROM users WHERE id = ?', [row.user_id]);
    });
  }

  async function changePassword({ userId, currentPassword, newPassword }) {
    const user = await db.queryOne('SELECT id, password_hash FROM users WHERE id = ? LIMIT 1', [userId]);
    if (!user) throw AppError.unauthorized();
    if (!(await password.verifyPassword(currentPassword, user.password_hash))) {
      throw AppError.validation([{ field: 'currentPassword', message: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' }]);
    }
    if (currentPassword === newPassword) {
      throw AppError.validation([{ field: 'newPassword', message: 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านปัจจุบัน' }]);
    }
    const strength = password.validatePasswordStrength(newPassword);
    if (strength) throw AppError.validation([{ field: 'newPassword', message: strength }]);
    const hash = await password.hashPassword(newPassword);
    await db.query('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [hash, userId]);
    return db.queryOne('SELECT id, role, first_name, last_name, email, token_version FROM users WHERE id = ?', [userId]);
  }

  return { register, login, requestPasswordReset, resetPassword, changePassword };
}

module.exports = { createAuthService, publicUser, toDbDateTime };
