'use strict';

/**
 * server/controllers/admin/orders.controller.js — คำสั่งซื้อ + การชำระเงิน (Phase 8.2)
 *   GET   /admin/orders                     รายการ + ตัวกรอง (meta แบ่งหน้า)
 *   GET   /admin/orders/:orderNumber        รายละเอียด + allowed
 *   POST  /admin/orders/:no/approve         อนุมัติการชำระเงิน (สลิปผ่าน)
 *   POST  /admin/orders/:no/reject          { reason } ปฏิเสธสลิป
 *   POST  /admin/orders/:no/cancel          { reason } ยกเลิก (เฉพาะยังไม่ชำระ)
 *   POST  /admin/orders/:no/refund          { reason, restock } ยกเลิก + คืนเงินคำสั่งซื้อที่ชำระแล้ว (11.2)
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
 * @param {{ orders: object, privateFilePath: (relPath: string) => string, notifier?: object|null }} deps
 *   openPrivateFile — เปิดสลิปจากที่เก็บไฟล์ (ค่าเริ่มต้น: file-store — ดิสก์หรือ Vercel Blob)
 *   privateFilePath — (ไม่บังคับ) แปลง path ใน DB เป็น path บนดิสก์ตรง ๆ — ใช้ใน preview/ทดสอบ
 *   notifier — (11.1) แจ้งลูกค้าทางอีเมลหลัง commit · ไม่รอผล (อีเมลช้า/ล้มไม่กระทบผู้ดูแล)
 */
function createAdminOrdersController({ orders, privateFilePath = null, openPrivateFile = null, notifier = null }) {
  const no = (req) => req.valid.params.orderNumber;
  const notify = (orderNumber, event, extra) => { if (notifier) notifier.order(orderNumber, event, extra).catch(() => {}); };
  return {
    async list(req, res) {
      const errors = crossCheckDateRange(req.valid.query);
      if (errors.length) throw AppError.validation(errors);
      const { items, meta } = await orders.list(req.valid.query);
      return ok(res, items, paginationMeta(meta));
    },
    async detail(req, res) { return ok(res, await orders.detail(no(req))); },
    async approve(req, res) {
      const d = await orders.approve(no(req), actor(req));
      notify(d.orderNumber, 'paid');
      return ok(res, d);
    },
    async reject(req, res) {
      const d = await orders.reject(no(req), req.valid.body, actor(req));
      notify(d.orderNumber, 'slip_rejected', { reason: req.valid.body.reason });
      return ok(res, d);
    },
    async cancel(req, res) {
      const d = await orders.cancel(no(req), req.valid.body, actor(req));
      notify(d.orderNumber, 'cancelled', { reason: req.valid.body.reason });
      return ok(res, d);
    },
    /** 11.2 คืนเงินคำสั่งซื้อที่ชำระแล้ว */
    async refund(req, res) {
      const d = await orders.refund(no(req), req.valid.body, actor(req));
      notify(d.orderNumber, 'refunded', { reason: req.valid.body.reason, pointsReversed: d.refund.pointsReversed });
      return ok(res, d);
    },
    async status(req, res) {
      const d = await orders.setStatus(no(req), req.valid.body, actor(req));
      if (req.valid.body.to === 'shipped') notify(d.orderNumber, 'shipped');
      return ok(res, d);
    },
    async note(req, res) { return ok(res, await orders.setNote(no(req), req.valid.body, actor(req))); },

    async slip(req, res) {
      const id = req.valid.params.id;
      const file = await orders.slipFile(id);
      const ext = UPLOAD_IMAGE_TYPES[file.mimeType];
      if (!ext) throw AppError.notFound('ไม่พบหลักฐานการโอนของรายการนี้', 'SLIP_NOT_FOUND');
      const missing = () => AppError.notFound('ไฟล์หลักฐานการโอนไม่อยู่ในที่เก็บแล้ว', 'SLIP_FILE_MISSING');
      let stream;
      if (privateFilePath) {
        // ระบุ path บนดิสก์ตรง (preview / ทดสอบ)
        stream = fs.createReadStream(privateFilePath(file.filePath));
        await new Promise((resolve, reject) => {
          stream.once('open', resolve);
          stream.once('error', (error) => reject(error.code === 'ENOENT' ? missing() : error));
        });
      } else {
        const opened = await openPrivateFile(file.filePath); // ดิสก์ (XAMPP) หรือ Vercel Blob
        if (!opened) throw missing();
        stream = opened.stream;
      }
      res.set({
        'Content-Type': file.mimeType,
        'Content-Disposition': `inline; filename="slip-${id}.${ext}"`,
        'Cache-Control': 'no-store, private',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      });
      await new Promise((resolve, reject) => {
        stream.on('error', reject);
        stream.on('end', resolve);
        stream.pipe(res);
      });
    },
  };
}

module.exports = { createAdminOrdersController };
