'use strict';

/**
 * server/controllers/admin/overview.controller.js
 *   GET /admin/overview   ตัวเลขงานที่ต้องทำ + รายการที่ต้องดูก่อน
 *   GET /admin/activity   บันทึกการทำงานของผู้ดูแล (แบ่งหน้า)
 */

const { ok, paginationMeta } = require('../../utils/response');

function createOverviewController({ overview }) {
  return {
    async overview(req, res) { return ok(res, await overview.overview()); },
    async activity(req, res) {
      const { items, meta } = await overview.activity(req.valid.query);
      return ok(res, items, paginationMeta(meta));
    },
  };
}

module.exports = { createOverviewController };
