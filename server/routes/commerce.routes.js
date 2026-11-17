'use strict';

/**
 * server/routes/commerce.routes.js — ตะกร้า · รายการโปรด · สั่งซื้อ · ชำระเงิน · จอง · รางวัล (Phase 7)
 * ทุก route ต้องเข้าสู่ระบบ ยกเว้น GET /cart/count (ผู้เยี่ยมชมได้ 0)
 * งานยกเลิกคำสั่งซื้อ/การจองที่หมดเวลา: เรียกทุกครั้งที่อ่าน/สร้าง + ตั้งเวลาทุก 5 นาที (startCommerceJobs)
 */

const express = require('express');
const db = require('../config/database');
const config = require('../config/env');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { optionalAuth, requireAuth } = require('../middleware/auth');
const { uploadImages, removeStoredFile } = require('../middleware/upload');
const { createSettings } = require('../services/settings.service');
const { createCartService } = require('../services/cart.service');
const { createCheckoutService } = require('../services/checkout.service');
const { createBookingService } = require('../services/booking.service');
const { createRewardsService } = require('../services/rewards.service');
const { createPointsExpiryService } = require('../services/points-expiry.service');
const { createNotifier } = require('../services/notifier');
const { getDefaultMailer } = require('../services/mailer');
const { createCommerceController } = require('../controllers/commerce.controller');
const V = require('../validators/commerce');

const timezone = config.db.timezone;
const settings = createSettings(db);
const cart = createCartService({ db, settings });
const checkout = createCheckoutService({ db, settings, cart, timezone });
const bookings = createBookingService({ db, settings, timezone });
const rewards = createRewardsService({ db, timezone });
const pointsExpiry = createPointsExpiryService({ db, timezone });
const notifier = createNotifier({ db, mailer: getDefaultMailer(), settings, appUrl: config.app.url, timezone });
const c = createCommerceController({ cart, checkout, bookings, rewards, removeFile: removeStoredFile, notifier });

const router = express.Router();
const h = asyncHandler;
const auth = requireAuth;

router.get('/cart/count', optionalAuth, h(c.cartCount));
router.get('/cart', auth, h(c.getCart));
router.post('/cart/items', auth, validate({ body: V.cartAddBody }), h(c.addToCart));
router.patch('/cart/items/:id', auth, validate({ params: V.itemParams, body: V.cartQtyBody }), h(c.setCartQuantity));
router.delete('/cart/items/:id', auth, validate({ params: V.itemParams }), h(c.removeCartItem));

router.get('/account/wishlist', auth, h(c.wishlist));
router.post('/account/wishlist', auth, validate({ body: V.wishlistBody }), h(c.addWishlist));
router.delete('/account/wishlist/:productId', auth, validate({ params: V.productParams }), h(c.removeWishlist));

router.post('/checkout/quote', auth, validate({ body: V.quoteBody }), h(c.quote));
router.post('/checkout/orders', auth, validate({ body: V.placeOrderBody }), h(c.placeOrder));
router.get('/orders', auth, h(c.listOrders));
router.get('/orders/:orderNumber', auth, validate({ params: V.orderParams }), h(c.getOrder));
router.post('/orders/:orderNumber/cancel', auth, validate({ params: V.orderParams }), h(c.cancelOrder));
router.post('/orders/:orderNumber/pay-demo', auth, validate({ params: V.orderParams }), h(c.payDemo));
router.get('/orders/:orderNumber/promptpay-qr', auth, validate({ params: V.orderParams }), h(c.promptpayQr));
router.post('/orders/:orderNumber/slip', auth, validate({ params: V.orderParams }),
  ...uploadImages({ context: 'payment_slip', field: 'slip' }), h(c.submitSlip));

router.get('/bookings/slots', auth, h(c.bookingSlots));
router.get('/bookings', auth, h(c.listBookings));
router.post('/bookings', auth, validate({ body: V.bookingBody }), h(c.createBooking));
router.get('/bookings/:bookingNumber', auth, validate({ params: V.bookingParams }), h(c.getBooking));
router.post('/bookings/:bookingNumber/cancel', auth, validate({ params: V.bookingParams }), h(c.cancelBooking));

router.get('/rewards', auth, h(c.rewards));
router.post('/rewards/:id/redeem', auth, validate({ params: V.rewardParams }), h(c.redeem));
router.get('/account/coupons', auth, h(c.coupons));
router.get('/account/redemptions', auth, h(c.redemptions));
router.get('/account/birthday', auth, h(c.birthday));

/** ยกเลิกคำสั่งซื้อ/การจองที่หมดเวลา + ตัดคะแนนหมดอายุ (11.3) เป็นระยะ และครั้งแรกตอนเปิด server (ไม่กันไม่ให้ process ปิด) */
function startCommerceJobs({ intervalMs = 5 * 60 * 1000 } = {}) {
  const run = async () => {
    try {
      const orders = await checkout.expireOverdue();
      const booked = await bookings.expireOverdue();
      if (orders || booked) console.log(`[jobs] ยกเลิกคำสั่งซื้อหมดเวลา ${orders} · การจองหมดเวลา ${booked}`);
    } catch (error) {
      console.error('[jobs] expire failed:', error.message);
    }
    try {
      const { members, points } = await pointsExpiry.expireAll();
      if (members) console.log(`[jobs] คะแนนหมดอายุ ${points} คะแนน จากสมาชิก ${members} คน`);
    } catch (error) {
      console.error('[jobs] points expiry failed:', error.message);
    }
  };
  setTimeout(run, 5000).unref();
  const timer = setInterval(run, intervalMs);
  timer.unref();
  return timer;
}

module.exports = router;
module.exports.startCommerceJobs = startCommerceJobs;
