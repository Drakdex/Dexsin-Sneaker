'use strict';

/**
 * server/controllers/auth.controller.js — สมาชิก (Phase 6)
 *   POST /api/v1/auth/register         สมัครสมาชิก → เข้าสู่ระบบทันที (cookie httpOnly)
 *   POST /api/v1/auth/login            เข้าสู่ระบบ
 *   POST /api/v1/auth/logout           ออกจากระบบ
 *   GET  /api/v1/auth/me               ผู้ใช้ปัจจุบัน หรือ null (ไม่ตอบ 401 เพื่อให้ header ใช้ได้ทุกหน้า)
 *   POST /api/v1/auth/forgot-password  ขอลิงก์รีเซ็ต — ตอบข้อความเดียวกันเสมอ (เดาไม่ได้ว่าอีเมลไหนมีบัญชี)
 *   POST /api/v1/auth/reset-password   ตั้งรหัสใหม่ด้วยลิงก์ → เข้าสู่ระบบทันที
 *   GET  /api/v1/account               ข้อมูลบัญชี
 *   PATCH /api/v1/account/profile      แก้ข้อมูลส่วนตัว
 *   PUT  /api/v1/account/password      เปลี่ยนรหัสผ่าน (เซสชันอื่นหลุดทั้งหมด)
 *   GET/POST /api/v1/account/addresses, PUT/DELETE /:id, PATCH /:id/default
 *   GET  /api/v1/account/loyalty       คะแนนสะสม
 */

const { ok, created } = require('../utils/response');
const { publicUser } = require('../services/auth.service');

const FORGOT_MESSAGE = 'ถ้าอีเมลนี้มีบัญชีอยู่ เราได้ส่งลิงก์ตั้งรหัสผ่านใหม่ให้แล้ว ลิงก์ใช้ได้ครั้งเดียว';

function createAuthController({ auth, account, mailer, tokens, appUrl, resetTtlMinutes, isProduction }) {
  const signIn = (res, userRow) => {
    tokens.setAuthCookie(res, tokens.signAccessToken(userRow));
    return publicUser(userRow);
  };
  const body = (req) => req.valid.body;

  return {
    async register(req, res) {
      const user = await auth.register(body(req));
      return created(res, { user: signIn(res, user) });
    },

    async login(req, res) {
      const user = await auth.login(body(req));
      return ok(res, { user: signIn(res, user) });
    },

    async logout(req, res) {
      tokens.clearAuthCookie(res);
      return ok(res, { loggedOut: true });
    },

    async me(req, res) {
      return ok(res, { user: req.user ? { id: req.user.id, role: req.user.role, firstName: req.user.firstName, lastName: req.user.lastName, email: req.user.email } : null });
    },

    async forgotPassword(req, res) {
      const result = await auth.requestPasswordReset({ email: body(req).email, ip: req.ip });
      if (result) {
        const link = `${appUrl.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(result.token)}`;
        await mailer.sendPasswordReset({ to: result.user.email, name: result.user.first_name, link, expiresInMinutes: resetTtlMinutes });
      }
      const meta = isProduction || mailer.configured ? undefined : {
        devNotice: 'ระบบยังไม่ได้เชื่อมต่อบริการอีเมล — ในโหมดพัฒนา ลิงก์รีเซ็ตจะแสดงใน console ของ server (npm start)',
      };
      return ok(res, { message: FORGOT_MESSAGE }, meta);
    },

    async resetPassword(req, res) {
      const user = await auth.resetPassword(body(req));
      return ok(res, { user: signIn(res, user) });
    },

    async getAccount(req, res) {
      return ok(res, await account.getProfile(req.user.id));
    },

    async updateProfile(req, res) {
      return ok(res, await account.updateProfile(req.user.id, body(req)));
    },

    async changePassword(req, res) {
      const user = await auth.changePassword({ userId: req.user.id, ...body(req) });
      // token_version เปลี่ยนแล้ว → ออก cookie ใหม่ให้อุปกรณ์นี้ อุปกรณ์อื่นหลุด
      signIn(res, user);
      return ok(res, { changed: true });
    },

    async listAddresses(req, res) {
      return ok(res, await account.listAddresses(req.user.id));
    },
    async createAddress(req, res) {
      return created(res, await account.createAddress(req.user.id, body(req)));
    },
    async updateAddress(req, res) {
      return ok(res, await account.updateAddress(req.user.id, req.valid.params.id, body(req)));
    },
    async setDefaultAddress(req, res) {
      return ok(res, await account.setDefaultAddress(req.user.id, req.valid.params.id));
    },
    async deleteAddress(req, res) {
      return ok(res, await account.deleteAddress(req.user.id, req.valid.params.id));
    },

    async loyalty(req, res) {
      return ok(res, await account.loyalty(req.user.id));
    },
  };
}

module.exports = { createAuthController, FORGOT_MESSAGE };
