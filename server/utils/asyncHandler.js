'use strict';

/**
 * server/utils/asyncHandler.js
 * ---------------------------------------------------------------------------
 * ห่อ async route handler ให้ส่ง error ไปที่ errorHandler อัตโนมัติ
 * (Express 4 ไม่จับ Promise rejection เอง)
 *
 * ใช้: router.get('/', asyncHandler(async (req, res) => { ... }))
 */
function asyncHandler(fn) {
  return function wrappedHandler(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

module.exports = asyncHandler;
