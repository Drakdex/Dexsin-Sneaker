'use strict';

/**
 * server/controllers/admin/marketing.controller.js — สมาชิก · โปรโมชั่น · คะแนน · วันเกิด · ของรางวัล · รายการแลก · ข้อความ (Phase 8.5)
 * เส้นทางดู server/routes/admin/index.js และ docs/API.md · id ผู้ดูแลมาจาก session (actor)
 */

const AppError = require('../../utils/AppError');
const { ok, created, paginationMeta } = require('../../utils/response');
const { actor } = require('../../services/admin/audit');
const V = require('../../validators/admin');

function createAdminMarketingController({ members, marketing, inbox, removeFile = async () => {}, notifier = null }) {
  const id = (req) => req.valid.params.id;
  const body = (req) => req.valid.body;
  const cross = (fn, b) => { const e = fn(b); if (e.length) throw AppError.validation(e); };

  return {
    // สมาชิก
    async members(req, res) { const { items, meta } = await members.list(req.valid.query); return ok(res, items, paginationMeta(meta)); },
    async member(req, res) { return ok(res, await members.detail(id(req))); },
    async memberStatus(req, res) { return ok(res, await members.setStatus(id(req), body(req), actor(req))); },
    async memberPoints(req, res) { return ok(res, await members.adjustPoints(id(req), body(req), actor(req))); },

    // โปรโมชั่น
    async promotions(req, res) {
      const { items, meta, personalCoupons } = await marketing.promotions(req.valid.query);
      return ok(res, items, { ...paginationMeta(meta), personalCoupons });
    },
    async promotionOptions(req, res) { return ok(res, await marketing.promotionOptions()); },
    async promotion(req, res) { return ok(res, await marketing.promotion(id(req))); },
    async createPromotion(req, res) { cross(V.crossCheckPromotion, body(req)); return created(res, await marketing.createPromotion(body(req), actor(req))); },
    async updatePromotion(req, res) { cross(V.crossCheckPromotion, body(req)); return ok(res, await marketing.updatePromotion(id(req), body(req), actor(req))); },
    async removePromotion(req, res) { return ok(res, await marketing.removePromotion(id(req), actor(req))); },
    async promotionImage(req, res) {
      const [file] = req.uploadedFiles || [];
      try { return ok(res, await marketing.setPromotionImage(id(req), file, actor(req))); } catch (error) {
        if (file) await removeFile(file.filePath, 'public').catch(() => {});
        throw error;
      }
    },
    async removePromotionImage(req, res) { return ok(res, await marketing.removePromotionImage(id(req), actor(req))); },

    // คะแนน / วันเกิด / ของรางวัล
    async rules(req, res) { return ok(res, await marketing.rules()); },
    async createRule(req, res) { return created(res, await marketing.saveRule(null, body(req), actor(req))); },
    async updateRule(req, res) { return ok(res, await marketing.saveRule(id(req), body(req), actor(req))); },
    async birthdays(req, res) { return ok(res, await marketing.birthdays()); },
    async createBirthday(req, res) { cross(V.crossCheckBirthday, body(req)); return created(res, await marketing.saveBirthday(null, body(req), actor(req))); },
    async updateBirthday(req, res) { cross(V.crossCheckBirthday, body(req)); return ok(res, await marketing.saveBirthday(id(req), body(req), actor(req))); },
    async rewards(req, res) { return ok(res, await marketing.rewards()); },
    async createReward(req, res) { cross(V.crossCheckReward, body(req)); return created(res, await marketing.saveReward(null, body(req), actor(req))); },
    async updateReward(req, res) { cross(V.crossCheckReward, body(req)); return ok(res, await marketing.saveReward(id(req), body(req), actor(req))); },
    async removeReward(req, res) { return ok(res, await marketing.removeReward(id(req), actor(req))); },
    async redemptions(req, res) { const { items, meta } = await marketing.redemptions(req.valid.query); return ok(res, items, paginationMeta(meta)); },
    async redemptionAction(req, res) { return ok(res, { redemption: await marketing.redemptionAction(id(req), body(req), actor(req)) }); },

    // ข้อความติดต่อ
    async contacts(req, res) {
      const { items, meta, counts } = await inbox.list(req.valid.query);
      return ok(res, items, { ...paginationMeta(meta), counts, mailConfigured: Boolean(notifier && notifier.configured) });
    },
    /** 11.1 sendEmail = true → ส่งคำตอบถึงอีเมลผู้ส่ง (รอผล เพื่อบอกผู้ดูแลว่าส่งถึงหรือไม่) */
    async updateContact(req, res) {
      const { sendEmail, ...rest } = body(req);
      const contact = await inbox.update(id(req), rest, actor(req));
      let email = null;
      if (sendEmail) {
        if (!contact.adminReply) throw AppError.validation([{ field: 'adminReply', message: 'กรอกคำตอบก่อนส่งอีเมล' }]);
        email = notifier && notifier.configured
          ? await notifier.contactReply(id(req))
          : { delivered: false, channel: 'none', error: 'MAIL_NOT_CONFIGURED' };
      }
      return ok(res, { contact, email });
    },
  };
}

module.exports = { createAdminMarketingController };
