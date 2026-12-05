'use strict';

/**
 * server/routes/admin/index.js — /api/v1/admin/* (Phase 8)
 * ---------------------------------------------------------------------------
 * createAdminRouter(deps) — factory รับ dependency ทั้งหมด:
 *   db        { query, queryOne, withTransaction } (MySQL จริง หรือ SQLite ใน preview/test)
 *   auth      middleware ตรวจสิทธิ์ — production = requireAdmin · ใส่ที่ระดับ router ก่อนทุก route
 *             (route ที่เพิ่มภายหลังได้รับการป้องกันอัตโนมัติ — มี unit test ตรวจทุก route)
 *   checkout / bookings  service เดิมของ Phase 7 (markPaid, cancelOrder, close, expireOverdue)
 * createDefaultAdminRouter() — ต่อสาย production (MySQL + requireAdmin) ใช้ใน server/routes/index.js
 *
 * ขั้นย่อย: 8.1 overview/activity · 8.2 orders/payments · 8.3 bookings · 8.4 catalog · 8.5 members/marketing · 8.6 settings
 *          9 reports · 11.1 notifier (อีเมลแจ้งลูกค้า — null = ไม่ส่ง) · 11.2 refund · 11.4 admins · 13 Live Chat
 */

const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const validate = require('../../middleware/validate');
const { createAudit } = require('../../services/admin/audit');
const { createOverviewService } = require('../../services/admin/overview.service');
const { createOverviewController } = require('../../controllers/admin/overview.controller');
const { createAdminOrdersService } = require('../../services/admin/orders.service');
const { createAdminOrdersController } = require('../../controllers/admin/orders.controller');
const { createAdminBookingsService } = require('../../services/admin/bookings.service');
const { createAdminBookingsController } = require('../../controllers/admin/bookings.controller');
const V = require('../../validators/admin');

const { createAdminProductsService } = require('../../services/admin/products.service');
const { createAdminTaxonomyService } = require('../../services/admin/taxonomy.service');
const { createAdminCatalogController } = require('../../controllers/admin/catalog.controller');
const { createAdminMembersService } = require('../../services/admin/members.service');
const { createAdminMarketingService } = require('../../services/admin/marketing.service');
const { createAdminInboxService } = require('../../services/admin/inbox.service');
const { createAdminMarketingController } = require('../../controllers/admin/marketing.controller');
const { createAdminStoreSettingsService } = require('../../services/admin/store-settings.service');
const { createAdminAboutService } = require('../../services/admin/about-content.service');
const { createAdminContentController } = require('../../controllers/admin/content.controller');
const { createReportsService } = require('../../services/admin/reports.service');
const { createReportsController, REPORTS } = require('../../controllers/admin/reports.controller');
const { createAdminAdminsService } = require('../../services/admin/admins.service');
const { createAdminAdminsController } = require('../../controllers/admin/admins.controller');
const { createChatService } = require('../../services/chat.service');
const { createAdminChatController } = require('../../controllers/admin/chat.controller');
const { chatEvents } = require('../../realtime/chat-events');
const VC = require('../../validators/chat');
const AppError = require('../../utils/AppError');
const promptpay = require('../../utils/promptpay');
const { sendQrSvg } = require('../../controllers/commerce.controller');

/** ค่าเริ่มต้น: เปิดสลิปจากที่เก็บไฟล์ (storage/private บนดิสก์ หรือ private/ ใน Vercel Blob) — กัน path traversal ใน file-store */
const defaultOpenPrivate = (rel) => require('../../middleware/upload').openStoredFile(rel, 'private');
const defaultUpload = (opts) => require('../../middleware/upload').uploadImages(opts);
const defaultUploadAudio = (opts) => require('../../middleware/upload').uploadAudio(opts);
const defaultRemove = (rel, visibility) => require('../../middleware/upload').removeStoredFile(rel, visibility);

