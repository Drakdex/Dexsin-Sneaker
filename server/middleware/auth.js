'use strict';

/**
 * server/middleware/auth.js
 * ---------------------------------------------------------------------------
 * ตรวจสอบตัวตนและสิทธิ์ (Guest / Member / Admin)
 *
 *   optionalAuth  → แนบ req.user ถ้า login อยู่ (ไม่บังคับ) เช่น หน้าสินค้าที่แสดง wishlist
 *   requireAuth   → ต้อง login (Member หรือ Admin)
 *   requireAdmin  → ต้องเป็น Admin เท่านั้น (ใช้กับทุก route /api/v1/admin/*)
 *
 * ทุก request ที่มี token จะโหลดผู้ใช้จาก DB ใหม่เสมอ เพื่อให้:
 *   - บัญชีที่ถูกระงับ (suspended) ใช้งานไม่ได้ทันที
 *   - การเปลี่ยน role มีผลทันที
 *   - เปลี่ยนรหัสผ่านแล้ว token เก่าหมดอายุทันที (token_version)
 */

const config = require('../config/env');
const { queryOne } = require('../config/database');
const AppError = require('../utils/AppError');
const { verifyAccessToken } = require('../utils/token');
const { ROLES, USER_STATUS } = require('../config/constants');

function extractToken(req) {
  const cookieToken = req.cookies ? req.cookies[config.auth.cookieName] : undefined;
  if (cookieToken) return cookieToken;
  const header = req.get('authorization');
  if (header && header.startsWith('Bearer ')) return header.slice(7).trim();
  return null;
}

/**
 * @returns {Promise<{user: object|null, reason: string|null}>}
 */
async function resolveUser(req) {
  const token = extractToken(req);
  if (!token) return { user: null, reason: null };

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch (error) {
    return { user: null, reason: error.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID' };
  }

  const userId = Number(payload.sub);
  if (!Number.isSafeInteger(userId) || userId <= 0) return { user: null, reason: 'TOKEN_INVALID' };

  const user = await queryOne(
    `SELECT id, role, first_name, last_name, email, status, token_version
       FROM users WHERE id = ? LIMIT 1`,
    [userId],
  );
  if (!user) return { user: null, reason: 'TOKEN_INVALID' };
  if (user.status !== USER_STATUS.ACTIVE) return { user: null, reason: 'ACCOUNT_SUSPENDED' };
  if (user.token_version !== payload.tv) return { user: null, reason: 'TOKEN_REVOKED' };

  return {
    user: {
      id: user.id,
      role: user.role,
      firstName: user.first_name,
      lastName: user.last_name,
      email: user.email,
      tokenVersion: user.token_version,
    },
    reason: null,
  };
}

async function optionalAuth(req, res, next) {
  try {
    const { user } = await resolveUser(req);
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

async function requireAuth(req, res, next) {
  try {
    const { user, reason } = await resolveUser(req);
    if (!user) {
      if (reason === 'ACCOUNT_SUSPENDED') {
        return next(AppError.forbidden('บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อร้าน', 'ACCOUNT_SUSPENDED'));
      }
      if (reason === 'TOKEN_EXPIRED' || reason === 'TOKEN_REVOKED') {
        return next(AppError.unauthorized('เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง', 'SESSION_EXPIRED'));
      }
      return next(AppError.unauthorized());
    }
    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

function requireRole(...roles) {
  return function roleGuard(req, res, next) {
    if (!req.user) return next(AppError.unauthorized());
    if (!roles.includes(req.user.role)) return next(AppError.forbidden());
    return next();
  };
}

const requireAdmin = [requireAuth, requireRole(ROLES.ADMIN)];

module.exports = {
  optionalAuth,
  requireAuth,
  requireRole,
  requireAdmin,
  resolveUser,
};
