'use strict';

/**
 * server/routes/auth.routes.js — /api/v1/auth/* และ /api/v1/account/* (Phase 6)
 * รายละเอียดดู server/controllers/auth.controller.js และ docs/API.md
 */

const express = require('express');
const db = require('../config/database');
const config = require('../config/env');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { optionalAuth, requireAuth } = require('../middleware/auth');
const { authLimiter, passwordResetLimiter } = require('../middleware/rateLimit');
const password = require('../utils/password');
const tokens = require('../utils/token');
const { createAuthService } = require('../services/auth.service');
const { createAccountService } = require('../services/account.service');
const { getDefaultMailer } = require('../services/mailer');
const { createAuthController } = require('../controllers/auth.controller');
const V = require('../validators/auth');

const timezone = config.db.timezone;
const auth = createAuthService({ db, password, token: tokens, resetTtlMinutes: config.auth.passwordResetTtlMinutes, timezone });
const account = createAccountService({ db, timezone });
const c = createAuthController({
  auth,
  account,
  mailer: getDefaultMailer(), // 11.1 SMTP จาก .env (ยังไม่ตั้ง = แสดงลิงก์ใน console ตอนพัฒนา)
  tokens,
  appUrl: config.app.url,
  resetTtlMinutes: config.auth.passwordResetTtlMinutes,
  isProduction: config.isProduction,
});

const router = express.Router();
const h = asyncHandler;

router.post('/auth/register', authLimiter, validate({ body: V.registerBody }), h(c.register));
router.post('/auth/login', authLimiter, validate({ body: V.loginBody }), h(c.login));
router.post('/auth/logout', h(c.logout));
router.get('/auth/me', optionalAuth, h(c.me));
router.post('/auth/forgot-password', passwordResetLimiter, validate({ body: V.forgotBody }), h(c.forgotPassword));
router.post('/auth/reset-password', passwordResetLimiter, validate({ body: V.resetBody }), h(c.resetPassword));

router.get('/account', requireAuth, h(c.getAccount));
router.patch('/account/profile', requireAuth, validate({ body: V.profileBody }), h(c.updateProfile));
router.put('/account/password', requireAuth, authLimiter, validate({ body: V.changePasswordBody }), h(c.changePassword));
router.get('/account/addresses', requireAuth, h(c.listAddresses));
router.post('/account/addresses', requireAuth, validate({ body: V.addressBody }), h(c.createAddress));
router.put('/account/addresses/:id', requireAuth, validate({ params: V.idParams, body: V.addressBody }), h(c.updateAddress));
router.patch('/account/addresses/:id/default', requireAuth, validate({ params: V.idParams }), h(c.setDefaultAddress));
router.delete('/account/addresses/:id', requireAuth, validate({ params: V.idParams }), h(c.deleteAddress));
router.get('/account/loyalty', requireAuth, h(c.loyalty));

module.exports = router;
