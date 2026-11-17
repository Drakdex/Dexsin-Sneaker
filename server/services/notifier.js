'use strict';

/**
 * server/services/notifier.js — แจ้งลูกค้าทางอีเมลหลังเหตุการณ์สำคัญ (Phase 11.1)
 * ---------------------------------------------------------------------------
 *   order(orderNumber, event, extra)      placed · paid · slip_rejected · shipped · cancelled · refunded
 *   booking(bookingNumber, event, extra)  booking_confirmed · booking_cancelled
 *   contactReply(contactId)               ส่งคำตอบของร้านถึงผู้ส่งข้อความ (ต้องมี admin_reply แล้ว)
 * กติกา: เรียก "หลัง commit" เท่านั้น · ไม่ throw (อีเมลล้มต้องไม่ทำให้งานหลักล้ม) — คืน { delivered, channel, error? }
 * ยังไม่ตั้งค่า SMTP → คืน { delivered: false, channel: 'none' } ทันที (ไม่อ่านฐานข้อมูล)
 */

const time = require('../utils/storeTime');
const { orderMail, bookingMail, contactReplyMail } = require('./mail-templates');
const { isConfigured } = require('./settings.service');

const TZ = 'Asia/Bangkok';
const dateTh = new Intl.DateTimeFormat('th-TH', { timeZone: TZ, dateStyle: 'long', timeStyle: 'short' });
const dayTh = new Intl.DateTimeFormat('th-TH', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function createNotifier({ db, mailer, settings, appUrl, timezone = '+07:00', warn = console.warn }) {
  const base = String(appUrl || '').replace(/\/$/, '');
  const thai = (dbValue) => (dbValue ? dateTh.format(new Date(time.iso(dbValue, timezone))) : '-');

  async function store() {
    const s = (settings && (await settings())) || {};
    // ค่าที่ยังเป็นข้อความตัวอย่าง "[ตั้งค่า...]" ไม่ใส่ในอีเมล (ห้ามส่งข้อมูลร้านปลอมถึงลูกค้า)
    const pick = (k) => (typeof s[k] === 'string' && isConfigured(s[k]) ? s[k].trim() : null);
    return {
      name: pick('store.name') || 'Dexsin Sneaker', phone: pick('store.phone'), email: pick('store.email'),
      lineId: pick('store.line_id'), address: pick('store.address'), demoMode: s['payment.demo_mode'] === true,
    };
  }

  /** ห่อทุกการแจ้งเตือน: ไม่ throw · log เมื่อพลาด */
  async function safely(label, fn) {
    if (!mailer || !mailer.configured) return { delivered: false, channel: 'none' };
    try {
      return await fn();
    } catch (error) {
      warn(`[notify] ${label}: ${error.message}`);
      return { delivered: false, channel: 'smtp', error: error.message };
    }
  }

  function order(orderNumber, event, extra = {}) {
    return safely(`order ${orderNumber} ${event}`, async () => {
      const o = await db.queryOne(
        `SELECT o.*, u.email, u.first_name FROM orders o JOIN users u ON u.id = o.user_id WHERE o.order_number = ?`, [orderNumber]);
      if (!o) return { delivered: false, channel: 'none', error: 'ORDER_NOT_FOUND' };
      const items = await db.query('SELECT product_name, color_name, size_label, quantity, line_total FROM order_items WHERE order_id = ? ORDER BY id', [o.id]);
      const pay = await db.queryOne('SELECT method FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1', [o.id]);
      const s = await store();
      const mail = orderMail(event, {
        store: s,
        name: o.first_name,
        orderNumber: o.order_number,
        url: `${base}/order?no=${encodeURIComponent(o.order_number)}`,
        items: items.map((i) => ({ name: i.product_name, color: i.color_name, size: i.size_label, quantity: Number(i.quantity), lineTotal: Number(i.line_total) })),
        totals: {
          subtotal: Number(o.subtotal), discount: Number(o.promotion_discount) + Number(o.birthday_discount),
          shipping: Number(o.shipping_fee), total: Number(o.total_amount),
        },
        method: pay && pay.method,
        paymentDue: thai(o.payment_due_at),
        demoMode: s.demoMode,
        points: Number(o.points_earned),
        reason: extra.reason || o.cancel_reason || '-',
        carrier: o.shipping_carrier,
        trackingNumber: o.tracking_number,
        pointsReversed: extra.pointsReversed || 0,
      });
      return mailer.send({ to: o.email, ...mail });
    });
  }

  function booking(bookingNumber, event, extra = {}) {
    return safely(`booking ${bookingNumber} ${event}`, async () => {
      const b = await db.queryOne(
        `SELECT bk.*, u.email, u.first_name, p.name AS product, pc.color_name, s.label AS size_label
           FROM bookings bk JOIN users u ON u.id = bk.user_id
           JOIN product_variants pv ON pv.id = bk.variant_id JOIN products p ON p.id = pv.product_id
           JOIN product_colors pc ON pc.id = pv.color_id JOIN sizes s ON s.id = pv.size_id
          WHERE bk.booking_number = ?`, [bookingNumber]);
      if (!b) return { delivered: false, channel: 'none', error: 'BOOKING_NOT_FOUND' };
      const day = time.fromDb(b.pickup_date, timezone).slice(0, 10);
      const mail = bookingMail(event, {
        store: await store(),
        name: b.first_name,
        bookingNumber: b.booking_number,
        url: `${base}/account#bookings`,
        product: b.product, color: b.color_name, size: b.size_label, quantity: Number(b.quantity),
        date: dayTh.format(new Date(`${day}T12:00:00+07:00`)),
        time: String(b.pickup_time).slice(0, 5),
        reason: extra.reason || b.cancel_reason || '-',
      });
      return mailer.send({ to: b.email, ...mail });
    });
  }

  function contactReply(contactId) {
    return safely(`contact ${contactId} reply`, async () => {
      const c = await db.queryOne('SELECT * FROM contacts WHERE id = ?', [contactId]);
      if (!c || !c.admin_reply) return { delivered: false, channel: 'none', error: 'NO_REPLY' };
      const mail = contactReplyMail({ store: await store(), name: c.name, ticket: c.ticket_number, subject: c.subject, message: c.message, reply: c.admin_reply });
      return mailer.send({ to: c.email, ...mail });
    });
  }

  return { order, booking, contactReply, get configured() { return Boolean(mailer && mailer.configured); } };
}

module.exports = { createNotifier };
