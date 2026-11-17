'use strict';

/**
 * server/controllers/admin/reports.controller.js — รายงาน (Phase 9)
 *   GET /admin/reports/sales       JSON (สรุป + เทียบช่วงก่อน + series + ช่องทาง/วิธีชำระ)
 *   GET /admin/reports/sales.csv   ไฟล์ CSV (UTF-8 BOM)
 * query: preset | from + to (YYYY-MM-DD) · group = day | week | month (ไม่ระบุ = เลือกตามความยาวช่วง)
 */

const { ok } = require('../../utils/response');
const { sendCsv } = require('../../utils/csv');

function createReportsController({ reports }) {
  return {
    async sales(req, res) { return ok(res, await reports.sales(req.valid.query)); },
    async salesCsv(req, res) {
      const { filename, rows } = await reports.salesCsv(req.valid.query);
      return sendCsv(res, filename, rows);
    },
  };
}

module.exports = { createReportsController };
