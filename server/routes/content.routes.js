'use strict';

/**
 * server/routes/content.routes.js — Contact Us + About Us
 *   POST /contacts      Guest/Member ส่งได้ · validate → rate limit (5 ครั้ง/ชม./IP นับเฉพาะข้อมูลที่ผ่านการตรวจ)
 *   GET  /pages/about   อ่านอย่างเดียว
 * ข้อมูลติดต่อร้าน (ที่อยู่/เบอร์/อีเมล/แผนที่/social) ใช้ GET /settings/public เดิม
 */

const express = require('express');
const db = require('../config/database');
const config = require('../config/env');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { optionalAuth } = require('../middleware/auth');
const { contactLimiter } = require('../middleware/rateLimit');
const { createContactService } = require('../services/contact.service');
const { createPagesService } = require('../services/pages.service');
const { createContentController } = require('../controllers/content.controller');
const V = require('../validators/content');

const c = createContentController({
  contacts: createContactService({ db, timezone: config.db.timezone }),
  pages: createPagesService({ db }),
});

const router = express.Router();

router.post('/contacts', optionalAuth, validate({ body: V.contactBody }), contactLimiter, asyncHandler(c.submitContact));
router.get('/pages/about', asyncHandler(c.about));

module.exports = router;
