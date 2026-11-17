'use strict';

/**
 * tests/unit/promptpay.test.js — QR พร้อมเพย์ (Thai QR Payment / EMVCo)
 * payload: TLV ถูกต้อง · CRC-16/CCITT-FALSE · เบอร์มือถือ/เลข 13 หลัก · ยอดเงิน
 * checkout: QR เฉพาะเจ้าของคำสั่งซื้อ · เฉพาะรอชำระด้วยพร้อมเพย์ · ยอดมาจากฐานข้อมูล
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const pp = require('../../server/utils/promptpay');
const { createSqliteDb } = require('../helpers-sqlite');
const { createSettings } = require('../../server/services/settings.service');
const { createCartService } = require('../../server/services/cart.service');
const { createCheckoutService } = require('../../server/services/checkout.service');

const rejects = (p, status, code) => assert.rejects(p, (e) => { assert.equal(e.statusCode, status, e.message); if (code) assert.equal(e.code, code); return true; });
const crcOk = (payload) => pp.crc16(payload.slice(0, -4)).toString(16).toUpperCase().padStart(4, '0') === payload.slice(-4);

describe('payload', () => {
  test('CRC-16/CCITT-FALSE ตรงค่ามาตรฐาน', () => {
    assert.equal(pp.crc16('123456789'), 0x29b1);
  });

  test('เบอร์มือถือ + ยอดเงิน → QR ครั้งเดียว (12) · 0066 + เบอร์ไม่มี 0 · บาท · TH · CRC ถูก', () => {
    const s = pp.buildPayload('081-234-5678', 3900);
    const t = pp.parseTlv(s);
    assert.equal(t['00'], '01');
    assert.equal(t['01'], '12');
    assert.deepEqual(pp.parseTlv(t['29']), { '00': 'A000000677010111', '01': '0066812345678' });
    assert.equal(t['53'], '764');
    assert.equal(t['54'], '3900.00');
    assert.equal(t['58'], 'TH');
    assert.match(s, /6304[0-9A-F]{4}$/);
    assert.ok(crcOk(s));
    assert.equal(pp.parseTlv(pp.buildPayload('0812345678', 4.2))['54'], '4.20');
  });

  test('เลข 13 หลัก → tag 02 · ไม่ระบุยอด → QR ใช้ซ้ำ (11) ไม่มี tag 54', () => {
    const s = pp.buildPayload('1234567890123');
    const t = pp.parseTlv(s);
    assert.equal(t['01'], '11');
    assert.equal(pp.parseTlv(t['29'])['02'], '1234567890123');
    assert.equal(t['54'], undefined);
    assert.ok(crcOk(s));
  });

  test('รูปแบบผิด / ยอดผิด → throw · maskId', () => {
    for (const bad of ['', null, '12345', '[ตั้งค่า PromptPay]', '1812345678', '12345678901234']) assert.throws(() => pp.buildPayload(bad, 10), String(bad));
    for (const amt of [0, -5, Number.NaN, 'abc', 10_000_000]) assert.throws(() => pp.buildPayload('0812345678', amt), String(amt));
    assert.equal(pp.maskId('0812345678'), '081-xxx-5678');
    assert.equal(pp.maskId('1234567890123'), '1-xxxx-xxxxx-12-3');
  });

  test('SVG เป็นรูป QR ล้วน (ไม่มี script/ลิงก์ภายนอก) · PNG ขึ้นต้นด้วย signature', async () => {
    const svg = await pp.qrSvg(pp.buildPayload('0812345678', 100));
    assert.match(svg, /^<svg[^>]+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.ok(!/<script|href=|on\w+=/i.test(svg));
    const png = await pp.qrPng(pp.buildPayload('0812345678', 100));
    assert.deepEqual([...png.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  });
});

describe('checkout: QR ของคำสั่งซื้อ', () => {
  function setup({ promptpayId = '0812345678' } = {}) {
    const { engine, db } = createSqliteDb({ demo: false });
    engine.db.prepare("UPDATE store_settings SET setting_value = ? WHERE setting_key = 'payment.promptpay_id'").run(promptpayId);
    const settings = createSettings(db);
    const cart = createCartService({ db, settings });
    const now = () => new Date('2026-11-16T03:00:00Z');
    const checkout = createCheckoutService({ db, settings, cart, now });
    const addressId = Number(engine.db.prepare(
      `INSERT INTO addresses (user_id, recipient_name, phone, address_line1, subdistrict, district, province, postal_code, is_default)
       VALUES (2, 'ผู้รับ ทดสอบ', '0812345678', '99/1 ถนนทดสอบ', 'ลุมพินี', 'ปทุมวัน', 'กรุงเทพมหานคร', '10330', 1)`).run().lastInsertRowid);
    const order = async (paymentMethod = 'promptpay') => {
      await cart.add(2, { variantId: 1, quantity: 1 });
      return (await checkout.placeOrder(2, { addressId, paymentMethod })).orderNumber;
    };
    return { engine, checkout, order };
  }

  test('รอชำระด้วยพร้อมเพย์ → getOrder มี promptpayQr · payload ยอด = total จากฐานข้อมูล', async () => {
    const { checkout, order } = setup();
    const no = await order();
    const o = await checkout.getOrder(2, no);
    assert.deepEqual(o.promptpayQr, { kind: 'generated', url: `/api/v1/orders/${no}/promptpay-qr`, amount: o.total, fixedAmount: true, account: '081-xxx-5678' });
    const { payload, amount } = await checkout.promptpayQr(2, no);
    const t = pp.parseTlv(payload);
    assert.equal(amount, o.total);
    assert.equal(t['54'], o.total.toFixed(2));
    assert.equal(pp.parseTlv(t['29'])['01'], '0066812345678');
    assert.ok(crcOk(payload));
  });

  test('คนอื่น 404 · แนบสลิปแล้ว/ยกเลิกแล้ว 409 · โอนธนาคาร ไม่มี QR', async () => {
    const { checkout, order } = setup();
    const no = await order();
    await rejects(checkout.promptpayQr(3, no), 404);
    await checkout.submitSlip(2, no, { file: { filePath: 'payment_slip/2026/11/pp.png', originalName: 's.png', mimeType: 'image/png', sizeBytes: 10, checksum: 'x' }, transferredAt: '2026-11-16 09:30:00' });
    assert.equal((await checkout.getOrder(2, no)).promptpayQr, null);
    await rejects(checkout.promptpayQr(2, no), 409, 'PROMPTPAY_UNAVAILABLE');

    const bank = await order('bank_transfer');
    assert.equal((await checkout.getOrder(2, bank)).promptpayQr, null);
    await rejects(checkout.promptpayQr(2, bank), 409, 'PROMPTPAY_UNAVAILABLE');

    const cancelled = await order();
    await checkout.cancel(2, cancelled);
    await rejects(checkout.promptpayQr(2, cancelled), 409, 'PROMPTPAY_UNAVAILABLE');
  });

  test('รูป QR ที่ร้านอัปโหลด: มาก่อน QR อัตโนมัติ · ลูกค้ากรอกยอดเอง · ใช้ได้แม้ไม่มีเบอร์', async () => {
    const { engine, checkout, order } = setup();
    engine.db.prepare(`INSERT INTO store_settings (setting_key, setting_value, value_type, group_name, is_public) VALUES ('payment.qr_image', 'page/2026/11/shop-qr.png', 'string', 'payment', 0)`).run();
    const no = await order();
    const o = await checkout.getOrder(2, no);
    assert.deepEqual(o.promptpayQr, { kind: 'image', url: '/uploads/page/2026/11/shop-qr.png', amount: o.total, fixedAmount: false, account: '081-xxx-5678' });
    // ไม่มีเบอร์ PromptPay แต่มีรูป → ยังเลือกพร้อมเพย์ได้ และเห็นรูป
    engine.db.prepare("UPDATE store_settings SET setting_value = NULL WHERE setting_key = 'payment.promptpay_id'").run();
    const opt = (await checkout.paymentOptions()).find((x) => x.method === 'promptpay');
    assert.deepEqual([opt.promptpayId, opt.qrImageUrl], [null, '/uploads/page/2026/11/shop-qr.png']);
    const no2 = await order();
    assert.equal((await checkout.getOrder(2, no2)).promptpayQr.kind, 'image');
    await rejects(checkout.promptpayQr(2, no2), 409, 'PROMPTPAY_UNAVAILABLE'); // ไม่มีเบอร์ = สร้าง QR อัตโนมัติไม่ได้
  });

  test('ร้านลบ PromptPay ออกภายหลัง → ไม่มี QR (ไม่สร้างจากค่าว่าง)', async () => {
    const { engine, checkout, order } = setup();
    const no = await order();
    engine.db.prepare("UPDATE store_settings SET setting_value = NULL WHERE setting_key = 'payment.promptpay_id'").run();
    assert.equal((await checkout.getOrder(2, no)).promptpayQr, null);
    await rejects(checkout.promptpayQr(2, no), 409, 'PROMPTPAY_UNAVAILABLE');
  });
});

describe('ผู้ดูแล: อัปโหลด/เปลี่ยน/ลบรูป QR ของร้าน', () => {
  const { createAudit } = require('../../server/services/admin/audit');
  const { createAdminStoreSettingsService } = require('../../server/services/admin/store-settings.service');
  const ADMIN = { adminId: 1, ip: '127.0.0.1' };
  const file = (name) => ({ filePath: `page/2026/11/${name}`, originalName: name, mimeType: 'image/png', sizeBytes: 1000, width: 400, height: 400, checksum: 'x' });

  test('อัปโหลด → เปลี่ยน (ลบไฟล์เก่า) → ลบ · บันทึกการทำงาน · นับเป็นช่องทางรับเงินจริง', async () => {
    const { engine, db } = createSqliteDb({ demo: false });
    const removed = [];
    const svc = createAdminStoreSettingsService({ db, audit: createAudit(), removeFile: async (p) => { removed.push(p); } });
    assert.equal((await svc.list()).paymentQr, null);
    let r = await svc.setPaymentQr(file('a.png'), ADMIN);
    assert.equal(r.paymentQr.url, '/uploads/page/2026/11/a.png');
    assert.equal(r.status.realPaymentReady, true);
    r = await svc.setPaymentQr(file('b.png'), ADMIN);
    assert.equal(r.paymentQr.url, '/uploads/page/2026/11/b.png');
    assert.deepEqual(removed, ['page/2026/11/a.png']);
    assert.equal(engine.one("SELECT COUNT(*) AS n FROM media_files WHERE context = 'page'").n, 1);
    r = await svc.removePaymentQr(ADMIN);
    assert.equal(r.paymentQr, null);
    assert.deepEqual(removed, ['page/2026/11/a.png', 'page/2026/11/b.png']);
    await rejects(svc.removePaymentQr(ADMIN), 404, 'PAYMENT_QR_NOT_SET');
    await rejects(svc.setPaymentQr(null, ADMIN), 422);
    const logs = engine.db.prepare("SELECT details FROM admin_activity_logs WHERE action = 'setting.payment_qr' ORDER BY id").all().map((x) => JSON.parse(x.details).action);
    assert.deepEqual(logs, ['upload', 'replace', 'remove']);
  });

  test('ปิดโหมดจำลองได้เมื่อมีแค่รูป QR · แต่ลบรูปไม่ได้ถ้าเป็นช่องทางรับเงินเดียว', async () => {
    const { engine, db } = createSqliteDb({ demo: false });
    const svc = createAdminStoreSettingsService({ db, audit: createAudit() });
    engine.db.prepare("UPDATE store_settings SET setting_value = '[]' WHERE setting_key = 'payment.bank_accounts'").run();
    await svc.setPaymentQr(file('only.png'), ADMIN);
    const r = await svc.update({ values: { 'payment.demo_mode': false }, confirmDisableDemo: true }, ADMIN);
    assert.equal(r.status.demoMode, false);
    await rejects(svc.removePaymentQr(ADMIN), 409, 'LAST_PAYMENT_METHOD');
  });
});
