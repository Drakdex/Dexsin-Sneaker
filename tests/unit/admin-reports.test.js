'use strict';

/**
 * tests/unit/admin-reports.test.js — รายงานยอดขาย (Phase 9.1)
 * คำสั่งซื้อสร้าง/ชำระผ่าน checkout service จริง (placeOrder → submitSlip → admin approve / payDemo)
 * นาฬิกาเลื่อนได้ · สมาชิก id 2 · ผู้ดูแล id 1 · ตัวเลขคาดหวังคำนวณตรงจากตาราง orders
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createSqliteDb } = require('../helpers-sqlite');
const { createSettings } = require('../../server/services/settings.service');
const { createCartService } = require('../../server/services/cart.service');
const { createCheckoutService } = require('../../server/services/checkout.service');
const { createAudit } = require('../../server/services/admin/audit');
const { createAdminOrdersService } = require('../../server/services/admin/orders.service');
const { createReportsService } = require('../../server/services/admin/reports.service');
const { toCsv, cell } = require('../../server/utils/csv');

const hasModule = (n) => { try { require.resolve(n); return true; } catch { return false; } };
const skipExpress = hasModule('express') && hasModule('jsonwebtoken') && hasModule('mysql2') ? false : 'ต้องรัน npm install ก่อน';
const ADMIN = { adminId: 1, ip: '127.0.0.1' };
const SLIP = { filePath: 'payment_slip/2026/11/r.png', originalName: 'slip.png', mimeType: 'image/png', sizeBytes: 1200, checksum: 'x' };
const at = (local) => new Date(`${local}+07:00`);

/** สร้างข้อมูล: ชำระแล้ว 3 รายการในช่วง 1–16 พ.ย. (1 รายการบัตรจำลอง, 1 รายการ 23:30 น.) · 1 รายการช่วงก่อนหน้า · ยกเลิก 1 · ค้างชำระ 1 */
async function seed() {
  const clock = { now: at('2026-10-20T10:00:00') };
  const now = () => clock.now;
  const { engine, db } = createSqliteDb({ demo: false });
  const settings = createSettings(db);
  const cart = createCartService({ db, settings });
  const checkout = createCheckoutService({ db, settings, cart, now });
  const admin = createAdminOrdersService({ db, checkout, audit: createAudit({ now }), settings, now });
  const addressId = Number(engine.db.prepare(
    `INSERT INTO addresses (user_id, recipient_name, phone, address_line1, subdistrict, district, province, postal_code, is_default)
     VALUES (2, 'ผู้รับ ทดสอบ', '0812345678', '99/1 ถนนทดสอบ', 'ลุมพินี', 'ปทุมวัน', 'กรุงเทพมหานคร', '10330', 1)`,
  ).run().lastInsertRowid);
  // SKU ที่มีสต็อกมากที่สุด (ใช้ 6 คู่)
  const variantId = Number(engine.db.prepare(
    `SELECT vs.variant_id AS id FROM v_variant_stock vs JOIN products p ON p.id = vs.product_id
      WHERE p.status = 'active' AND vs.is_active = 1 ORDER BY vs.quantity_available DESC, vs.variant_id LIMIT 1`,
  ).get().id);
  let seq = 0;
  async function place(when, { method = 'bank_transfer', qty = 1 } = {}) {
    clock.now = at(when);
    await cart.add(2, { variantId, quantity: qty });
    return (await checkout.placeOrder(2, { addressId, paymentMethod: method })).orderNumber;
  }
  async function paidByTransfer(when, opts) {
    const no = await place(when, opts);
    seq += 1;
    await checkout.submitSlip(2, no, { file: { ...SLIP, filePath: `payment_slip/2026/11/r-${seq}.png` }, transferredAt: when.replace('T', ' ') });
    await admin.approve(no, ADMIN);
    return no;
  }
  await paidByTransfer('2026-10-20T10:00:00');                 // ช่วงก่อนหน้า
  await paidByTransfer('2026-11-10T10:00:00', { qty: 2 });
  const demo = await place('2026-11-12T09:00:00', { method: 'card_demo' });
  await checkout.payDemo(2, demo);
  await paidByTransfer('2026-11-12T23:30:00');                 // 16:30Z — ต้องนับเป็นวันที่ 12 ตามเวลาร้าน
  const cancelled = await place('2026-11-13T10:00:00');
  await checkout.cancel(2, cancelled);
  await place('2026-11-14T10:00:00');                          // ค้างชำระ — ไม่นับ
  clock.now = at('2026-11-16T10:00:00');
  const reports = createReportsService({ db, now });
  const expected = (from, to) => engine.db.prepare(
    "SELECT COUNT(*) AS n, SUM(total_amount) AS revenue FROM orders WHERE payment_status = 'paid' AND paid_at >= ? AND paid_at < ?",
  ).get(`${from} 00:00:00`, `${to} 00:00:00`);
  const totalOf = (no) => engine.db.prepare('SELECT total_amount AS t FROM orders WHERE order_number = ?').get(no).t;
  return { engine, db, reports, clock, expected, demoTotal: totalOf(demo) };
}