function createAdminRouter({
  db, auth, checkout = null, bookings = null, settings = async () => ({}), privateFilePath = null, openPrivateFile = defaultOpenPrivate,
  uploadImages = defaultUpload, uploadAudio = defaultUploadAudio, removeFile = defaultRemove, timezone = '+07:00', notifier = null, chatEvents: events = chatEvents,
}) {
  if (!auth) throw new Error('createAdminRouter: ต้องระบุ auth (requireAdmin)');
  const router = express.Router();
  const h = asyncHandler;
  router.use(...[].concat(auth));
  const audit = createAudit({ timezone });

  // 8.1 ภาพรวม / บันทึกการทำงาน
  const overview = createOverviewController({ overview: createOverviewService({ db, checkout, bookings, timezone }) });
  router.get('/overview', h(overview.overview));
  router.get('/activity', validate({ query: V.activityQuery }), h(overview.activity));

  // 8.2 คำสั่งซื้อ / การชำระเงิน
  const orders = createAdminOrdersController({
    orders: createAdminOrdersService({ db, checkout, audit, settings, timezone }),
    privateFilePath,
    openPrivateFile,
    notifier,
  });
  const order = validate({ params: V.orderParams });
  router.get('/orders', validate({ query: V.orderListQuery }), h(orders.list));
  router.get('/orders/:orderNumber', order, h(orders.detail));
  router.post('/orders/:orderNumber/approve', order, h(orders.approve));
  router.post('/orders/:orderNumber/reject', validate({ params: V.orderParams, body: V.rejectBody }), h(orders.reject));
  router.post('/orders/:orderNumber/cancel', validate({ params: V.orderParams, body: V.cancelBody }), h(orders.cancel));
  router.post('/orders/:orderNumber/refund', validate({ params: V.orderParams, body: V.refundBody }), h(orders.refund));
  router.post('/orders/:orderNumber/status', validate({ params: V.orderParams, body: V.orderStatusBody }), h(orders.status));
  router.patch('/orders/:orderNumber/note', validate({ params: V.orderParams, body: V.orderNoteBody }), h(orders.note));
  router.get('/payments/:id/slip', validate({ params: V.paymentParams }), h(orders.slip));

  // 8.3 การจอง
  const bk = createAdminBookingsController({ bookings: createAdminBookingsService({ db, bookings, checkout, audit, timezone }), notifier });
  const booking = validate({ params: V.bookingParams });
  router.get('/bookings', validate({ query: V.bookingListQuery }), h(bk.list));
  router.post('/bookings/:bookingNumber/confirm', booking, h(bk.confirm));
  router.post('/bookings/:bookingNumber/ready', booking, h(bk.ready));
  router.post('/bookings/:bookingNumber/complete', booking, h(bk.complete));
  router.post('/bookings/:bookingNumber/cancel', validate({ params: V.bookingParams, body: V.cancelBody }), h(bk.cancel));
  router.post('/bookings/:bookingNumber/no-show', booking, h(bk.noShow));

  // 8.4 แคตตาล็อก: สินค้า · สี · SKU · สต็อก · รูป · แบรนด์ · หมวดหมู่ · แบนเนอร์
  const cat = createAdminCatalogController({
    products: createAdminProductsService({ db, audit, removeFile, timezone }),
    taxonomy: createAdminTaxonomyService({ db, audit, removeFile, timezone }),
    removeFile,
  });
  const byId = validate({ params: V.idParams });
  const withBody = (schema) => validate({ params: V.idParams, body: schema });
  router.get('/products', validate({ query: V.productListQuery }), h(cat.list));
  router.get('/products/options', h(cat.options));
  router.get('/products/:id', byId, h(cat.detail));
  router.post('/products', validate({ body: V.productBody }), h(cat.create));
  router.put('/products/:id', withBody(V.productBody), h(cat.update));
  router.get('/products/:id/deletion-impact', byId, h(cat.deletionImpact)); // 8.7
  router.delete('/products/:id', withBody(V.productDeleteBody), h(cat.remove));
  router.post('/products/:id/restore', byId, h(cat.restore));
  router.post('/products/:id/colors', withBody(V.colorBody), h(cat.addColor));
  router.put('/colors/:id', withBody(V.colorUpdateBody), h(cat.updateColor));
  router.post('/colors/:id/variants', withBody(V.variantsBody), h(cat.addVariants));
  router.patch('/variants/:id', withBody(V.variantUpdateBody), h(cat.updateVariant));
  router.post('/variants/:id/restock', withBody(V.restockBody), h(cat.restock));
  router.post('/variants/:id/adjust', withBody(V.adjustBody), h(cat.adjust));
  router.get('/variants/:id/movements', validate({ params: V.idParams, query: V.movementsQuery }), h(cat.movements));
  router.get('/stock', validate({ query: V.stockListQuery }), h(cat.stock));
  router.post('/products/:id/images', byId, ...uploadImages({ context: 'product', field: 'images', maxFiles: 8 }), h(cat.addImages));
  router.put('/products/:id/images/order', withBody(V.imageOrderBody), h(cat.reorder));
  router.patch('/images/:id', withBody(V.imageUpdateBody), h(cat.updateImage));
  router.post('/images/:id/primary', byId, h(cat.setPrimary));
  router.delete('/images/:id', byId, h(cat.removeImage));
  for (const [path, kind, schema] of [['brands', 'brands', V.taxonomyBody], ['categories', 'categories', V.categoryBody]]) {
    const t = cat.taxonomy(kind);
    router.get(`/${path}`, h(t.list));
    router.post(`/${path}`, validate({ body: schema }), h(t.create));
    router.put(`/${path}/:id`, withBody(schema), h(t.update));
    router.delete(`/${path}/:id`, validate({ params: V.idParams, query: V.taxonomyRemoveQuery }), h(t.remove));
  }
  // 8.8 รูปจริงของหมวดหมู่ — JPG/PNG/WebP เท่านั้น (ตรวจจาก magic bytes) · ระบบเก็บไฟล์เดิม (ดิสก์ / Vercel Blob)
  router.post('/categories/:id/image', byId, ...uploadImages({ context: 'category', field: 'image', types: ['image/jpeg', 'image/png', 'image/webp'] }), h(cat.setCategoryImage));
  router.delete('/categories/:id/image', byId, h(cat.removeCategoryImage));
  router.get('/banners', h(cat.banners));
  router.post('/banners', ...uploadImages({ context: 'banner', field: 'image' }), h(cat.createBanner));
  router.put('/banners/:id', byId, ...uploadImages({ context: 'banner', field: 'image', required: false }), h(cat.updateBanner));
  router.delete('/banners/:id', byId, h(cat.removeBanner));

  // 8.5 สมาชิก · โปรโมชั่น · คะแนน · วันเกิด · ของรางวัล · รายการแลก · ข้อความติดต่อ
  const mk = createAdminMarketingController({
    members: createAdminMembersService({ db, audit, timezone }),
    marketing: createAdminMarketingService({ db, audit, removeFile, timezone }),
    inbox: createAdminInboxService({ db, audit, timezone }),
    removeFile,
    notifier,
  });
  router.get('/members', validate({ query: V.memberListQuery }), h(mk.members));
  router.get('/members/:id', byId, h(mk.member));
  router.post('/members/:id/status', withBody(V.memberStatusBody), h(mk.memberStatus));
  router.post('/members/:id/points', withBody(V.pointsBody), h(mk.memberPoints));
  router.get('/promotions', validate({ query: V.promotionListQuery }), h(mk.promotions));
  router.get('/promotions/options', h(mk.promotionOptions));
  router.get('/promotions/:id', byId, h(mk.promotion));
  router.post('/promotions', validate({ body: V.promotionBody }), h(mk.createPromotion));
  router.put('/promotions/:id', withBody(V.promotionBody), h(mk.updatePromotion));
  router.delete('/promotions/:id', byId, h(mk.removePromotion));
  router.post('/promotions/:id/image', byId, ...uploadImages({ context: 'promotion', field: 'image' }), h(mk.promotionImage));
  router.delete('/promotions/:id/image', byId, h(mk.removePromotionImage));
  router.get('/loyalty-rules', h(mk.rules));
  router.post('/loyalty-rules', validate({ body: V.loyaltyRuleBody }), h(mk.createRule));
  router.put('/loyalty-rules/:id', withBody(V.loyaltyRuleBody), h(mk.updateRule));
  router.get('/birthday-privileges', h(mk.birthdays));
  router.post('/birthday-privileges', validate({ body: V.birthdayBody }), h(mk.createBirthday));
  router.put('/birthday-privileges/:id', withBody(V.birthdayBody), h(mk.updateBirthday));
  router.get('/rewards', h(mk.rewards));
  router.post('/rewards', validate({ body: V.rewardBody }), h(mk.createReward));
  router.put('/rewards/:id', withBody(V.rewardBody), h(mk.updateReward));
  router.delete('/rewards/:id', byId, h(mk.removeReward));
  router.get('/redemptions', validate({ query: V.redemptionListQuery }), h(mk.redemptions));
  router.post('/redemptions/:id', withBody(V.redemptionActionBody), h(mk.redemptionAction));
  router.get('/contacts', validate({ query: V.contactListQuery }), h(mk.contacts));
  router.patch('/contacts/:id', withBody(V.contactUpdateBody), h(mk.updateContact));

  // 13 Live Chat
  const chat = createAdminChatController({ chat: createChatService({ db, audit, timezone }), events });
  const chatId = { params: V.idParams };
  router.get('/chat/summary', h(chat.summary));
  router.get('/chat/conversations', validate({ query: VC.adminListQuery }), h(chat.list));
  router.get('/chat/conversations/:id/messages', validate({ ...chatId, query: VC.messagesQuery }), h(chat.messages));
  router.post('/chat/conversations/:id/messages', validate({ ...chatId, body: VC.messageBody }), h(chat.send));
  router.post('/chat/conversations/:id/read', validate({ ...chatId, body: VC.readBody }), h(chat.read));
  router.patch('/chat/conversations/:id', validate({ ...chatId, body: VC.adminStatusBody }), h(chat.setStatus));

  // 8.6 ตั้งค่าร้าน · เนื้อหา About (ข้อความ ทีมงาน ภาพบรรยากาศ)
  const ct = createAdminContentController({
    settings: createAdminStoreSettingsService({ db, audit, removeFile, timezone }),
    about: createAdminAboutService({ db, audit, removeFile, timezone }),
    removeFile,
  });
  router.get('/settings', h(ct.settings));
  // QR พร้อมเพย์แบบไม่ระบุยอด จากค่าที่บันทึกแล้ว — ให้ผู้ดูแลสแกนตรวจชื่อผู้รับก่อนเปิดให้ลูกค้าใช้
  router.get('/settings/promptpay-qr', h(async (req, res) => {
    const id = (await settings())['payment.promptpay_id'];
    if (!promptpay.accountOf(id)) throw AppError.notFound('ยังไม่ได้ตั้ง PromptPay', 'PROMPTPAY_NOT_SET');
    sendQrSvg(res, await promptpay.qrSvg(promptpay.buildPayload(id)));
  }));
  router.patch('/settings', validate({ body: V.settingsBody }), h(ct.updateSettings));
  router.post('/settings/payment-qr', ...uploadImages({ context: 'page', field: 'image' }), h(ct.paymentQr));
  router.delete('/settings/payment-qr', h(ct.removePaymentQr));
  router.post('/settings/intro-music', ...uploadAudio({ context: 'page', field: 'audio' }), h(ct.introMusic));
  router.delete('/settings/intro-music', h(ct.removeIntroMusic));
  router.get('/about/sections', h(ct.sections));
  router.post('/about/sections', validate({ body: V.sectionBody }), h(ct.createSection));
  router.put('/about/sections/:id', withBody(V.sectionBody), h(ct.updateSection));
  router.delete('/about/sections/:id', byId, h(ct.removeSection));
  router.post('/about/sections/:id/image', byId, ...uploadImages({ context: 'page', field: 'image' }), h(ct.sectionImage));
  router.get('/team', h(ct.team));
  router.post('/team', validate({ body: V.teamBody }), h(ct.createMember));
  router.put('/team/:id', withBody(V.teamBody), h(ct.updateMember));
  router.delete('/team/:id', byId, h(ct.removeMember));
  router.post('/team/:id/photo', byId, ...uploadImages({ context: 'team', field: 'image' }), h(ct.memberPhoto));

  // 9 รายงานและสถิติ (อ่านอย่างเดียว)
  // 9.1 sales · 9.2 products / orders / bookings / members — แต่ละรายงานมี JSON และ .csv
  const rp = createReportsController({ reports: createReportsService({ db, timezone }) });
  const reportQ = validate({ query: V.reportQuery });
  for (const name of REPORTS) {
    router.get(`/reports/${name}`, reportQ, h(rp[name]));
    router.get(`/reports/${name}.csv`, reportQ, h(rp[`${name}Csv`]));
  }

  // 11.4 ผู้ดูแลระบบ
  const ad = createAdminAdminsController({ admins: createAdminAdminsService({ db, audit, timezone }) });
  router.get('/admins', h(ad.list));
  router.post('/admins', validate({ body: V.adminGrantBody }), h(ad.grant));
  router.post('/admins/:id/revoke', withBody(V.adminRevokeBody), h(ad.revoke));

  return router;
}

function createDefaultAdminRouter() {
  const db = require('../../config/database');
  const config = require('../../config/env');
  const { requireAdmin } = require('../../middleware/auth');
  const { createSettings } = require('../../services/settings.service');
  const { createCartService } = require('../../services/cart.service');
  const { createCheckoutService } = require('../../services/checkout.service');
  const { createBookingService } = require('../../services/booking.service');
  const { createNotifier } = require('../../services/notifier');
  const { getDefaultMailer } = require('../../services/mailer');
  const timezone = config.db.timezone;
  const settings = createSettings(db);
  const cart = createCartService({ db, settings });
  return createAdminRouter({
    db,
    auth: requireAdmin,
    settings,
    notifier: createNotifier({ db, mailer: getDefaultMailer(), settings, appUrl: config.app.url, timezone }),
    checkout: createCheckoutService({ db, settings, cart, timezone }),
    bookings: createBookingService({ db, settings, timezone }),
    timezone,
  });
}

module.exports = { createAdminRouter, createDefaultAdminRouter };
