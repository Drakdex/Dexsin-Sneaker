'use strict';

/**
 * server/controllers/admin/reports.controller.js — รายงาน (Phase 9)
 *   GET /admin/reports/sales     (+ .csv)  9.1 ยอดขาย/รายได้ (สรุป + เทียบช่วงก่อน + series + ช่องทาง/วิธีชำระ)
 *   GET /admin/reports/products  (+ .csv)  9.2 สินค้าขายดี (อันดับ · แบรนด์ · หมวด · SKU · ไซซ์)
 *   GET /admin/reports/orders    (+ .csv)  9.2 คำสั่งซื้อตามสถานะ (สร้าง/ชำระ/ยกเลิก)
 *   GET /admin/reports/bookings  (+ .csv)  9.2 การจองตามวันนัดรับ (อัตรามารับ · ช่วงเวลา · วันในสัปดาห์)
 *   GET /admin/reports/members   (+ .csv)  9.2 สมาชิก/ผู้ซื้อ/คะแนน
 * query: preset | from + to (YYYY-MM-DD) · group = day | week | month (ไม่ระบุ = เลือกตามความยาวช่วง)
 * CSV ส่งเป็น UTF-8 BOM ผ่าน sendCsv (กัน formula injection)
 */

const { ok } = require('../../utils/response');
const { sendCsv } = require('../../utils/csv');

const REPORTS = Object.freeze(['sales', 'products', 'orders', 'bookings', 'members']);

function createReportsController({ reports }) {
  const ctrl = {};
  for (const name of REPORTS) {
    ctrl[name] = async (req, res) => ok(res, await reports[name](req.valid.query));
    ctrl[`${name}Csv`] = async (req, res) => {
      const { filename, rows } = await reports[`${name}Csv`](req.valid.query);
      return sendCsv(res, filename, rows);
    };
  }
  return ctrl;
}

module.exports = { createReportsController, REPORTS };
