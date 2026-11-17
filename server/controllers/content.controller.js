'use strict';

/**
 * server/controllers/content.controller.js — หน้าเนื้อหาร้าน (ไม่ต้องเข้าสู่ระบบ)
 *   POST /contacts     ส่งข้อความติดต่อร้าน (สมาชิก: ผูก user_id จาก session) → 201 { contact: { ticketNumber, ... } }
 *   GET  /pages/about  เนื้อหาหน้า About Us (sections + team)
 */

const { ok, created } = require('../utils/response');

function createContentController({ contacts, pages }) {
  return {
    async submitContact(req, res) {
      const contact = await contacts.submit({
        ...req.valid.body,
        userId: req.user ? req.user.id : null,
        ip: req.ip || null,
      });
      return created(res, { contact });
    },
    async about(req, res) { return ok(res, await pages.about()); },
  };
}

module.exports = { createContentController };
