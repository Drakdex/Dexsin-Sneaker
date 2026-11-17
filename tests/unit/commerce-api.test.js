'use strict';

/**
 * tests/unit/commerce-api.test.js — validator + controller ของ API ตะกร้า/สั่งซื้อ/จอง/รางวัล (Phase 7)
 * ไม่ต้องมี Express / MySQL / multer
 */

const { mockReq, mockRes, runMiddleware } = require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const validate = require('../../server/middleware/validate');
const V = require('../../server/validators/commerce');
const { createCommerceController } = require('../../server/controllers/commerce.controller');

async function check(part, schema, input) {
  const req = mockReq({ [part]: input });
  const err = await runMiddleware(validate({ [part]: schema }), req, mockRes());
  return { err, value: req.valid && req.valid[part] };
}

describe('validators', () => {
  test('สั่งซื้อ: รหัสส่วนลดเป็นตัวใหญ่ · ช่องทางนอกรายการถูกปฏิเสธ · ตัด field แปลกปลอม (total)', async () => {
    const { err, value } = await check('body', V.placeOrderBody, { addressId: '3', promoCode: ' welcome10 ', paymentMethod: 'card_demo', total: 1 });
    assert.equal(err, undefined);
    assert.deepEqual(value, { addressId: 3, promoCode: 'WELCOME10', useBirthday: false, paymentMethod: 'card_demo' });
    for (const [patch, field] of [[{ paymentMethod: 'pay_at_store' }, 'paymentMethod'], [{ promoCode: "x' OR 1=1" }, 'promoCode'], [{ addressId: 0 }, 'addressId']]) {
      const r = await check('body', V.placeOrderBody, { addressId: 1, paymentMethod: 'card_demo', ...patch });
      assert.ok(r.err && r.err.details.some((d) => d.field === field), field);
    }
  });

  test('เลขคำสั่งซื้อ/การจองต้องตรงรูปแบบ · จำนวนในตะกร้า 1–10', async () => {
    assert.equal((await check('params', V.orderParams, { orderNumber: 'dx261116abc23' })).value.orderNumber, 'DX261116ABC23');
    assert.ok((await check('params', V.orderParams, { orderNumber: '../etc' })).err);
    assert.ok((await check('params', V.bookingParams, { bookingNumber: 'DX261116ABC23' })).err);
    assert.ok((await check('body', V.cartQtyBody, { quantity: 11 })).err);
    assert.equal((await check('body', V.cartAddBody, { variantId: 5 })).value.quantity, 1);
  });

  test('จอง: วันที่/เวลาตามรูปแบบ · สลิป: ต้องระบุเวลาโอน', async () => {
    const ok = await check('body', V.bookingBody, { variantId: 1, pickupDate: '2026-11-17', pickupTime: '15:00' });
    assert.equal(ok.value.pickupTime, '15:00:00');
    assert.ok((await check('body', V.bookingBody, { variantId: 1, pickupDate: '2026-02-30', pickupTime: '15:00' })).err);
    assert.ok((await check('body', V.slipBody, { transferReference: 'x' })).err.details.some((d) => d.field === 'transferredAt'));
  });
});

describe('commerce.controller', () => {
  const calls = [];
  const cart = {
    summary: async (u) => ({ user: u, items: [] }),
    count: async () => 4,
    add: async (u, b) => calls.push(['add', u, b]),
  };
  const checkout = {
    submitSlip: async () => { throw Object.assign(new Error('late'), { statusCode: 409 }); },
    placeOrder: async (u, b) => ({ orderNumber: 'DX261116AAAAA', user: u, method: b.paymentMethod }),
  };
  const removed = [];
  const c = createCommerceController({ cart, checkout, bookings: {}, rewards: {}, removeFile: async (p, vis) => removed.push([p, vis]) });

  test('cart/count: ผู้เยี่ยมชมได้ 0 · สมาชิกได้จำนวนจริง', async () => {
    const res = mockRes();
    await c.cartCount(mockReq(), res);
    assert.equal(res.body.data.count, 0);
    const res2 = mockRes();
    const req = mockReq();
    req.user = { id: 2 };
    await c.cartCount(req, res2);
    assert.equal(res2.body.data.count, 4);
  });

  test('ใช้ id จาก session เสมอ (ไม่ใช่จาก body)', async () => {
    const req = mockReq({ body: { userId: 99 } });
    req.user = { id: 2 };
    req.valid = { body: { variantId: 1, quantity: 1 } };
    const res = mockRes();
    await c.addToCart(req, res);
    assert.deepEqual(calls.at(-1), ['add', 2, { variantId: 1, quantity: 1 }]);
    assert.equal(res.statusCode, 201);
  });

  test('แนบสลิปไม่สำเร็จ → ลบไฟล์ private ที่อัปโหลดแล้วทิ้ง', async () => {
    const req = mockReq({ body: { transferredAt: '2026-11-16 10:00' } });
    req.user = { id: 2 };
    req.valid = { params: { orderNumber: 'DX261116AAAAA' } };
    req.uploadedFiles = [{ filePath: 'payment_slip/2026/11/a.png' }];
    await assert.rejects(c.submitSlip(req, mockRes()));
    const bad = mockReq({ body: {} });
    bad.user = { id: 2 };
    bad.valid = req.valid;
    bad.uploadedFiles = [{ filePath: 'payment_slip/2026/11/b.png' }];
    await assert.rejects(c.submitSlip(bad, mockRes()), (e) => e.statusCode === 422);
    assert.deepEqual(removed, [['payment_slip/2026/11/a.png', 'private'], ['payment_slip/2026/11/b.png', 'private']]);
  });
});
