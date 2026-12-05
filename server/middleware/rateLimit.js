'use strict';

/**
 * server/middleware/rateLimit.js
 * ---------------------------------------------------------------------------
 * Rate limiter แบบ fixed-window เก็บในหน่วยความจำ
 * ป้องกัน brute-force login, spam แบบฟอร์มติดต่อ และการยิง API ถี่ผิดปกติ
 *
 * หมายเหตุ: เก็บใน memory ของ process เดียว — เหมาะกับ Localhost / server เดียว
 *           ถ้าขยายเป็นหลาย instance ให้เปลี่ยน store เป็น Redis
 */

const AppError = require('../utils/AppError');

/**
 * @param {object} options
 * @param {number} options.windowMs  ช่วงเวลา (ms)
 * @param {number} options.max       จำนวนครั้งสูงสุดต่อช่วงเวลา
 * @param {string} options.name      ชื่อกลุ่ม (แยก counter)
 * @param {string} [options.message]
 * @param {(req) => string} [options.keyGenerator]
 * @param {boolean} [options.skipSuccessfulRequests] นับเฉพาะคำขอที่ล้มเหลว (เช่น login ผิด)
 */
function createRateLimiter({
  windowMs,
  max,
  name,
  message,
  keyGenerator = (req) => req.ip,
  skipSuccessfulRequests = false,
}) {
  const hits = new Map();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
  }, Math.min(windowMs, 60_000));
  cleanup.unref();

  function middleware(req, res, next) {
    const now = Date.now();
    const key = `${name}:${keyGenerator(req)}`;
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    const resetSeconds = Math.ceil((entry.resetAt - now) / 1000);
    if (entry.count >= max) {
      res.set('Retry-After', String(resetSeconds));
      res.set('RateLimit-Limit', String(max));
      res.set('RateLimit-Remaining', '0');
      res.set('RateLimit-Reset', String(resetSeconds));
      return next(AppError.tooManyRequests(message));
    }

    entry.count += 1;
    res.set('RateLimit-Limit', String(max));
    res.set('RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    res.set('RateLimit-Reset', String(resetSeconds));

    if (skipSuccessfulRequests) {
      res.on('finish', () => {
        if (res.statusCode < 400) {
          const current = hits.get(key);
          if (current && current.count > 0) current.count -= 1;
        }
      });
    }
    return next();
  }

  middleware.reset = () => hits.clear();
  middleware.stop = () => clearInterval(cleanup);
  return middleware;
}

// ---- ตัวจำกัดที่ใช้ในระบบ ---------------------------------------------------
const apiLimiter = createRateLimiter({
  name: 'api',
  windowMs: 60_000,
  max: 300,
});

const authLimiter = createRateLimiter({
  name: 'auth',
  windowMs: 15 * 60_000,
  max: 10,
  skipSuccessfulRequests: true,
  message: 'เข้าสู่ระบบผิดพลาดหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่',
});

const passwordResetLimiter = createRateLimiter({
  name: 'pwreset',
  windowMs: 60 * 60_000,
  max: 5,
  message: 'ขอรีเซ็ตรหัสผ่านบ่อยเกินไป กรุณาลองใหม่ภายหลัง',
});

const contactLimiter = createRateLimiter({
  name: 'contact',
  windowMs: 60 * 60_000,
  max: 5,
  message: 'ส่งข้อความบ่อยเกินไป กรุณาลองใหม่ภายหลัง',
});

// Live Chat (Phase 13) — เปิดห้อง Guest ต่อ IP · ส่งข้อความต่อคน (สมาชิก = user id, Guest = IP)
const chatStartLimiter = createRateLimiter({
  name: 'chat-start',
  windowMs: 60 * 60_000,
  max: 3,
  message: 'เริ่มแชทบ่อยเกินไป กรุณาลองใหม่ภายหลัง',
});

const chatMessageLimiter = createRateLimiter({
  name: 'chat-msg',
  windowMs: 60_000,
  max: 12,
  keyGenerator: (req) => (req.user ? `u${req.user.id}` : `ip${req.ip}`),
  message: 'ส่งข้อความถี่เกินไป กรุณารอสักครู่',
});

module.exports = {
  createRateLimiter,
  apiLimiter,
  authLimiter,
  passwordResetLimiter,
  contactLimiter,
  chatStartLimiter,
  chatMessageLimiter,
};
