'use strict';

/**
 * server/validators/chat.js — Schema ของ Live Chat (Phase 13)
 * ข้อความ 1–1,000 ตัวอักษร (ตัด control character ใน validator กลาง) · ชื่อ/อีเมล Guest ยาวตามคอลัมน์ใน chat_conversations
 * ฝั่งหน้าเว็บ (js/core/chat-widget.js, js/admin/chat.js) ใช้ maxlength ชุดเดียวกัน
 */

const { v } = require('../utils/validator');
const { CHAT_STATUS, CHAT_LIMITS } = require('../services/chat.service');

const body = () => v.string().min(1).max(CHAT_LIMITS.bodyMax).multiline().label('ข้อความ').required();
const clientMsgId = () => v.string().pattern(/^[A-Za-z0-9-]{8,36}$/, 'รหัสข้อความไม่ถูกต้อง').label('รหัสข้อความ');

const messageBody = Object.freeze({ body: body(), clientMsgId: clientMsgId() });
const guestStartBody = Object.freeze({
  name: v.string().min(2).max(150).label('ชื่อ').required(),
  email: v.email().label('อีเมล').required(),
  body: body(),
  clientMsgId: clientMsgId(),
});
const messagesQuery = Object.freeze({
  after: v.int().min(0).label('after'),
  before: v.int().min(1).label('before'),
  limit: v.int().min(1).max(100).label('จำนวน').default(CHAT_LIMITS.pageSize),
});
const readBody = Object.freeze({ lastId: v.int().min(0).label('ข้อความล่าสุด').required() });

const adminListQuery = Object.freeze({
  status: v.enum(CHAT_STATUS).label('สถานะ'),
  q: v.string().max(80).label('คำค้นหา'),
  page: v.int().min(1).max(10000).label('หน้า').default(1),
  limit: v.int().min(1).max(100).label('จำนวนต่อหน้า').default(30),
});
const adminStatusBody = Object.freeze({ status: v.enum(['closed', 'active']).label('สถานะ').required() });

module.exports = { messageBody, guestStartBody, messagesQuery, readBody, adminListQuery, adminStatusBody };
