'use strict';

/**
 * server/utils/AppError.js
 * ---------------------------------------------------------------------------
 * Error ที่ตั้งใจส่งกลับไปให้ผู้ใช้ (operational error)
 * errorHandler จะแปลงเป็น JSON:
 *   { success: false, error: { code, message, details? } }
 */
class AppError extends Error {
  /**
   * @param {number} statusCode HTTP status
   * @param {string} code       รหัส error สำหรับ frontend (UPPER_SNAKE_CASE)
   * @param {string} message    ข้อความที่แสดงให้ผู้ใช้ได้
   * @param {any}    [details]  รายละเอียดเพิ่มเติม เช่น error ราย field
   */
  constructor(statusCode, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
  }

  static badRequest(message = 'คำขอไม่ถูกต้อง', details, code = 'BAD_REQUEST') {
    return new AppError(400, code, message, details);
  }

  static validation(details, message = 'กรุณาตรวจสอบข้อมูลที่กรอก') {
    return new AppError(422, 'VALIDATION_ERROR', message, details);
  }

  static unauthorized(message = 'กรุณาเข้าสู่ระบบ', code = 'AUTH_REQUIRED') {
    return new AppError(401, code, message);
  }

  static forbidden(message = 'คุณไม่มีสิทธิ์เข้าถึงส่วนนี้', code = 'FORBIDDEN') {
    return new AppError(403, code, message);
  }

  static notFound(message = 'ไม่พบข้อมูลที่ต้องการ', code = 'NOT_FOUND') {
    return new AppError(404, code, message);
  }

  static conflict(message = 'ข้อมูลขัดแย้งกับข้อมูลที่มีอยู่', code = 'CONFLICT', details) {
    return new AppError(409, code, message, details);
  }

  static tooManyRequests(message = 'มีการเรียกใช้งานถี่เกินไป กรุณาลองใหม่ภายหลัง') {
    return new AppError(429, 'RATE_LIMITED', message);
  }
}

module.exports = AppError;