const rejects422 = (p, field) => assert.rejects(p, (e) => {
  assert.equal(e.statusCode, 422, e.message);
  assert.ok((e.details || []).some((d) => d.field === field), JSON.stringify(e.details));
  return true;
});

describe('ช่วงวันที่', () => {
  test('preset ตามเวลาร้าน · ค่าเริ่มต้น 30 วัน · ช่วงก่อนหน้ายาวเท่ากัน · เลือกการจัดกลุ่มอัตโนมัติ', () => {
    const { db } = createSqliteDb({ demo: false });
    const r = createReportsService({ db, now: () => new Date('2026-11-15T18:00:00Z') }); // 16 พ.ย. 01:00 เวลาร้าน
    const pick = (q) => { const x = r.range(q); return [x.from, x.to, x.days, x.group]; };
    assert.deepEqual(pick({}), ['2026-10-18', '2026-11-16', 30, 'day']);
    assert.deepEqual(pick({ preset: '7d' }), ['2026-11-10', '2026-11-16', 7, 'day']);
    assert.deepEqual(pick({ preset: 'this_month' }), ['2026-11-01', '2026-11-16', 16, 'day']);
    assert.deepEqual(pick({ preset: 'last_month' }), ['2026-10-01', '2026-10-31', 31, 'day']);
    assert.deepEqual(pick({ preset: 'this_year' }), ['2026-01-01', '2026-11-16', 320, 'week']);
    assert.deepEqual(pick({ from: '2025-01-01', to: '2026-06-30' }), ['2025-01-01', '2026-06-30', 546, 'month']);
    assert.deepEqual(pick({ from: '2026-11-01', to: '2026-11-16', group: 'month' }), ['2026-11-01', '2026-11-16', 16, 'month']);
    assert.deepEqual(r.range({ from: '2026-11-01', to: '2026-11-16' }).previous, { from: '2026-10-16', to: '2026-10-31' });
    assert.deepEqual(r.range({ preset: 'last_month' }).previous, { from: '2026-08-31', to: '2026-09-30' });
  });

  test('ช่วงไม่ถูกต้อง → 422 ตาม field', async () => {
    const { db } = createSqliteDb({ demo: false });
    const r = createReportsService({ db, now: () => new Date('2026-11-16T03:00:00Z') });
    await rejects422(r.sales({ from: '2026-11-10', to: '2026-11-01' }), 'to');
    await rejects422(r.sales({ from: '2024-01-01', to: '2026-01-01' }), 'to');
    await rejects422(r.sales({ from: '2026-11-01' }), 'to');
    await rejects422(r.sales({ to: '2026-11-01' }), 'from');
    assert.equal((await r.sales({ from: '2024-01-01', to: '2025-12-31' })).range.days, 731);
  });
});

