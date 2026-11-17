'use strict';

/**
 * server/controllers/admin/admins.controller.js — จัดการผู้ดูแลระบบ (Phase 11.4)
 *   GET  /admin/admins               รายชื่อผู้ดูแล
 *   POST /admin/admins               { email, reason } ให้สิทธิ์ผู้ดูแลแก่สมาชิกที่สมัครแล้ว
 *   POST /admin/admins/:id/revoke    { reason } ถอนสิทธิ์กลับเป็นสมาชิก
 */

const { ok } = require('../../utils/response');
const { actor } = require('../../services/admin/audit');

function createAdminAdminsController({ admins }) {
  return {
    async list(req, res) { return ok(res, await admins.list(req.user.id)); },
    async grant(req, res) { return ok(res, await admins.grant(req.valid.body, actor(req))); },
    async revoke(req, res) { return ok(res, await admins.revoke(req.valid.params.id, req.valid.body, actor(req))); },
  };
}

module.exports = { createAdminAdminsController };
