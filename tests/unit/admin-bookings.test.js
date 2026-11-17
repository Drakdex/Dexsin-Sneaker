'use strict';

/**
 * tests/unit/admin-bookings.test.js — ผู้ดูแลจัดการการจองลองที่ร้าน (Phase 8.3)
 * ฐานข้อมูลจริงของโปรเจกต์บน node:sqlite · ใช้ booking/checkout service จริง (create, close, markPaid)
 * นาฬิกา 2026-11-16 10:00 (+07:00) · สมาชิก id 2 จอง variant 2 (on_hand 7) นัด 17 พ.ย. 15:00
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createSqliteDb } = require('../helpers-sqlite');
const { createSettings } = require('../../server/services/settings.service');
const { createCartService } = require('../../server/services/cart.service');
const { createCheckoutService } = require('../../server/services/checkout.service');
const { createBookingService } = require('../../server/services/booking.service');
const { createAudit } = require('../../server/services/admin/audit');
const { createAdminBookingsService } = require('../../server/services/admin/bookings.service');
const { createAdminOrdersService } = require('../../server/services/admin/orders.service');

const ADMIN = { adminId: 1, ip: '127.0.0.1' };

function setup() {
  const clock = { now: new Date('2026-11-16T03:00:00Z') };
  const now = () => clock.now;
  const { engine, db } = createSqliteDb({ demo: false });
  const settings = createSettings(db);
  const cart = createCartService({ db, settings });
  const checkout = createCheckoutService({ db, settings, cart, now });
  const bookings = createBookingService({ db, settings, now });
  const audit = createAudit({ now });
  const admin = createAdminBookingsService({ db, bookings, checkout, audit, now });
  const orders = createAdminOrdersService({ db, checkout, audit, settings, now });
  const one = (sql, ...p) => ({ ...engine.one(sql, ...p) });
  const stock = (v) => one('SELECT quantity_on_hand AS onHand, quantity_reserved AS reserved FROM inventory WHERE variant_id = ?', v);
  const book = async (qty = 1, variantId = 2) => (await bookings.create(2, { variantId, quantity: qty, pickupDate: '2026-11-17', pickupTime: '15:00' })).bookingNumber;
  return { engine, clock, admin, orders, one, stock, book };
}
const rejects = (p, status, code) => assert.rejects(p, (e) => { assert.equal(e.statusCode, status, e.message); if (code) assert.equal(e.code, code); return true; });

describe('ขั้นตอนการจอง', () => {
  test('ยืนยัน → พร้อมให้ลอง → รับสินค้า: สร้างคำสั่งซื้อรับที่ร้าน (ราคา ณ วันจอง) · ขายสต็อกที่จองไว้ · คะแนน · ปิดการจอง', async () => {
    const { engine, admin, orders, one, stock, book } = setup();
    const no = await book(2);
    assert.deepEqual(stock(2), { onHand: 7, reserved: 2 });
    const price = one('SELECT unit_price AS p FROM bookings WHERE booking_number = ?', no).p;
    engine.db.exec('UPDATE products SET sale_price = NULL, base_price = base_price + 1000 WHERE id = (SELECT product_id FROM product_variants WHERE id = 2)'); // ราคาเปลี่ยนหลังจอง
    const sold = one('SELECT sold_count AS n FROM products WHERE id = (SELECT product_id FROM product_variants WHERE id = 2)').n;

    await rejects(admin.complete(no, ADMIN), 409, 'BOOKING_STATE'); // ต้อง ready ก่อน
    await rejects(admin.ready(no, ADMIN), 409, 'BOOKING_STATE');
    let b = await admin.confirm(no, ADMIN);
    assert.deepEqual([b.status, b.confirmedAt, b.allowed.ready, b.allowed.noShow], ['confirmed', '2026-11-16T10:00:00+07:00', true, false]);
    b = await admin.ready(no, ADMIN);
    assert.deepEqual([b.status, b.allowed.complete], ['ready', true]);

    const out = await admin.complete(no, ADMIN);
    assert.equal(out.booking.status, 'completed');
    assert.equal(out.booking.orderNumber, out.orderNumber);
    assert.deepEqual(stock(2), { onHand: 5, reserved: 0 });
    assert.equal(one('SELECT sold_count AS n FROM products WHERE id = (SELECT product_id FROM product_variants WHERE id = 2)').n, sold + 2);

    const o = await orders.detail(out.orderNumber);
    assert.deepEqual([o.channel, o.status, o.paymentStatus, o.bookingNumber], ['store_pickup', 'completed', 'paid', no]);
    assert.equal(o.totals.total, price * 2);
    assert.equal(o.items[0].unitPrice, price);
    assert.equal(o.totals.shippingFee, 0);
    assert.deepEqual([o.payments[0].method, o.payments[0].status, o.payments[0].isDemo], ['pay_at_store', 'approved', false]);
    assert.ok(o.totals.pointsEarned > 0);
    assert.deepEqual(o.timeline.map((t) => t.to), ['pending_payment', 'paid', 'completed']);
    assert.equal(one("SELECT COUNT(*) AS n FROM point_transactions WHERE user_id = 2 AND type = 'earn'").n, 1);
    await rejects(admin.complete(no, ADMIN), 409, 'BOOKING_STATE'); // กดซ้ำ
    const acts = engine.db.prepare('SELECT action FROM admin_activity_logs ORDER BY id').all().map((r) => r.action);
    assert.deepEqual(acts, ['booking.status', 'booking.status', 'booking.complete']);
  });

  test('ยกเลิก (เหตุผลบังคับ) คืนสต็อก · ไม่มารับ: ได้เฉพาะหลังเวลานัด', async () => {
    const { clock, admin, stock, book } = setup();
    const a = await book();
    await rejects(admin.cancel(a, {}, ADMIN), 422);
    const c = await admin.cancel(a, { reason: 'สินค้าชำรุด' }, ADMIN);
    assert.deepEqual([c.status, c.cancelReason], ['cancelled', 'ร้านยกเลิก: สินค้าชำรุด']);
    assert.deepEqual(stock(2), { onHand: 7, reserved: 0 });
    await rejects(admin.cancel(a, { reason: 'ซ้ำ' }, ADMIN), 409, 'BOOKING_STATE');

    const b = await book();
    await admin.confirm(b, ADMIN);
    await admin.ready(b, ADMIN);
    await rejects(admin.noShow(b, ADMIN), 409, 'BOOKING_STATE'); // ยังไม่ถึงเวลา
    clock.now = new Date('2026-11-17T08:30:00Z'); // 15:30 — เลยเวลานัด ยังไม่ถึง grace 2 ชม.
    const n = await admin.noShow(b, ADMIN);
    assert.equal(n.status, 'no_show');
    assert.deepEqual(stock(2), { onHand: 7, reserved: 0 });
  });

  test('รายการ: กรองวัน/สถานะ · ค้นหา · ยกเลิกรายการที่หมดเวลาก่อนแสดง', async () => {
    const { clock, admin, book } = setup();
    const a = await book();
    const b = await book(1, 4);
    await admin.confirm(b, ADMIN);
    assert.deepEqual((await admin.list({ status: 'pending' })).items.map((x) => x.bookingNumber), [a]);
    assert.equal((await admin.list({ date: '2026-11-17' })).meta.total, 2);
    assert.equal((await admin.list({ date: '2026-11-18' })).meta.total, 0);
    const r = await admin.list({ q: b.slice(-5).toLowerCase() });
    assert.deepEqual(r.items.map((x) => [x.bookingNumber, x.customer.email, x.pickupTime]), [[b, 'member@dexsin.local', '15:00']]);
    assert.equal((await admin.list({ q: 'member@' })).meta.total, 2);
    clock.now = new Date('2026-11-17T10:00:00Z'); // 17:00 = นัด + 2 ชม.
    assert.deepEqual((await admin.list({})).items.map((x) => x.status).sort(), ['expired', 'expired']);
  });
});
