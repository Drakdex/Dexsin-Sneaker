'use strict';

/**
 * tests/unit/admin-reports-detail.test.js — รายงาน Phase 9.2: สินค้าขายดี / คำสั่งซื้อ / การจอง / สมาชิก
 * ข้อมูลสร้างผ่าน service จริงทั้งหมด (สั่งซื้อ → แนบสลิป → อนุมัติ, ยกเลิก, ค้างชำระ, จอง → รับสินค้า / ไม่มารับ / ยกเลิก)
 * ตัวเลขคาดหวังคำนวณตรงจากตารางด้วย SQL แยก (ไม่ใช้โค้ดรายงานเอง) · นาฬิกาเวลาร้าน (+07:00) เลื่อนได้
 */

require('../helpers');
const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const { createSqliteDb } = require('../helpers-sqlite');
const { createSettings } = require('../../server/services/settings.service');
const { createCartService } = require('../../server/services/cart.service');
const { createCheckoutService } = require('../../server/services/checkout.service');
const { createBookingService } = require('../../server/services/booking.service');
const { createAudit } = require('../../server/services/admin/audit');
const { createAdminOrdersService } = require('../../server/services/admin/orders.service');
const { createAdminBookingsService } = require('../../server/services/admin/bookings.service');
const { createReportsService } = require('../../server/services/admin/reports.service');

const hasModule = (n) => { try { require.resolve(n); return true; } catch { return false; } };
const skipExpress = hasModule('express') && hasModule('jsonwebtoken') && hasModule('mysql2') ? false : 'ต้องรัน npm install ก่อน';
const ADMIN = { adminId: 1, ip: '127.0.0.1' };
const SLIP = { filePath: 'payment_slip/2026/11/d.png', originalName: 'slip.png', mimeType: 'image/png', sizeBytes: 1200, checksum: 'x' };
const at = (local) => new Date(`${local}+07:00`);
const RANGE = { from: '2026-11-01', to: '2026-11-17' };
const BOUNDS = ['2026-11-01 00:00:00', '2026-11-18 00:00:00'];

let ctx;

/**
 * สมาชิก 2: ชำระแล้ว 3 รายการ (สินค้า A ×2, B ×1, A ×1) · ยกเลิก 1 · ค้างชำระ 1
 * สมาชิกใหม่ 2 คน (สมัครในช่วง) — คนหนึ่งซื้อครั้งแรก 1 รายการ
 * การจองนัด 17 พ.ย. 15:00: รับสินค้า 1 (สร้างคำสั่งซื้อรับที่ร้าน) · ไม่มารับ 1 · ยกเลิก 1 · รอยืนยัน 1
 */
