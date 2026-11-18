'use strict';

/**
 * server/middleware/errorHandler.js
 * ---------------------------------------------------------------------------
 * จุดรวมการจัดการ Error ทั้งระบบ
 *   - แปลง error ทุกชนิดเป็น JSON รูปแบบเดียวกัน
 *   - ไม่ส่ง stack trace / SQL / ข้อมูลภายในกลับไปที่ผู้ใช้
 *   - log รายละเอียดไว้ฝั่ง server พร้อม Request ID
 */

const fs = require('node:fs');
const path = require('node:path');
const config = require('../config/env');
const AppError = require('../utils/AppError');

const DB_UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'PROTOCOL_CONNECTION_LOST',
  'ER_ACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR', 'ER_CON_COUNT_ERROR',
]);

/**
 * แปลง error ที่ไม่ใช่ AppError ให้เป็น AppError ที่ปลอดภัยต่อการแสดงผล
 * @param {any} err
 * @returns {AppError}
 */
function normalizeError(err) {
  if (err instanceof AppError) return err;

  // body-parser
  if (err && err.type === 'entity.parse.failed') {
    return new AppError(400, 'INVALID_JSON', 'รูปแบบข้อมูล JSON ไม่ถูกต้อง');
  }
  if (err && err.type === 'entity.too.large') {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'ข้อมูลที่ส่งมีขนาดใหญ่เกินไป');
  }

  // multer (อัปโหลดไฟล์)
  if (err && err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      const mb = Math.round(config.upload.maxFileSizeBytes / 1024 / 1024);
      return new AppError(413, 'FILE_TOO_LARGE', `ไฟล์ต้องมีขนาดไม่เกิน ${mb} MB`);
    }
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      return new AppError(400, 'UPLOAD_INVALID', 'จำนวนไฟล์หรือชื่อช่องอัปโหลดไม่ถูกต้อง');
    }
    return new AppError(400, 'UPLOAD_INVALID', 'อัปโหลดไฟล์ไม่สำเร็จ');
  }

  // MySQL / MariaDB
  if (err && typeof err.code === 'string') {
    switch (err.code) {
      case 'ER_DUP_ENTRY':
        return new AppError(409, 'DUPLICATE_ENTRY', 'ข้อมูลนี้มีอยู่ในระบบแล้ว');
      case 'ER_NO_REFERENCED_ROW':
      case 'ER_NO_REFERENCED_ROW_2':
        return new AppError(400, 'INVALID_REFERENCE', 'ข้อมูลที่อ้างอิงไม่มีอยู่ในระบบ');
      case 'ER_ROW_IS_REFERENCED':
      case 'ER_ROW_IS_REFERENCED_2':
        return new AppError(409, 'IN_USE', 'ไม่สามารถลบได้ เนื่องจากข้อมูลนี้ถูกใช้งานอยู่');
      case 'ER_CHECK_CONSTRAINT_VIOLATED': // MySQL 8
      case 'ER_CONSTRAINT_FAILED':         // MariaDB
        return new AppError(400, 'CONSTRAINT_VIOLATION', 'ข้อมูลไม่เป็นไปตามเงื่อนไขของระบบ');
      case 'ER_DATA_TOO_LONG':
        return new AppError(400, 'DATA_TOO_LONG', 'ข้อมูลยาวเกินกว่าที่ระบบรองรับ');
      case 'ER_LOCK_DEADLOCK':
      case 'ER_LOCK_WAIT_TIMEOUT':
        return new AppError(503, 'BUSY', 'ระบบกำลังประมวลผลคำขอจำนวนมาก กรุณาลองใหม่อีกครั้ง');
      default:
        if (DB_UNAVAILABLE_CODES.has(err.code)) {
          return new AppError(503, 'DB_UNAVAILABLE', 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้ในขณะนี้');
        }
    }
  }

  const internal = new AppError(500, 'INTERNAL_ERROR', 'เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่อีกครั้ง');
  internal.isOperational = false;
  return internal;
}

/** 404 สำหรับ API ที่ไม่มีอยู่ */
function apiNotFound(req, res, next) {
  next(AppError.notFound(`ไม่พบ API: ${req.method} ${req.originalUrl.split('?')[0]}`, 'ROUTE_NOT_FOUND'));
}

/** 404 สำหรับหน้าเว็บ — ใช้ public/404.html ถ้ามี */
function pageNotFound(req, res) {
  // path แบบคงที่จาก __dirname — Vercel ตรวจเจอและรวม public/404.html ไว้ใน function ให้ (ไฟล์อื่นใน public/ ส่งจาก CDN)
  const page = path.join(__dirname, '..', '..', 'public', '404.html');
  res.status(404);
  if (req.accepts('html') && fs.existsSync(page)) return res.sendFile(page);
  return res.type('text/plain; charset=utf-8').send('404 — ไม่พบหน้าที่ต้องการ');
}

function errorHandler(err, req, res, next) {
  const appError = normalizeError(err);

  if (appError.statusCode >= 500) {
    console.error(`[error] ${req.id || '-'} ${req.method} ${req.originalUrl}`);
    console.error(err && err.stack ? err.stack : err);
  }

  // ส่ง response ไปบางส่วนแล้ว → ให้ Express ปิด connection เอง (ตามเอกสาร Express)
  if (res.headersSent) return next(err);

  const body = {
    success: false,
    error: {
      code: appError.code,
      message: appError.message,
    },
  };
  if (appError.details !== undefined) body.error.details = appError.details;
  if (req.id) body.error.requestId = req.id;
  if (!config.isProduction && !appError.isOperational && err && err.message) {
    body.error.debug = err.message; // ช่วย debug บน localhost เท่านั้น
  }

  return res.status(appError.statusCode).json(body);
}

module.exports = { errorHandler, apiNotFound, pageNotFound, normalizeError };
