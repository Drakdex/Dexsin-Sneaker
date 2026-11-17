'use strict';

/**
 * server/utils/response.js
 * ---------------------------------------------------------------------------
 * รูปแบบ Response มาตรฐานของ API ทั้งระบบ
 *   สำเร็จ : { success: true,  data, meta? }
 *   ผิดพลาด: { success: false, error: { code, message, details? } }  (สร้างใน errorHandler)
 */

function ok(res, data = null, meta) {
  const body = { success: true, data };
  if (meta !== undefined) body.meta = meta;
  return res.status(200).json(body);
}

function created(res, data = null, meta) {
  const body = { success: true, data };
  if (meta !== undefined) body.meta = meta;
  return res.status(201).json(body);
}

function noContent(res) {
  return res.status(204).end();
}

/**
 * สร้าง meta สำหรับการแบ่งหน้า
 * @param {{page:number, limit:number, total:number}} p
 */
function paginationMeta({ page, limit, total }) {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

module.exports = { ok, created, noContent, paginationMeta };