async function seed() {
  const clock = { now: at('2026-11-10T10:00:00') };
  const now = () => clock.now;
  const { engine, db } = createSqliteDb({ demo: false });
  const settings = createSettings(db);
  const cart = createCartService({ db, settings });
  const checkout = createCheckoutService({ db, settings, cart, now });
  const audit = createAudit({ now });
  const orders = createAdminOrdersService({ db, checkout, audit, settings, now });
  const booking = createBookingService({ db, settings, now });
  const adminBookings = createAdminBookingsService({ db, bookings: booking, checkout, audit, now });
  const all = (sql, ...p) => engine.db.prepare(sql).all(...p).map((r) => ({ ...r }));
  const one = (sql, ...p) => ({ ...engine.db.prepare(sql).get(...p) });

  // สินค้า 2 รุ่นที่สต็อกมากที่สุด (คนละสินค้า)
  const stock = all(`SELECT vs.variant_id AS id, vs.product_id AS pid FROM v_variant_stock vs JOIN products p ON p.id = vs.product_id
                      WHERE p.status = 'active' AND vs.is_active = 1 ORDER BY vs.quantity_available DESC, vs.variant_id`);
  const A = stock[0];
  const B = stock.find((x) => x.pid !== A.pid);

  // สมาชิกใหม่ 2 คนในช่วง
  const newUser = (email, created) => Number(engine.db.prepare(
    `INSERT INTO users (role, first_name, last_name, email, password_hash, status, token_version, created_at)
     VALUES ('member', 'ใหม่', ?, ?, 'scrypt$x', 'active', 0, ?)`,
  ).run(email.split('@')[0], email, created).lastInsertRowid);
  const u5 = newUser('new1@dexsin.local', '2026-11-05 09:00:00');
  newUser('new2@dexsin.local', '2026-11-11 23:30:00');

  const address = (uid) => Number(engine.db.prepare(
    `INSERT INTO addresses (user_id, recipient_name, phone, address_line1, subdistrict, district, province, postal_code, is_default)
     VALUES (?, 'ผู้รับ', '0812345678', '1 ถนนทดสอบ', 'ลุมพินี', 'ปทุมวัน', 'กรุงเทพมหานคร', '10330', 1)`,
  ).run(uid).lastInsertRowid);
  const addr = { 2: address(2), [u5]: address(u5) };
  let seq = 0;
  async function place(uid, when, variant, qty = 1) {
    clock.now = at(when);
    await cart.add(uid, { variantId: variant.id, quantity: qty });
    return (await checkout.placeOrder(uid, { addressId: addr[uid], paymentMethod: 'bank_transfer' })).orderNumber;
  }
  async function paid(uid, when, variant, qty) {
    const no = await place(uid, when, variant, qty);
    seq += 1;
    await checkout.submitSlip(uid, no, { file: { ...SLIP, filePath: `payment_slip/2026/11/d-${seq}.png` }, transferredAt: when.replace('T', ' ') });
    await orders.approve(no, ADMIN);
    return no;
  }
  await paid(2, '2026-10-25T10:00:00', A, 1);   // ก่อนช่วง — ทำให้สมาชิก 2 เป็น "ลูกค้าเดิม"
  await paid(2, '2026-11-10T10:00:00', A, 2);
  await paid(2, '2026-11-12T23:30:00', B, 1);   // 23:30 น. ต้องเป็นวันที่ 12 ตามเวลาร้าน
  await paid(2, '2026-11-13T10:00:00', A, 1);
  await paid(u5, '2026-11-14T11:00:00', B, 1);  // สมาชิกใหม่ ซื้อครั้งแรก
  const cancelled = await place(2, '2026-11-14T12:00:00', B, 1);
  await checkout.cancel(2, cancelled);
  await place(2, '2026-11-15T10:00:00', A, 1);  // ค้างชำระ

  // การจอง (สมาชิก 2 จองได้ครั้งละไม่เกิน 3 รายการที่เปิดอยู่ → ใช้สมาชิกใหม่ร่วมด้วย)
  clock.now = at('2026-11-16T10:00:00');
  const book = async (uid, variant) => (await booking.create(uid, { variantId: variant.id, quantity: 1, pickupDate: '2026-11-17', pickupTime: '15:00' })).bookingNumber;
  const done = await book(2, A);
  const noShow = await book(2, B);
  const cancel = await book(u5, A);
  await book(u5, B); // ค้างสถานะรอยืนยัน
  for (const b of [done, noShow]) { await adminBookings.confirm(b, ADMIN); await adminBookings.ready(b, ADMIN); }
  await adminBookings.complete(done, ADMIN);
  await adminBookings.cancel(cancel, { reason: 'ลูกค้าแจ้งยกเลิก' }, ADMIN);
  clock.now = at('2026-11-17T15:30:00');
  await adminBookings.noShow(noShow, ADMIN);

  const reports = createReportsService({ db, now });
  return { reports, all, one, A, B, u5 };
}

before(async () => { ctx = await seed(); });

