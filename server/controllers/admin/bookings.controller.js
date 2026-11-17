'use strict';

/**
 * server/controllers/admin/bookings.controller.js — การจองลองที่ร้าน (Phase 8.3)
 *   GET  /admin/bookings?status=&date=&q=&page=      รายการ + allowed ต่อแถว
 *   POST /admin/bookings/:bookingNumber/confirm      pending → confirmed (+ อีเมลยืนยัน 11.1)
 *   POST /admin/bookings/:bookingNumber/ready        confirmed → ready
 *   POST /admin/bookings/:bookingNumber/complete     ready → completed (+ คำสั่งซื้อรับที่ร้าน) → { booking, orderNumber }
 *   POST /admin/bookings/:bookingNumber/cancel       { reason } → cancelled (คืนสต็อก + อีเมลแจ้ง 11.1)
 *   POST /admin/bookings/:bookingNumber/no-show      เลยเวลานัด → no_show (คืนสต็อก)
 */

const { ok, paginationMeta } = require('../../utils/response');
const { actor } = require('../../services/admin/audit');

function createAdminBookingsController({ bookings, notifier = null }) {
  const no = (req) => req.valid.params.bookingNumber;
  const notify = (bookingNumber, event, extra) => { if (notifier) notifier.booking(bookingNumber, event, extra).catch(() => {}); };
  return {
    async list(req, res) {
      const { items, meta } = await bookings.list(req.valid.query);
      return ok(res, items, paginationMeta(meta));
    },
    async confirm(req, res) {
      const booking = await bookings.confirm(no(req), actor(req));
      notify(no(req), 'booking_confirmed');
      return ok(res, { booking });
    },
    async ready(req, res) { return ok(res, { booking: await bookings.ready(no(req), actor(req)) }); },
    async complete(req, res) { return ok(res, await bookings.complete(no(req), actor(req))); },
    async cancel(req, res) {
      const booking = await bookings.cancel(no(req), req.valid.body, actor(req));
      notify(no(req), 'booking_cancelled', { reason: req.valid.body.reason });
      return ok(res, { booking });
    },
    async noShow(req, res) { return ok(res, { booking: await bookings.noShow(no(req), actor(req)) }); },
  };
}

module.exports = { createAdminBookingsController };
