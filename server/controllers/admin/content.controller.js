'use strict';

/**
 * server/controllers/admin/content.controller.js — ตั้งค่าร้าน + เนื้อหา About (Phase 8.6)
 *   GET   /admin/settings                       ค่าตั้งทั้งหมดตามกลุ่ม + สถานะ (demoMode, realPaymentReady, contactPlaceholders)
 *   PATCH /admin/settings                       { values: { key: value }, confirmDisableDemo? }
 *   POST / DELETE /admin/settings/payment-qr     รูป QR รับเงินของร้าน (multipart image) / ลบ
 *   POST / DELETE /admin/settings/intro-music    เพลง Intro (multipart audio: MP3/M4A/OGG/WAV) / ลบ
 *   GET/POST/PUT/DELETE /admin/about/sections(/:id) · POST /admin/about/sections/:id/image (multipart image)
 *   GET/POST/PUT/DELETE /admin/team(/:id)       · POST /admin/team/:id/photo (multipart image)
 */

const { ok, created } = require('../../utils/response');
const { actor } = require('../../services/admin/audit');

function createAdminContentController({ settings, about, removeFile = async () => {} }) {
  const id = (req) => req.valid.params.id;
  const body = (req) => req.valid.body;
  /** อัปโหลดแล้วบันทึกไม่สำเร็จ → ลบไฟล์ที่เพิ่งเขียน */
  async function withFile(req, work) {
    const [file] = req.uploadedFiles || [];
    try { return await work(file); } catch (error) {
      if (file) await removeFile(file.filePath, 'public').catch(() => {});
      throw error;
    }
  }
  return {
    async settings(req, res) {
      // ขนาดไฟล์สูงสุดจริงของ server (บน Vercel เล็กกว่าบนเครื่อง) — ให้หน้าตั้งค่าตรวจก่อนส่งได้ตรงกัน
      const { upload } = require('../../config/env');
      const limits = { imageBytes: upload.maxFileSizeBytes, audioBytes: upload.maxAudioBytes };
      return ok(res, { ...(await settings.list()), limits });
    },
    async updateSettings(req, res) {
      const values = req.body && typeof req.body.values === 'object' ? req.body.values : null;
      return ok(res, await settings.update({ values, confirmDisableDemo: body(req).confirmDisableDemo }, actor(req)));
    },
    /** รูป QR รับเงินของร้าน (multipart image) / ลบ */
    async paymentQr(req, res) { return ok(res, await withFile(req, (f) => settings.setPaymentQr(f, actor(req)))); },
    async removePaymentQr(req, res) { return ok(res, await settings.removePaymentQr(actor(req))); },
    /** เพลง Intro (multipart audio) / ลบ */
    async introMusic(req, res) { return ok(res, await withFile(req, (f) => settings.setIntroMusic(f, actor(req)))); },
    async removeIntroMusic(req, res) { return ok(res, await settings.removeIntroMusic(actor(req))); },

    async sections(req, res) { return ok(res, await about.sections()); },
    async createSection(req, res) { return created(res, await about.saveSection(null, body(req), actor(req))); },
    async updateSection(req, res) { return ok(res, await about.saveSection(id(req), body(req), actor(req))); },
    async removeSection(req, res) { return ok(res, await about.removeSection(id(req), actor(req))); },
    async sectionImage(req, res) { return ok(res, await withFile(req, (f) => about.setSectionImage(id(req), f, actor(req)))); },

    async team(req, res) { return ok(res, await about.team()); },
    async createMember(req, res) { return created(res, await about.saveMember(null, body(req), actor(req))); },
    async updateMember(req, res) { return ok(res, await about.saveMember(id(req), body(req), actor(req))); },
    async removeMember(req, res) { return ok(res, await about.removeMember(id(req), actor(req))); },
    async memberPhoto(req, res) { return ok(res, await withFile(req, (f) => about.setMemberPhoto(id(req), f, actor(req)))); },
  };
}

module.exports = { createAdminContentController };
