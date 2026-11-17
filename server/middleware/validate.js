'use strict';

/**
 * server/middleware/validate.js
 * ---------------------------------------------------------------------------
 * Middleware ตรวจข้อมูลก่อนเข้าสู่ controller
 *
 *   router.post('/register',
 *     validate({ body: { email: v.email().required(), ... } }),
 *     controller.register);
 *
 * ผลลัพธ์ที่ผ่านการตรวจแล้วอยู่ใน req.valid.body / req.valid.query / req.valid.params
 * controller ต้องอ่านจาก req.valid เท่านั้น (ไม่อ่าน req.body ตรง ๆ)
 */

const AppError = require('../utils/AppError');
const { validateObject } = require('../utils/validator');

function validate(schemas = {}) {
  const parts = ['params', 'query', 'body'].filter((part) => schemas[part]);
  return function validateMiddleware(req, res, next) {
    const valid = {};
    const allErrors = [];
    for (const part of parts) {
      const { value, errors } = validateObject(schemas[part], req[part]);
      valid[part] = value;
      if (errors) allErrors.push(...errors.map((e) => ({ ...e, location: part })));
    }
    if (allErrors.length > 0) return next(AppError.validation(allErrors));
    req.valid = { ...(req.valid || {}), ...valid };
    return next();
  };
}

module.exports = validate;
