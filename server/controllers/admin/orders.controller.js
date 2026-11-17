'use strict';

/**
 * server/controllers/admin/orders.controller.js — คำสั่งซื้อ + การชำระเงิน (Phase 8.2)
 *   GET   /admin/orders                     รายการ + ตัวกรอง (meta แบ่งหน้า)
 *   GET   /admin/orders/:orderNumber        รายละเอียด + allowed
 *   POST  /admin/orders/:no/approve         อนุมัติการชำระเงิน (สลิปผ่าน)
 *   POST  /admin/orders/:no/reject          { reason } ปฏิเสธสลิป
 *   POST  /admin/orders/:no/cancel          { reason } ยกเลิก (เฉพาะยังไม่ชำระ)
 *   POST  /admin/orders/:no/status          { to, carrier?, trackingNumber?, note? }
 *   PATCH /admin/orders/:no/note            { adminNote }
 *   GET   /admin/payments/:id/slip          ไฟล์สลิป (private) — no-store, nosniff, CSP ปิดทุกอย่างยกเว้นรูป
 */

const fs = require('node:fs');
const AppError = require('../../utils/AppError');
const { ok, paginationMeta } = require('../../utils/response');
const { actor } = require('../../services/admin/audit');
const { UPLOAD_IMAGE_TYPES } = require('../../config/constants');
const { crossCheckDateRange } = require('../../validators/admin');

/**
 * @param {{ orders: object, privateFilePath: (relPath: string) => string }} deps
 *   privateFilePath — แปลง path ใน DB เป็น path จริงใน storage/private (production: resolveStoredPath กัน path traversal)
 */
function createAdminOrdersController({ orders, privateFilePath }) {
  const no = (req) => req.valid.params.orderNumber;
  return {
    async list(req, res) {
      const errors = crossCheckDateRange(req.valid.query);
      if (errors.length) throw AppError.validation(errors);
      const { items, meta } = await orders.list(req.valid.query);
      return ok(res, items, paginationMeta(meta));
    },
    async detail(req, res) { return ok(res, await orders.detail(no(req))); },
    async approve(req, res) { return ok(res, await orders.approve(no(req), actor(req))); },
    async reject(req, res) { return ok(res, await orders.reject(no(req), req.valid.body, actor(req))); },
    async cancel(req, res) { return ok(res, await orders.cancel(no(req), req.valid.body, actor(req))); },
    async status(req, res) { return ok(res, await orders.setStatus(no(req), req.valid.body, actor(req))); },
    async note(req, res) { return ok(res, await orders.setNote(no(req), req.valid.body, actor(req))); },

    async slip(req, res) {
      const id = req.valid.params.id;
      const file = await orders.slipFile(id);
      const ext = UPLOAD_IMAGE_TYPES[file.mimeType];
      if (!ext) throw AppError.notFound('ไม่พบหลักฐานการโอนของรายการนี้', 'SLIP_NOT_FOUND');
      const absolute = privateFilePath(file.filePath);
      await new Promise((resolve, reject) => {
        const stream = fs.createReadStream(absolute);
        stream.on('error', (error) => reject(error.code === 'ENOENT'
          ? AppError.notFound('ไฟล์หลักฐานการโอนไม่อยู่ในที่เก็บแล้ว', 'SLIP_FILE_MISSING') : error));
        stream.on('open', () => {
          res.set({
            'Content-Type': file.mimeType,
            'Content-Disposition': `inline; filename="slip-${id}.${ext}"`,
            'Cache-Control': 'no-store, private',
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
          });
          stream.pipe(res);
          stream.on('end', resolve);
        });
      });
    },
  };
}

module.exports = { createAdminOrdersController };