describe('สินค้าขายดี', () => {
  test('จำนวน/ยอดตรงกับ order_items ของคำสั่งซื้อที่ชำระแล้ว · ไม่นับยกเลิก/ค้างชำระ · ผลรวมทุกมุมมองเท่ากัน', async () => {
    const { reports, all, one, A } = ctx;
    const d = await reports.products(RANGE);
    const paid = "o.payment_status = 'paid' AND o.paid_at >= ? AND o.paid_at < ?";
    const total = one(`SELECT SUM(oi.quantity) AS q, SUM(oi.line_total) AS r, COUNT(DISTINCT oi.product_id) AS p
                         FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE ${paid}`, ...BOUNDS);
    assert.deepEqual([d.summary.items, d.summary.revenue, d.summary.products], [total.q, total.r, total.p]);
    // สินค้า A: 2 + 1 (ออนไลน์) + 1 (รับที่ร้านจากการจอง) = 4 คู่ อันดับ 1
    assert.equal(d.top[0].productId, A.pid);
    assert.equal(d.top[0].qty, 4);
    assert.equal(d.top[0].rank, 1);
    const expected = all(`SELECT oi.product_id AS id, SUM(oi.quantity) AS q FROM order_items oi JOIN orders o ON o.id = oi.order_id
                           WHERE ${paid} GROUP BY oi.product_id`, ...BOUNDS);
    assert.deepEqual(Object.fromEntries(d.top.map((x) => [x.productId, x.qty])), Object.fromEntries(expected.map((x) => [x.id, x.q])));
    const sum = (arr, k) => arr.reduce((s, x) => s + x[k], 0);
    assert.equal(sum(d.byBrand, 'qty'), d.summary.items);
    assert.equal(sum(d.byCategory, 'qty'), d.summary.items);
    assert.equal(sum(d.bySize, 'qty'), d.summary.items);
    assert.equal(sum(d.byBrand, 'revenue').toFixed(2), d.summary.revenue.toFixed(2));
    assert.ok(d.topVariants.every((v) => v.sku && v.color && v.size));
  });

  test('ช่วงที่ไม่มีการขาย → ศูนย์และรายการว่าง (ไม่ error)', async () => {
    const d = await ctx.reports.products({ from: '2026-01-01', to: '2026-01-31' });
    assert.deepEqual([d.summary.items, d.summary.revenue, d.top.length, d.byBrand.length], [0, 0, 0, 0]);
  });
});

describe('คำสั่งซื้อ', () => {
  test('นับทุกคำสั่งซื้อที่สร้างในช่วงตามสถานะปัจจุบัน · อัตรายกเลิก/ชำระ · เหตุผลยกเลิก · series รวมเท่าสรุป', async () => {
    const { reports, all, one } = ctx;
    const d = await reports.orders(RANGE);
    const e = one(`SELECT COUNT(*) AS n, SUM(CASE WHEN payment_status = 'paid' THEN 1 ELSE 0 END) AS paid,
                          SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled,
                          SUM(CASE WHEN status = 'pending_payment' THEN 1 ELSE 0 END) AS waiting,
                          SUM(CASE WHEN channel = 'store_pickup' THEN 1 ELSE 0 END) AS pickup, SUM(total_amount) AS amount
                     FROM orders WHERE placed_at >= ? AND placed_at < ?`, ...BOUNDS);
    // ในช่วง: ชำระ 4 (3 ของสมาชิก 2 + 1 ของสมาชิกใหม่) + รับที่ร้าน 1 · ยกเลิก 1 · ค้าง 1 = 7
    assert.deepEqual([d.summary.placed, d.summary.paid, d.summary.cancelled, d.summary.awaitingPayment, d.summary.storePickup], [7, 5, 1, 1, 1]);
    assert.deepEqual([d.summary.placed, d.summary.paid, d.summary.cancelled, d.summary.awaitingPayment, d.summary.storePickup],
      [e.n, e.paid, e.cancelled, e.waiting, e.pickup]);
    assert.equal(d.summary.placedAmount.toFixed(2), e.amount.toFixed(2));
    assert.equal(d.summary.cancelRate, Math.round((1 / 7) * 1000) / 10);
    assert.equal(d.summary.paidRate, Math.round((5 / 7) * 1000) / 10);
    assert.equal(d.byStatus.reduce((s, x) => s + x.orders, 0), 7);
    assert.equal(d.cancelReasons.reduce((s, x) => s + x.orders, 0), 1);
    assert.equal(d.series.length, 17);
    assert.equal(d.series.reduce((s, b) => s + b.placed, 0), 7);
    const byDay = Object.fromEntries(all("SELECT substr(placed_at, 1, 10) AS d, COUNT(*) AS n FROM orders WHERE placed_at >= ? AND placed_at < ? GROUP BY substr(placed_at, 1, 10)", ...BOUNDS).map((x) => [x.d, x.n]));
    assert.deepEqual(Object.fromEntries(d.series.filter((b) => b.placed).map((b) => [b.key, b.placed])), byDay);
    assert.equal(d.series.find((b) => b.key === '2026-11-12').placed, 1, '23:30 น. นับเป็นวันที่ 12 ตามเวลาร้าน');
  });
});