describe('รายงานยอดขาย', () => {
  test('ตัวเลขสรุปตรงกับตาราง orders · ไม่นับยกเลิก/ค้างชำระ · แยกยอดบัตรจำลอง · เทียบช่วงก่อนหน้า', async () => {
    const { reports, expected, demoTotal } = await seed();
    const d = await reports.sales({ from: '2026-11-01', to: '2026-11-16' });
    const e = expected('2026-11-01', '2026-11-17');
    assert.equal(d.summary.orders, 3);
    assert.equal(d.summary.orders, e.n);
    assert.equal(d.summary.revenue, Math.round(e.revenue * 100) / 100);
    assert.equal(d.summary.items, 4);
    assert.equal(d.summary.aov, Math.round((e.revenue / 3) * 100) / 100);
    assert.equal(d.summary.revenue, Math.round((d.summary.productSales - d.summary.discounts + d.summary.shipping) * 100) / 100);
    assert.deepEqual([d.summary.demoOrders, d.summary.demoRevenue], [1, demoTotal]);
    assert.ok(d.summary.pointsIssued > 0);

    const p = expected('2026-10-16', '2026-11-01');
    assert.deepEqual(d.previousRange, { from: '2026-10-16', to: '2026-10-31' });
    assert.deepEqual([d.previous.orders, d.previous.revenue], [1, p.revenue]);
    assert.equal(d.change.orders, 200);

    assert.deepEqual(d.byChannel.map((c) => [c.channel, c.orders]), [['online', 3], ['store_pickup', 0]]);
    const m = Object.fromEntries(d.byMethod.map((x) => [x.method, x.orders]));
    assert.deepEqual(m, { bank_transfer: 2, promptpay: 0, card_demo: 1, pay_at_store: 0 });
    assert.equal(d.byMethod.reduce((s, x) => s + x.revenue, 0).toFixed(2), d.summary.revenue.toFixed(2));
  });

  test('series รายวันครบทุกวัน (วันว่าง = 0) · 23:30 น. นับเป็นวันเดียวกันตามเวลาร้าน · รายสัปดาห์เริ่มจันทร์ · รายเดือน', async () => {
    const { reports } = await seed();
    const day = await reports.sales({ from: '2026-11-01', to: '2026-11-16' });
    assert.equal(day.series.length, 16);
    assert.deepEqual([day.series[0].key, day.series.at(-1).key], ['2026-11-01', '2026-11-16']);
    const by = Object.fromEntries(day.series.map((b) => [b.key, b.orders]));
    assert.deepEqual([by['2026-11-10'], by['2026-11-11'], by['2026-11-12'], by['2026-11-13']], [1, 0, 2, 0]);
    assert.equal(day.series.find((b) => b.key === '2026-11-12').demoRevenue > 0, true);

    const week = await reports.sales({ from: '2026-11-01', to: '2026-11-16', group: 'week' });
    assert.deepEqual(week.series.map((b) => [b.key, b.from, b.to, b.orders]), [
      ['2026-10-26', '2026-11-01', '2026-11-01', 0],
      ['2026-11-02', '2026-11-02', '2026-11-08', 0],
      ['2026-11-09', '2026-11-09', '2026-11-15', 3],
      ['2026-11-16', '2026-11-16', '2026-11-16', 0],
    ]);
    const month = await reports.sales({ from: '2026-10-01', to: '2026-11-16', group: 'month' });
    assert.deepEqual(month.series.map((b) => [b.key, b.orders]), [['2026-10', 1], ['2026-11', 3]]);
    assert.equal(month.series.reduce((s, b) => s + b.revenue, 0).toFixed(2), month.summary.revenue.toFixed(2));
  });

  test('ช่วงที่ไม่มีข้อมูล → ตัวเลข 0 ทั้งหมด · % เทียบ = 0 (ไม่ใช่ NaN)', async () => {
    const { reports } = await seed();
    const d = await reports.sales({ from: '2026-01-01', to: '2026-01-31' });
    assert.deepEqual([d.summary.orders, d.summary.revenue, d.summary.aov, d.change.revenue], [0, 0, 0, 0]);
    assert.ok(d.series.every((b) => b.orders === 0 && b.revenue === 0));
    const cur = await reports.sales({ from: '2026-10-20', to: '2026-10-20' });
    assert.equal(cur.change.revenue, null); // ช่วงก่อนเป็น 0 แต่ช่วงนี้มียอด → ไม่แสดง %
  });
});

describe('Export CSV', () => {
  test('BOM + escape + กัน formula injection (ตัวเลขติดลบไม่ถูกแก้)', () => {
    assert.equal(cell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
    assert.equal(cell('+66'), "'+66");
    assert.equal(cell('@x'), "'@x");
    assert.equal(cell(-50), '-50');
    assert.equal(cell('ก,ข'), '"ก,ข"');
    assert.equal(cell(null), '');
    assert.equal(toCsv([['a', 1], ['b\nc', 2]]), '﻿a,1\r\n"b\nc",2\r\n');
  });

  test('salesCsv: หัวตารางภาษาไทย · หนึ่งแถวต่อช่วง · แถวรวมตรงกับสรุป', async () => {
    const { reports } = await seed();
    const { filename, rows } = await reports.salesCsv({ from: '2026-11-01', to: '2026-11-16', group: 'week' });
    assert.equal(filename, 'dexsin-sales_2026-11-01_2026-11-16.csv');
    assert.equal(rows[0][0], 'สัปดาห์ (เริ่มจันทร์)');
    assert.equal(rows.length, 1 + 4 + 1);
    const d = await reports.sales({ from: '2026-11-01', to: '2026-11-16' });
    assert.deepEqual(rows.at(-1).slice(0, 5), ['รวม', '2026-11-01', '2026-11-16', 3, d.summary.revenue]);
  });

  test('HTTP: /reports/sales และ /reports/sales.csv ผ่าน router จริง · query ผิด → 422', { skip: skipExpress }, async () => {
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
      const j = await fetch(`${base}/sales?preset=7d`);
      assert.equal(j.status, 200);
      const body = await j.json();
      assert.equal(body.data.range.days, 7);
      assert.equal(body.data.series.length, 7);
      const c = await fetch(`${base}/sales.csv?from=2026-11-01&to=2026-11-03`);
      assert.equal(c.status, 200);
      assert.match(c.headers.get('content-type'), /^text\/csv; charset=utf-8/);
      assert.match(c.headers.get('content-disposition'), /attachment; filename="dexsin-sales_2026-11-01_2026-11-03\.csv"/);
      const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await c.arrayBuffer());
      assert.equal(text.charCodeAt(0), 0xfeff);
      assert.equal(text.trim().split('\r\n').length, 1 + 3 + 1);
      assert.equal((await fetch(`${base}/sales?preset=1y`)).status, 422);
      assert.equal((await fetch(`${base}/sales?from=2026-13-01&to=2026-11-01`)).status, 422);
      assert.equal((await fetch(`${base}/sales?from=2026-11-05&to=2026-11-01`)).status, 422);
    } finally { server.close(); }
  });
});
