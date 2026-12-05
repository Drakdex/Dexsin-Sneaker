'use strict';

/**
 * server/routes/index.js
 * ---------------------------------------------------------------------------
 * รวม REST API ทั้งหมดภายใต้ /api/v1
 *
 * แผนการเพิ่ม route ในแต่ละ Phase (ดู docs/ARCHITECTURE.md หัวข้อ API Map):
 *   Phase 5 : /catalog/home, /catalog/filters, /products, /products/:slug, /brands, /categories,
 *             /settings/public  (แบนเนอร์และโปรโมชั่นหน้าแรกรวมอยู่ใน /catalog/home)
 *   ก่อน 8  : /pages/about (About Us), POST /contacts (Contact Us)
 *   Phase 6 : /auth/{register,login,logout,me,forgot-password,reset-password},
 *             /account, /account/{profile,password,addresses,loyalty}
 *   Phase 7 : /cart, /cart/items, /account/wishlist, /checkout/{quote,orders}, /orders/:no/{cancel,pay-demo,slip},
 *             /bookings, /bookings/slots, /rewards/:id/redeem, /account/{coupons,redemptions,birthday}
 *   Phase 8 : /admin/* (requireAdmin)
 *   Phase 9 : /admin/reports/*
 *   Phase 13: /chat/{status,conversation,conversations,messages,read}, /admin/chat/*
 */

const express = require('express');
const healthRoutes = require('./health.routes');
const catalogRoutes = require('./catalog.routes');
const authRoutes = require('./auth.routes');
const commerceRoutes = require('./commerce.routes');
const contentRoutes = require('./content.routes');
const { createChatRouter } = require('./chat.routes');
const { createDefaultAdminRouter } = require('./admin');

const router = express.Router();

router.use('/health', healthRoutes);
router.use(catalogRoutes);
router.use(authRoutes);
router.use(commerceRoutes);
router.use(contentRoutes);
router.use(createChatRouter()); // Phase 13 Live Chat
router.use('/admin', createDefaultAdminRouter()); // requireAdmin ทุก route
router.use(require('./cron.routes').createCronRouter()); // Vercel Cron — ต้องมี Bearer CRON_SECRET

module.exports = router;
