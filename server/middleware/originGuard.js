'use strict';

/**
 * server/middleware/originGuard.js
 * ---------------------------------------------------------------------------
 * ป้องกัน CSRF สำหรับคำขอที่เปลี่ยนแปลงข้อมูล (POST/PUT/PATCH/DELETE)
 *
 * ชั้นที่ 1: Cookie ตั้ง SameSite=Lax → browser ไม่แนบ cookie กับ POST ข้ามเว็บ
 * ชั้นที่ 2: middleware นี้ตรวจ Origin / Referer ต้องเป็นเว็บของเราเท่านั้น
 *
 * คำขอที่ไม่มีทั้ง Origin และ Referer (เช่น curl, Postman) อนุญาตให้ผ่าน
 * เพราะไม่ได้มาจาก browser ของเหยื่อ และยังต้องผ่านการยืนยันตัวตนตามปกติ
 */

const AppError = require('../utils/AppError');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * @param {string[]} allowedOrigins
 * @param {{ sameHost?: boolean }} [options]  sameHost = ยอมรับ origin ที่ตรงกับ https://<Host ของคำขอนี้> ด้วย
 *   (Vercel: เว็บมีหลายโดเมน *.vercel.app — browser ส่ง Host จริงเสมอ เว็บอื่นจึงปลอมให้ตรงไม่ได้ = ยังกัน CSRF)
 */
function createOriginGuard(allowedOrigins, { sameHost = false } = {}) {
  const allowed = new Set(allowedOrigins);
  const ok = (origin, req) => allowed.has(origin) || (sameHost && Boolean(req.get('host')) && origin === `https://${req.get('host')}`);
  return function originGuard(req, res, next) {
    if (SAFE_METHODS.has(req.method)) return next();

    const origin = req.get('origin');
    if (origin) {
      if (origin === 'null' || !ok(origin, req)) {
        return next(AppError.forbidden('คำขอนี้ไม่ได้มาจากเว็บไซต์ Dexsin Sneaker', 'ORIGIN_REJECTED'));
      }
      return next();
    }

    const referer = req.get('referer');
    if (referer) {
      let refOrigin = null;
      try {
        refOrigin = new URL(referer).origin;
      } catch {
        refOrigin = null;
      }
      if (!refOrigin || !ok(refOrigin, req)) {
        return next(AppError.forbidden('คำขอนี้ไม่ได้มาจากเว็บไซต์ Dexsin Sneaker', 'ORIGIN_REJECTED'));
      }
    }
    return next();
  };
}

module.exports = createOriginGuard;
