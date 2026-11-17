'use strict';

/**
 * tests/unit/admin-orders.test.js — ผู้ดูแลจัดการคำสั่งซื้อ/การชำระเงิน (Phase 8.2)
 * ฐานข้อมูลจริงของโปรเจกต์บน node:sqlite · ใช้ checkout service จริง (placeOrder/submitSlip/markPaid/cancelOrder)
 * นาฬิกาคงที่ 2026-11-16 10:00 (+07:00) · สมาชิก id 2 · ผู้ดูแล id 1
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

const ADMIN = { adminId: 1, ip: '127.0.0.1' };
const SLIP = { filePath: 'payment_slip/2026/11/test.png', originalName: 'slip.png', mimeType: 'image/png', sizeBytes: 1200, checksum: 'x' };

function setup() {
  const clock = { now: new Date('2026-11-16T03:00:00Z') };
  const now = () => clock.now;
  const { engine, db } = createSqliteDb({ demo: false });
  const settings = createSettings(db);
  const cart = createCartService({ db, settings });
  const checkout = createCheckoutService({ db, settings, cart, now });
  const admin = createAdminOrdersService({ db, checkout, audit: createAudit({ now }), settings, now });
  const one = (sql, ...p) => ({ ...engine.one(sql, ...p) });
  const addressId = Number(engine.db.prepare(
    `INSERT INTO addresses (user_id, recipient_name, phone, address_line1, subdistrict, district, province, postal_code, is_default)
     VALUES (2, 'ผู้รับ ทดสอบ', '0812345678', '99/1 ถนนทดสอบ', 'ลุมพินี', 'ปทุมวัน', 'กรุงเทพมหานคร', '10330', 1)`,
  ).run().lastInsertRowid);
  let seq = 0;
  async function order({ method = 'bank_transfer', qty = 1, slip = true } = {}) {
    await cart.add(2, { variantId: 1, quantity: qty });
    const o = await checkout.placeOrder(2, { addressId, paymentMethod: method });
    seq += 1;
    const file = seq === 1 ? SLIP : { ...SLIP, filePath: `payment_slip/2026/11/test-${seq}.png` };
    if (slip) await checkout.submitSlip(2, o.orderNumber, { file, transferredAt: '2026-11-16 09:30:00' });
    return o.orderNumber;
  }
  return { engine, db, clock, cart, checkout, admin, one, order };
}

const rejects = (p, status, code, field) => assert.rejects(p, (e) => {
  assert.equal(e.statusCode, status, e.message);
  if (code) assert.equal(e.code, code);
  if (field) assert.ok((e.details || []).some((d) => d.field === field), JSON.stringify(e.details));
  return true;
});
const logs = (engine) => engine.db.prepare('SELECT action, entity_type, admin_id, details FROM admin_activity_logs ORDER BY id').all().map((r) => ({ ...r, details: JSON.parse(r.details) }));

describe('อนุมัติ / ปฏิเสธหลักฐานการโอน', () => {
  test('อนุมัติ → markPaid: ตัดสต็อกจริง · sold_count · คะแนน · payment approved โดยผู้ดูแล · ไทม์ไลน์ · บันทึกการทำงาน', async () => {
    const { engine, admin, one, order } = setup();
    const before = one('SELECT quantity_on_hand AS onHand, quantity_reserved AS reserved FROM inventory WHERE variant_id = 1');
    const sold = one('SELECT sold_count AS n FROM products WHERE id = (SELECT product_id FROM product_variants WHERE id = 1)').n;
    const no = await order();
    let d = await admin.detail(no);
    assert.deepEqual([d.status, d.paymentStatus, d.allowed.approve, d.allowed.reject, d.allowed.cancel], ['pending_payment', 'pending_review', true, true, true]);
    assert.equal(d.payments[0].slipUrl, `/api/v1/admin/payments/${d.payments[0].id}/slip`);

    d = await admin.approve(no, ADMIN);
    assert.deepEqual([d.status, d.paymentStatus], ['paid', 'paid']);
    assert.equal(d.payments[0].status, 'approved');
    assert.equal(d.payments[0].reviewer, 'Dexsin Admin');
    assert.ok(d.totals.pointsEarned > 0);
    assert.deepEqual(one('SELECT quantity_on_hand AS onHand, quantity_reserved AS reserved FROM inventory WHERE variant_id = 1'),
      { onHand: before.onHand - 1, reserved: before.reserved });
    assert.equal(one('SELECT sold_count AS n FROM products WHERE id = (SELECT product_id FROM product_variants WHERE id = 1)').n, sold + 1);
    assert.equal(one("SELECT points AS n FROM point_transactions WHERE user_id = 2 AND type = 'earn'").n, d.totals.pointsEarned);
    assert.ok(d.timeline.some((t) => t.to === 'paid' && t.by === 'ร้าน (Dexsin Admin)'));
    assert.deepEqual(d.allowed.next, ['processing']);
    assert.deepEqual(logs(engine).map((l) => [l.action, l.admin_id, l.details.orderNumber]), [['payment.approve', 1, no]]);
    await rejects(admin.approve(no, ADMIN), 409, 'ORDER_STATE');
  });

  test('ปฏิเสธ → ลูกค้าแนบใหม่ได้ · ขยายเวลาชำระอย่างน้อย 24 ชม. · อนุมัติรอบสอง', async () => {
    const { clock, checkout, admin, order } = setup();
    const no = await order();
    clock.now = new Date('2026-11-17T02:00:00Z'); // 09:00 วันถัดไป — ใกล้หมดเวลาเดิม (10:00)
    await rejects(admin.reject(no, {}, ADMIN), 422);
    let d = await admin.reject(no, { reason: 'ยอดเงินในสลิปไม่ตรง' }, ADMIN);
    assert.deepEqual([d.status, d.paymentStatus, d.allowed.approve], ['pending_payment', 'rejected', false]);
    assert.equal(d.payments[0].rejectReason, 'ยอดเงินในสลิปไม่ตรง');
    assert.equal(d.paymentDueAt, '2026-11-18T09:00:00+07:00');
    assert.ok(d.timeline.at(-1).note.includes('ยอดเงินในสลิปไม่ตรง'));
    // ลูกค้าเห็นเหตุผล และแนบใหม่ได้
    const mine = await checkout.getOrder(2, no);
    assert.equal(mine.payment.rejectReason, 'ยอดเงินในสลิปไม่ตรง');
    assert.equal(mine.canSubmitSlip, true);
    await checkout.submitSlip(2, no, { file: { ...SLIP, filePath: 'payment_slip/2026/11/test2.png' }, transferredAt: '2026-11-17 08:50:00' });
    d = await admin.approve(no, ADMIN);
    assert.equal(d.status, 'paid');
  });

  test('อนุมัติ/ปฏิเสธได้เฉพาะที่รอตรวจสลิป · บัตรจำลองยังไม่ชำระ → 409', async () => {
    const { admin, order } = setup();
    const no = await order({ method: 'card_demo', slip: false });
    await rejects(admin.approve(no, ADMIN), 409, 'ORDER_STATE');
    await rejects(admin.reject(no, { reason: 'ทดสอบ' }, ADMIN), 409, 'ORDER_STATE');
    await rejects(admin.approve('DX261116ZZZZZ', ADMIN), 404, 'ORDER_NOT_FOUND');
  });
});

describe('ยกเลิก / เปลี่ยนสถานะ / หมายเหตุ', () => {
  test('ยกเลิกที่ยังไม่ชำระ → คืนสต็อกที่กันไว้ · ชำระแล้วยกเลิกไม่ได้ (Phase 8 ไม่มีคืนเงิน)', async () => {
    const { admin, one, order } = setup();
    const before = one('SELECT quantity_reserved AS r FROM inventory WHERE variant_id = 1').r;
    const no = await order({ qty: 2 });
    assert.equal(one('SELECT quantity_reserved AS r FROM inventory WHERE variant_id = 1').r, before + 2);
    const d = await admin.cancel(no, { reason: 'ลูกค้าขอยกเลิกทางโทรศัพท์' }, ADMIN);
    assert.equal(d.status, 'cancelled');
    assert.equal(d.cancelReason, 'ร้านยกเลิก: ลูกค้าขอยกเลิกทางโทรศัพท์');
    assert.equal(one('SELECT quantity_reserved AS r FROM inventory WHERE variant_id = 1').r, before);
    assert.equal(d.payments[0].status, 'rejected');

    const paid = await order();
    await admin.approve(paid, ADMIN);
    await rejects(admin.cancel(paid, { reason: 'ทดสอบ' }, ADMIN), 409, 'ORDER_STATE');
  });

  test('เดินหน้าตามลำดับ · จัดส่งต้องมีขนส่ง+เลขพัสดุ · ข้ามขั้น/ย้อนกลับไม่ได้ · ประทับเวลา', async () => {
    const { engine, admin, order } = setup();
    const no = await order();
    await rejects(admin.setStatus(no, { to: 'processing' }, ADMIN), 409, 'ORDER_STATE'); // ยังไม่ชำระ
    await admin.approve(no, ADMIN);
    await rejects(admin.setStatus(no, { to: 'shipped', carrier: 'Kerry', trackingNumber: 'KR1' }, ADMIN), 409); // ข้าม processing
    let d = await admin.setStatus(no, { to: 'processing' }, ADMIN);
    assert.deepEqual(d.allowed.next, ['shipped', 'completed']);
    await rejects(admin.setStatus(no, { to: 'shipped', carrier: 'Kerry' }, ADMIN), 422, 'VALIDATION_ERROR', 'trackingNumber');
    d = await admin.setStatus(no, { to: 'shipped', carrier: 'Kerry Express', trackingNumber: 'KEX123456789' }, ADMIN);
    assert.deepEqual([d.status, d.shipping.carrier, d.shipping.trackingNumber, d.shippedAt], ['shipped', 'Kerry Express', 'KEX123456789', '2026-11-16T10:00:00+07:00']);
    await rejects(admin.setStatus(no, { to: 'processing' }, ADMIN), 409);
    d = await admin.setStatus(no, { to: 'delivered' }, ADMIN);
    assert.equal(d.deliveredAt, '2026-11-16T10:00:00+07:00');
    d = await admin.setStatus(no, { to: 'completed', note: 'ลูกค้ายืนยันรับของ' }, ADMIN);
    assert.deepEqual([d.status, d.allowed.next], ['completed', []]);
    assert.deepEqual(d.timeline.slice(-4).map((t) => t.to), ['processing', 'shipped', 'delivered', 'completed']);
    assert.equal(d.timeline.at(-1).note, 'ลูกค้ายืนยันรับของ');
    assert.equal(logs(engine).filter((l) => l.action === 'order.status').length, 4);
  });

  test('หมายเหตุของร้าน · ลูกค้าไม่เห็นใน API ของสมาชิก', async () => {
    const { checkout, admin, order } = setup();
    const no = await order();
    const d = await admin.setNote(no, { adminNote: 'โทรยืนยันที่อยู่แล้ว' }, ADMIN);
    assert.equal(d.adminNote, 'โทรยืนยันที่อยู่แล้ว');
    assert.ok(!JSON.stringify(await checkout.getOrder(2, no)).includes('โทรยืนยันที่อยู่แล้ว'));
    assert.equal((await admin.setNote(no, { adminNote: null }, ADMIN)).adminNote, null);
  });
});

describe('controller: สตรีมสลิป + ตรวจช่วงวันที่', () => {
  const { hasModule } = require('../helpers');
  const skip = hasModule('express') ? false : 'ต้องรัน npm install ก่อน';

  test('ส่งไฟล์พร้อม no-store / nosniff / CSP · ไฟล์หาย → 404 SLIP_FILE_MISSING · ช่วงวันที่กลับด้าน → 422', { skip }, async () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const express = require('express');
    const asyncHandler = require('../../server/utils/asyncHandler');
    const { errorHandler } = require('../../server/middleware/errorHandler');
    const { createAdminOrdersController } = require('../../server/controllers/admin/orders.controller');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-slip-'));
    const png = Buffer.from('89504E470D0A1A0A0000000D49484452', 'hex');
    fs.writeFileSync(path.join(dir, 'ok.png'), png);
    const c = createAdminOrdersController({
      orders: {
        slipFile: async (id) => ({ filePath: id === 1 ? 'ok.png' : 'gone.png', mimeType: 'image/png' }),
        list: async () => ({ items: [], meta: { page: 1, limit: 20, total: 0 } }),
      },
      privateFilePath: (rel) => path.join(dir, rel),
    });
    const app = express();
    app.get('/slip/:id', (req, res, next) => { req.valid = { params: { id: Number(req.params.id) } }; next(); }, asyncHandler(c.slip));
    app.get('/orders', (req, res, next) => { req.valid = { query: { from: '2026-11-20', to: '2026-11-01' } }; next(); }, asyncHandler(c.list));
    app.use(errorHandler);
    const server = app.listen(0);
    try {
      const base = `http://127.0.0.1:${server.address().port}`;
      const ok = await fetch(`${base}/slip/1`);
      assert.equal(ok.status, 200);
      assert.equal(ok.headers.get('content-type'), 'image/png');
      assert.equal(ok.headers.get('cache-control'), 'no-store, private');
      assert.equal(ok.headers.get('x-content-type-options'), 'nosniff');
      assert.match(ok.headers.get('content-security-policy'), /default-src 'none'/);
      assert.deepEqual(Buffer.from(await ok.arrayBuffer()), png);
      const gone = await fetch(`${base}/slip/2`);
      assert.equal(gone.status, 404);
      assert.equal((await gone.json()).error.code, 'SLIP_FILE_MISSING');
      const bad = await fetch(`${base}/orders`);
      assert.equal(bad.status, 422);
    } finally {
      server.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('รายการ / สลิป', () => {
  test('กรองสถานะ/สถานะชำระ/วันที่ · ค้นหาเลขที่-อีเมล · % และ _ ไม่ใช่ wildcard · แบ่งหน้า', async () => {
    const { admin, order } = setup();
    const a = await order();
    const b = await order({ method: 'card_demo', slip: false });
    let r = await admin.list({ payment_status: 'pending_review' });
    assert.deepEqual(r.items.map((x) => x.orderNumber), [a]);
    assert.equal(r.items[0].method, 'bank_transfer');
    assert.equal(r.items[0].customer.email, 'member@dexsin.local');
    r = await admin.list({ q: b.slice(-5).toLowerCase() });
    assert.deepEqual(r.items.map((x) => x.orderNumber), [b]);
    assert.equal((await admin.list({ q: 'member@dexsin' })).meta.total, 2);
    assert.equal((await admin.list({ q: '%' })).meta.total, 0);
    assert.equal((await admin.list({ q: '_' })).meta.total, 0);
    assert.equal((await admin.list({ from: '2026-11-16', to: '2026-11-16' })).meta.total, 2);
    assert.equal((await admin.list({ from: '2026-11-17' })).meta.total, 0);
    r = await admin.list({ page: 2, limit: 1 });
    assert.deepEqual([r.items.length, r.meta.total], [1, 2]);
  });

  test('slipFile: เฉพาะไฟล์ private ของสลิป · ไม่มีสลิป → 404', async () => {
    const { engine, admin, order } = setup();
    const no = await order();
    const d = await admin.detail(no);
    assert.deepEqual(await admin.slipFile(d.payments[0].id), { filePath: SLIP.filePath, mimeType: 'image/png' });
    engine.db.exec("UPDATE media_files SET visibility = 'public' WHERE context = 'payment_slip'");
    await rejects(admin.slipFile(d.payments[0].id), 404, 'SLIP_NOT_FOUND');
    const card = await order({ method: 'card_demo', slip: false });
    await rejects(admin.slipFile((await admin.detail(card)).payments[0].id), 404);
  });
});
