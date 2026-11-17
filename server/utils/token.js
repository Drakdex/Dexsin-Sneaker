'use strict';

/**
 * server/utils/token.js
 * ---------------------------------------------------------------------------
 * JWT (HS256) สำหรับ Authentication + token สุ่มสำหรับลืมรหัสผ่าน
 *
 * - JWT เก็บใน httpOnly cookie (JavaScript ฝั่ง browser อ่านไม่ได้ → ลดผลกระทบจาก XSS)
 * - SameSite=Lax + ตรวจ Origin (middleware/originGuard.js) → ป้องกัน CSRF
 * - payload มี tv (token_version) — เปลี่ยนรหัสผ่าน/ออกจากระบบทุกอุปกรณ์ = เพิ่ม tv ทำให้ token เก่าใช้ไม่ได้
 * - กำหนด algorithms: ['HS256'] ตอน verify ป้องกัน alg confusion ("none")
 */

const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const config = require('../config/env');

const ISSUER = 'dexsin-sneaker';
const AUDIENCE = 'dexsin-web';

/**
 * @param {{id:number, role:string, token_version:number}} user
 */
function signAccessToken(user) {
  return jwt.sign(
    { role: user.role, tv: user.token_version },
    config.auth.jwtSecret,
    {
      algorithm: 'HS256',
      subject: String(user.id),
      issuer: ISSUER,
      audience: AUDIENCE,
      expiresIn: config.auth.jwtExpiresIn,
    },
  );
}

/**
 * @returns {{sub:string, role:string, tv:number, iat:number, exp:number}}
 * @throws JsonWebTokenError | TokenExpiredError
 */
function verifyAccessToken(token) {
  return jwt.verify(token, config.auth.jwtSecret, {
    algorithms: ['HS256'],
    issuer: ISSUER,
    audience: AUDIENCE,
  });
}

function authCookieOptions() {
  return {
    httpOnly: true,
    secure: config.auth.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: config.auth.jwtMaxAgeMs,
  };
}

function setAuthCookie(res, token) {
  res.cookie(config.auth.cookieName, token, authCookieOptions());
}

function clearAuthCookie(res) {
  const { maxAge, ...options } = authCookieOptions();
  res.clearCookie(config.auth.cookieName, options);
}

/** token สุ่มแบบ URL-safe (ใช้ในลิงก์รีเซ็ตรหัสผ่าน) */
function generateRandomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

/** เก็บเฉพาะ hash ของ token ลง DB — DB รั่วก็นำ token ไปใช้ไม่ได้ */
function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

module.exports = {
  signAccessToken,
  verifyAccessToken,
  setAuthCookie,
  clearAuthCookie,
  authCookieOptions,
  generateRandomToken,
  sha256,
};