describe('การจอง', () => {
  test('นับตามวันนัดรับ · อัตรามารับ = รับแล้ว ÷ (รับแล้ว + ไม่มารับ + เลยเวลา) · ช่วงเวลา/วันในสัปดาห์/สินค้า', async () => {
    const d = await ctx.reports.bookings(RANGE);
    const st = Object.fromEntries(d.byStatus.map((x) => [x.status, x.bookings]));
    assert.deepEqual([st.completed, st.no_show, st.cancelled, st.pending], [1, 1, 1, 1]);
    assert.deepEqual([d.summary.total, d.summary.completed, d.summary.noShow, d.summary.cancelled, d.summary.open], [4, 1, 1, 1, 1]);
    assert.equal(d.summary.showRate, 50);
    assert.ok(d.summary.completedValue > 0);
    assert.deepEqual(d.byTime, [{ time: '15:00', bookings: 4 }]);
    // 17 พ.ย. 2026 เป็นวันอังคาร (0 = จันทร์)
    assert.deepEqual(d.byWeekday.map((x) => x.bookings), [0, 4, 0, 0, 0, 0, 0]);
    assert.equal(d.topProducts.reduce((s, x) => s + x.bookings, 0), 4);
    assert.equal(d.topProducts.reduce((s, x) => s + x.completed, 0), 1);
    assert.equal(d.series.find((b) => b.key === '2026-11-17').total, 4);
  });

  test('ช่วงที่ยังไม่มีการจองที่ปิดแล้ว → อัตรามารับเป็น null (ไม่หารด้วยศูนย์)', async () => {
    const d = await ctx.reports.bookings({ from: '2026-11-01', to: '2026-11-16' });
    assert.deepEqual([d.summary.total, d.summary.showRate], [0, null]);
  });
});

describe('สมาชิก', () => {
  test('สมัครใหม่ · ผู้ซื้อ (ครั้งแรก/เดิม/ซื้อซ้ำ) · คะแนนตามประเภท · ลูกค้ายอดซื้อสูงสุด', async () => {
    const { reports, one, u5 } = ctx;
    const d = await reports.members(RANGE);
    const signups = one("SELECT COUNT(*) AS n FROM users WHERE role = 'member' AND created_at >= ? AND created_at < ?", ...BOUNDS).n;
    assert.equal(d.summary.newMembers, signups);
    assert.ok(d.summary.newMembers >= 2);
    // ผู้ซื้อในช่วง: สมาชิก 2 (3 ออนไลน์ + 1 รับที่ร้าน = ซื้อซ้ำ, เคยซื้อก่อนช่วง) และสมาชิกใหม่ (ครั้งแรก)
    assert.deepEqual([d.summary.buyers, d.summary.firstTimeBuyers, d.summary.returningBuyers, d.summary.repeatBuyers], [2, 1, 1, 1]);
    assert.equal(d.summary.repeatRate, 50);
    const earn = one("SELECT SUM(points) AS p FROM point_transactions WHERE type IN ('earn','birthday_bonus') AND points > 0 AND created_at >= ? AND created_at < ?", ...BOUNDS).p;
    assert.equal(d.summary.pointsIssued, earn);
    assert.equal(d.points.find((x) => x.type === 'earn').transactions, 5);
    assert.deepEqual(d.topCustomers.map((x) => x.userId), [2, u5]);
    assert.deepEqual([d.topCustomers[0].firstTime, d.topCustomers[1].firstTime], [false, true]);
    assert.equal(d.topCustomers[0].email, 'member@dexsin.local');
    const rev = one("SELECT SUM(total_amount) AS r FROM orders WHERE user_id = 2 AND payment_status = 'paid' AND paid_at >= ? AND paid_at < ?", ...BOUNDS).r;
    assert.equal(d.topCustomers[0].revenue.toFixed(2), rev.toFixed(2));
    assert.equal(d.series.reduce((s, b) => s + b.newMembers, 0), d.summary.newMembers);
  });
});

