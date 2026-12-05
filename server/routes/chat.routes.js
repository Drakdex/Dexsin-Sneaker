'use strict';

/**
 * server/routes/chat.routes.js — Live Chat ฝั่งลูกค้า (Phase 13) · รายละเอียดใน controllers/chat.controller.js
 * สมาชิกและ Guest ใช้ได้ (optionalAuth) · ตรวจข้อมูลก่อนนับ rate limit · ข้อความส่งผ่าน REST ทางเดียว (Socket.IO แค่ส่งต่อ event)
 */

const express = require('express');
const db = require('../config/database');
const config = require('../config/env');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { optionalAuth } = require('../middleware/auth');
const { chatStartLimiter, chatMessageLimiter } = require('../middleware/rateLimit');
const { createChatService } = require('../services/chat.service');
const { createChatController } = require('../controllers/chat.controller');
const { chatEvents } = require('../realtime/chat-events');
const V = require('../validators/chat');

function createChatRouter({ chat = createChatService({ db, timezone: config.db.timezone }), events = chatEvents, cookieSecure = config.auth.cookieSecure, auth = optionalAuth } = {}) {
  const c = createChatController({ chat, events, cookieSecure });
  const router = express.Router();
  router.get('/chat/status', auth, asyncHandler(c.status));
  router.get('/chat/conversation', auth, validate({ query: V.messagesQuery }), asyncHandler(c.conversation));
  router.post('/chat/conversations', auth, validate({ body: V.guestStartBody }), chatStartLimiter, asyncHandler(c.startGuest));
  router.post('/chat/messages', auth, validate({ body: V.messageBody }), chatMessageLimiter, asyncHandler(c.send));
  router.post('/chat/read', auth, validate({ body: V.readBody }), asyncHandler(c.read));
  return router;
}

module.exports = { createChatRouter };
