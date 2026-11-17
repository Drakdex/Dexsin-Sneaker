'use strict';

/**
 * server/controllers/commerce.controller.js — ฝั่งสมาชิก (Phase 7)
 *   ตะกร้า      GET /cart · GET /cart/count · POST /cart/items · PATCH/DELETE /cart/items/:id
 *   รายการโปรด  GET/POST /account/wishlist · DELETE /account/wishlist/:productId
 *   สั่งซื้อ     POST /checkout/quote · POST /checkout/orders
 *               GET /orders · GET /orders/:orderNumber · POST /orders/:orderNumber/{cancel,pay-demo,slip}
 *   จองสินค้า   GET /bookings/slots · GET/POST /bookings · GET /bookings/:no · POST /bookings/:no/cancel
 *   รางวัล      GET /rewards · POST /rewards/:id/redeem · GET /account/{coupons,redemptions,birthday}
 */

const { ok, created } = require('../utils/response');
const { validateObject } = require('../utils/validator');
const AppError = require('../utils/AppError');
const V = require('../validators/commerce');
const promptpay = require('../utils/promptpay');

/** ส่งรูป QR: no-store · nosniff · CSP ปิดทุกอย่าง (SVG ที่สร้างเองไม่มี script แต่กันไว้เผื่อเปิดตรง) */
function sendQrSvg(res, svg) {
  res.set({
    'Content-Type': 'image/svg+xml; charset=utf-8',
    'Cache-Control': 'no-store, private',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
  });
  res.send(svg);
}
function sendQrPng(res, png, filename) {
  res.set({
    'Content-Type': 'image/png',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store, private',
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(png);
}

function createCommerceController({ cart, checkout, bookings, rewards, removeFile = async () => {}, notifier = null }) {
  const notify = (orderNumber, event) => { if (notifier && orderNumber) notifier.order(orderNumber, event).catch(() => {}); };
  const uid = (req) => req.user.id;
  const body = (req) => req.valid.body;
  const params = (req) => req.valid.params;

  return {
    // ---------------------------------------------------------------- ตะกร้า
    async getCart(req, res) { return ok(res, await cart.summary(uid(req))); },
    async cartCount(req, res) { return ok(res, { count: req.user ? await cart.count(uid(req)) : 0 }); },
    async addToCart(req, res) {
      await cart.add(uid(req), body(req));
      return created(res, await cart.summary(uid(req)));
    },
    async setCartQuantity(req, res) {
      await cart.setQuantity(uid(req), params(req).id, body(req).quantity);
      return ok(res, await cart.summary(uid(req)));
    },
    async removeCartItem(req, res) {
      await cart.remove(uid(req), params(req).id);
      return ok(res, await cart.summary(uid(req)));
    },

    // ---------------------------------------------------------------- รายการโปรด
    async wishlist(req, res) { return ok(res, { items: await cart.wishlist(uid(req)) }); },
    async addWishlist(req, res) {
      await cart.addWishlist(uid(req), body(req).productId);
      return created(res, { items: await cart.wishlist(uid(req)) });
    },
    async removeWishlist(req, res) {
      await cart.removeWishlist(uid(req), params(req).productId);
      return ok(res, { items: await cart.wishlist(uid(req)) });
    },

    // ---------------------------------------------------------------- สั่งซื้อ
    async quote(req, res) { return ok(res, await checkout.quote(uid(req), body(req))); },
    async placeOrder(req, res) {
      const order = await checkout.placeOrder(uid(req), body(req));
      notify(order.orderNumber, order.paymentStatus === 'paid' ? 'paid' : 'placed'); // 11.1 อีเมลยืนยันคำสั่งซื้อ
      return created(res, { order });
    },
    async listOrders(req, res) { return ok(res, { orders: await checkout.listOrders(uid(req)) }); },
    async getOrder(req, res) { return ok(res, { order: await checkout.getOrder(uid(req), params(req).orderNumber) }); },
    async cancelOrder(req, res) { return ok(res, { order: await checkout.cancel(uid(req), params(req).orderNumber) }); },
    async payDemo(req, res) { return ok(res, { order: await checkout.payDemo(uid(req), params(req).orderNumber) }); },

    /** QR พร้อมเพย์ของคำสั่งซื้อ — SVG (แสดงบนหน้า) หรือ ?format=png (ดาวน์โหลด) · เจ้าของคำสั่งซื้อเท่านั้น · ห้าม cache */
    async promptpayQr(req, res) {
      const no = params(req).orderNumber;
      const { payload } = await checkout.promptpayQr(uid(req), no);
      if (req.query.format === 'png') return sendQrPng(res, await promptpay.qrPng(payload), `promptpay-${no}.png`);
      return sendQrSvg(res, await promptpay.qrSvg(payload));
    },

    /** multipart/form-data: slip (ไฟล์รูป) + transferReference + transferredAt — ไฟล์ถูกเก็บแบบ private แล้ว ลบทิ้งถ้าไม่สำเร็จ */
    async submitSlip(req, res) {
      const [file] = req.uploadedFiles || [];
      try {
        const { value, errors } = validateObject(V.slipBody, req.body);
        if (errors) throw AppError.validation(errors);
        const order = await checkout.submitSlip(uid(req), params(req).orderNumber, { file, ...value });
        return ok(res, { order });
      } catch (error) {
        if (file) await removeFile(file.filePath, 'private').catch(() => {});
        throw error;
      }
    },

    // ---------------------------------------------------------------- จองสินค้า
    async bookingSlots(req, res) { return ok(res, await bookings.slots()); },
    async createBooking(req, res) { return created(res, { booking: await bookings.create(uid(req), body(req)) }); },
    async listBookings(req, res) { return ok(res, { bookings: await bookings.list(uid(req)) }); },
    async getBooking(req, res) { return ok(res, { booking: await bookings.get(uid(req), params(req).bookingNumber) }); },
    async cancelBooking(req, res) { return ok(res, { booking: await bookings.cancel(uid(req), params(req).bookingNumber) }); },

    // ---------------------------------------------------------------- รางวัล
    async rewards(req, res) { return ok(res, await rewards.catalog(uid(req))); },
    async redeem(req, res) { return created(res, await rewards.redeem(uid(req), params(req).id)); },
    async coupons(req, res) { return ok(res, { coupons: await rewards.coupons(uid(req)) }); },
    async redemptions(req, res) { return ok(res, { redemptions: await rewards.redemptions(uid(req)) }); },
    async birthday(req, res) { return ok(res, await rewards.birthday(uid(req))); },
  };
}

module.exports = { createCommerceController, sendQrSvg };
