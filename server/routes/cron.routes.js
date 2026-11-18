'use strict';

/**
 * server/routes/cron.routes.js — งานประจำผ่าน Vercel Cron
 * ---------------------------------------------------------------------------
 *   GET /api/v1/internal/cron/daily   (vercel.json → crons · Hobby รันได้วันละครั้ง)
 *     ต้องมี Authorization: Bearer <CRON_SECRET> — Vercel ใส่ให้เองเมื่อตั้ง CRON_SECRET ใน Environment Variables
 *     ไม่ได้ตั้ง CRON_SECRET / ค่าไม่ตรง → 401 (route นี้จึงเรียกจากภายนอกไม่ได้)
 *   งาน = runCommerceJobs(): ยกเลิกคำสั่งซื้อ/การจองที่หมดเวลา + ตัดคะแนนหมดอายุ
 *   (ระบบตรวจซ้ำทุกครั้งที่มีคนเปิดดูข้อมูลอยู่แล้ว — cron เก็บตกรายการที่ไม่มีใครเปิดดู)
 */

const crypto = require('node:crypto');
const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const { ok } = require('../utils/response');

/** เทียบ secret แบบเวลาคงที่ (กันเดาทีละตัวอักษรจากเวลาตอบ) */
function bearerMatches(header, secret) {
  if (!secret || typeof header !== 'string' || !header.startsWith('Bearer ')) return false;
  const a = crypto.createHash('sha256').update(header.slice(7)).digest();
  const b = crypto.createHash('sha256').update(secret).digest();
  return crypto.timingSafeEqual(a, b);
}

function createCronRouter({ secret = process.env.CRON_SECRET || '', run = () => require('./commerce.routes').runCommerceJobs() } = {}) {
  const router = express.Router();
  router.get('/internal/cron/daily', asyncHandler(async (req, res) => {
    if (!bearerMatches(req.get('authorization'), secret)) throw AppError.unauthorized();
    const started = Date.now();
    const result = await run();
    console.log(`[cron] daily ${Date.now() - started} ms`, JSON.stringify(result));
    return ok(res, { ...result, ms: Date.now() - started });
  }));
  return router;
}

module.exports = { createCronRouter, bearerMatches };
