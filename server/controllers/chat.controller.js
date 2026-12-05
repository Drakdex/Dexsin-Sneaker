'use strict';

/**
 * server/controllers/chat.controller.js — Live Chat ฝั่งลูกค้า (Phase 13)
 *   GET  /chat/status         ผู้ดูแลออนไลน์? + จำนวนข้อความใหม่ของฉัน (badge ปุ่มแชท)
 *   GET  /chat/conversation   ห้องของฉัน + ข้อความ (?after= สำหรับ polling/ต่อเน็ตใหม่ · ?before= ประวัติ)
 *   POST /chat/conversations  Guest เริ่มแชท (ชื่อ + อีเมล + ข้อความแรก) → cookie httpOnly dx_chat
 *   POST /chat/messages       ส่งข้อความ (สมาชิก: สร้างห้องให้เองเมื่อส่งครั้งแรก)
 *   POST /chat/read           อ่านถึงข้อความ lastId
 * ห้องมาจาก session (user id) หรือ cookie ของ Guest เท่านั้น — ไม่รับ id ห้องจากหน้าเว็บ จึงเปิดห้องคนอื่นไม่ได้
 * ผู้ดูแลตอบแชทที่ /admin/chat (ไม่มีห้องฝั่งลูกค้า)
 */

const AppError = require('../utils/AppError');
const { ok, created } = require('../utils/response');
const { CHAT_LIMITS } = require('../services/chat.service');

const GUEST_COOKIE = 'dx_chat';

function createChatController({ chat, events = null, cookieSecure = false }) {
  const emit = (name, payload) => { if (events) events.emit(name, payload); };
  const cookieOptions = () => ({ httpOnly: true, secure: cookieSecure, sameSite: 'lax', path: '/', maxAge: CHAT_LIMITS.guestDays * 86_400_000 });

  function rejectAdmin(req) {
    if (req.user && req.user.role === 'admin') throw AppError.forbidden('ผู้ดูแลตอบแชทได้ที่หลังร้าน › Live Chat', 'CHAT_ADMIN_USE_BACKOFFICE');
  }
  /** ห้องของผู้เรียก (null = ยังไม่มี) */
  async function current(req) {
    rejectAdmin(req);
    if (req.user) return chat.byUser(req.user.id);
    return chat.byGuestToken(req.cookies ? req.cookies[GUEST_COOKIE] : undefined);
  }
  async function view(conv, query = {}) {
    const adminsOnline = await chat.adminsOnline();
    if (!conv) return { conversation: null, messages: [], hasMore: false, adminsOnline };
    const { rows, hasMore } = await chat.messages(conv.id, query);
    return {
      conversation: { status: conv.status, unread: await chat.unread(conv, 'customer'), readUpTo: Number(conv.admin_last_read_id) },
      messages: rows.map(chat.forCustomer(conv)),
      hasMore,
      adminsOnline,
    };
  }

  return {
    GUEST_COOKIE,

    async status(req, res) {
      if (req.user && req.user.role === 'admin') return ok(res, { adminsOnline: await chat.adminsOnline(), unread: 0, hasConversation: false, staff: true });
      const conv = await current(req);
      return ok(res, { adminsOnline: await chat.adminsOnline(), unread: await chat.unread(conv, 'customer'), hasConversation: !!conv, staff: false, realtime: !!(events && events.realtime) });
    },

    async conversation(req, res) {
      return ok(res, await view(await current(req), req.valid.query));
    },

    async startGuest(req, res) {
      rejectAdmin(req);
      if (req.user) throw AppError.badRequest('สมาชิกส่งข้อความได้เลยโดยไม่ต้องกรอกชื่อ', undefined, 'CHAT_MEMBER');
      const existing = await current(req);
      if (existing) throw AppError.conflict('มีห้องแชทอยู่แล้ว', 'CHAT_EXISTS');
      const { name, email, body, clientMsgId } = req.valid.body;
      const { conversation, message, token } = await chat.startGuest({ name, email, body, clientMsgId: clientMsgId || null, ip: req.ip || null });
      res.cookie(GUEST_COOKIE, token, cookieOptions());
      emit('message', { conversationId: Number(conversation.id), message: message.row, isNew: true });
      return created(res, await view(conversation));
    },

    async send(req, res) {
      rejectAdmin(req);
      let conv = await current(req);
      if (!conv && req.user) conv = await chat.ensureForMember(req.user.id, { ip: req.ip || null });
      if (!conv) throw AppError.unauthorized('กรุณากรอกชื่อและอีเมลก่อนเริ่มแชท', 'CHAT_GUEST_REQUIRED');
      const { body, clientMsgId } = req.valid.body;
      const result = await chat.send(conv.id, { senderType: 'customer', senderId: null, body, clientMsgId: clientMsgId || null });
      const fresh = await chat.byId(conv.id);
      if (!result.duplicate) emit('message', { conversationId: Number(conv.id), message: result.row });
      return created(res, { message: chat.forCustomer(fresh)(result.row), conversation: { status: fresh.status } });
    },

    async read(req, res) {
      const conv = await current(req);
      if (!conv) throw AppError.notFound('ยังไม่มีห้องแชท', 'CHAT_NOT_FOUND');
      const before = Number(conv.customer_last_read_id);
      const fresh = await chat.markRead(conv.id, 'customer', req.valid.body.lastId);
      if (Number(fresh.customer_last_read_id) !== before) emit('read', { conversationId: Number(conv.id), side: 'customer', lastId: Number(fresh.customer_last_read_id) });
      return ok(res, { lastReadId: Number(fresh.customer_last_read_id), unread: await chat.unread(fresh, 'customer') });
    },
  };
}

module.exports = { createChatController, GUEST_COOKIE };
