'use strict';

/**
 * server/controllers/admin/chat.controller.js — Live Chat ฝั่งผู้ดูแล (Phase 13 · requireAdmin ทั้ง router)
 *   GET   /admin/chat/summary                       จำนวนต่อสถานะ + ข้อความยังไม่อ่าน (badge เมนู)
 *   GET   /admin/chat/conversations                 รายการห้อง ?status=&q=&page=
 *   GET   /admin/chat/conversations/:id/messages    ข้อความ ?after=&before=
 *   POST  /admin/chat/conversations/:id/messages    ตอบลูกค้า
 *   POST  /admin/chat/conversations/:id/read        อ่านแล้ว
 *   PATCH /admin/chat/conversations/:id             ปิด / เปิดห้องใหม่ (บันทึก admin_activity_logs)
 * ทุกคำขอบันทึกว่าผู้ดูแลออนไลน์ (chat_admin_presence) — หน้า Live Chat เรียกเป็นระยะจึงถือเป็นการออนไลน์
 */

const { ok, created } = require('../../utils/response');

function createAdminChatController({ chat, events = null }) {
  const emit = (name, payload) => { if (events) events.emit(name, payload); };
  const seen = (req) => chat.touchPresence(req.user.id);

  return {
    async summary(req, res) {
      await seen(req);
      return ok(res, await chat.summary());
    },

    async list(req, res) {
      await seen(req);
      return ok(res, { ...(await chat.list(req.valid.query)), realtime: !!(events && events.realtime) });
    },

    async messages(req, res) {
      await seen(req);
      const c = await chat.getForAdmin(req.valid.params.id);
      const { rows, hasMore } = await chat.messages(c.id, req.valid.query);
      return ok(res, { conversation: chat.toListRow(c), messages: rows.map(chat.forAdmin(c, await chat.adminNames(rows))), hasMore });
    },

    async send(req, res) {
      await seen(req);
      const c = await chat.getForAdmin(req.valid.params.id);
      const { body, clientMsgId } = req.valid.body;
      const result = await chat.send(c.id, { senderType: 'admin', senderId: req.user.id, body, clientMsgId: clientMsgId || null });
      if (!result.duplicate) emit('message', { conversationId: Number(c.id), message: result.row });
      const fresh = await chat.getForAdmin(c.id);
      return created(res, { message: chat.forAdmin(fresh, { [req.user.id]: req.user.firstName })(result.row), conversation: chat.toListRow(fresh) });
    },

    async read(req, res) {
      await seen(req);
      const c = await chat.getForAdmin(req.valid.params.id);
      const fresh = await chat.markRead(c.id, 'admin', req.valid.body.lastId);
      if (Number(fresh.admin_last_read_id) !== Number(c.admin_last_read_id)) emit('read', { conversationId: Number(c.id), side: 'admin', lastId: Number(fresh.admin_last_read_id) });
      return ok(res, { conversation: chat.toListRow(await chat.getForAdmin(c.id)) });
    },

    async setStatus(req, res) {
      const before = await chat.getForAdmin(req.valid.params.id);
      const conversation = await chat.setStatus(before.id, req.valid.body.status, { adminId: req.user.id, ip: req.ip || null });
      if (conversation.status !== before.status) emit('status', { conversationId: conversation.id, status: conversation.status });
      return ok(res, { conversation });
    },
  };
}

module.exports = { createAdminChatController };
