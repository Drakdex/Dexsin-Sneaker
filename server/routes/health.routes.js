'use strict';

/**
 * server/routes/health.routes.js
 * ---------------------------------------------------------------------------
 * GET /api/v1/health  — ตรวจสถานะระบบ, การเชื่อมต่อ MySQL และเวอร์ชัน schema
 *   200 = ทุกอย่างพร้อม, 503 = ฐานข้อมูลเชื่อมต่อไม่ได้ หรือ schema ต้อง migrate
 * logic อยู่ใน controllers/health.controller.js (ทดสอบได้โดยไม่ต้องเปิด server)
 */

const express = require('express');
const config = require('../config/env');
const pkg = require('../../package.json');
const asyncHandler = require('../utils/asyncHandler');
const { getDatabaseStatus } = require('../services/systemStatus');
const { createHealthHandler } = require('../controllers/health.controller');

const router = express.Router();

router.get('/', asyncHandler(createHealthHandler({
  getDatabaseStatus: () => getDatabaseStatus(),
  config,
  version: pkg.version,
})));

module.exports = router;