describe('Export CSV ของรายงาน 9.2', () => {
  test('ชื่อไฟล์ตามช่วง · หัวตารางภาษาไทย · แถวรวม', async () => {
    const { reports } = ctx;
    const p = await reports.productsCsv(RANGE);
    assert.equal(p.filename, 'dexsin-products_2026-11-01_2026-11-17.csv');
    assert.deepEqual(p.rows[0], ['อันดับ', 'สินค้า', 'แบรนด์', 'จำนวนคู่', 'คำสั่งซื้อ', 'ยอดขายสินค้า (บาท)']);
    assert.equal(p.rows.at(-1)[0], 'รวม');
    const o = await reports.ordersCsv(RANGE);
    assert.equal(o.rows.length, 1 + 17 + 1);
    assert.deepEqual(o.rows.at(-1).slice(0, 6), ['รวม', '2026-11-01', '2026-11-17', 7, 5, 1]);
    const b = await reports.bookingsCsv(RANGE);
    assert.equal(b.rows[0][0], 'วัน (วันนัดรับ)');
    assert.equal(b.rows.at(-1)[3], 4);
    const m = await reports.membersCsv(RANGE);
    assert.equal(m.filename, 'dexsin-customers_2026-11-01_2026-11-17.csv');
    assert.equal(m.rows.length, 1 + 2);
  });
});

test('HTTP: รายงาน 9.2 ทุกตัว (JSON + CSV) ผ่าน router จริง · query ผิด → 422', { skip: skipExpress }, async () => {
  const express = require('express');
  const { requireRole } = require('../../server/middleware/auth');
  const { errorHandler } = require('../../server/middleware/errorHandler');
  const { createAdminRouter } = require('../../server/routes/admin');
  const { db } = createSqliteDb({ demo: false });
  const identify = (req, res, next) => { req.user = { id: 1, role: 'admin' }; next(); };
  const app = express();
  app.use('/api/v1/admin', createAdminRouter({ db, auth: [identify, requireRole('admin')] }));
  app.use(errorHandler);
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}/api/v1/admin/reports`;
    for (const name of ['products', 'orders', 'bookings', 'members']) {
      const j = await fetch(`${base}/${name}?preset=30d`);
      assert.equal(j.status, 200, name);
      const body = await j.json();
      assert.equal(body.data.range.days, 30, name);
      assert.ok(body.data.summary, name);
      const c = await fetch(`${base}/${name}.csv?from=2026-11-01&to=2026-11-03`);
      assert.equal(c.status, 200, `${name}.csv`);
      assert.match(c.headers.get('content-type'), /^text\/csv; charset=utf-8/);
      assert.match(c.headers.get('content-disposition'), /attachment; filename="dexsin-[a-z]+_2026-11-01_2026-11-03\.csv"/);
      assert.equal((await fetch(`${base}/${name}?from=2026-11-05&to=2026-11-01`)).status, 422, `${name} 422`);
    }
  } finally { server.close(); }
});
