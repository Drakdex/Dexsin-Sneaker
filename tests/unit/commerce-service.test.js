'use strict';

/**
 * tests/unit/commerce-service.test.js — ตะกร้า · สั่งซื้อ · ชำระเงิน · จอง · รางวัล (Phase 7)
 * รันบนฐานข้อมูลจริงของโปรเจกต์ (schema.sql + seed.sql) ผ่าน node:sqlite — SQL เดียวกับที่รันบน MySQL
 * นาฬิกาคงที่: 2026-11-16 10:00 (+07:00) · สมาชิก id 2 (เกิด 15 มี.ค.) · id 3 (เกิด 16 พ.ย. = วันนี้)
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createSqliteDb } = require('../helpers-sqlite');
const { createSettings } = require('../../server/services/settings.service');
const { createCartService } = require('../../server/services/cart.service');
const { createCheckoutService, birthdayInScope } = require('../../server/services/checkout.service');
const { createBookingService, dayStarts, cfgFrom } = require('../../server/services/booking.service');
const { createRewardsService } = require('../../server/services/rewards.service');
const inventory = require('../../server/services/inventory');

function setup({ at = '2026-11-16T03:00:00Z' } = {}) {
  const clock = { now: new Date(at) };
  const now = () => clock.now;
  const { engine, db } = createSqliteDb({ demo: false });
  // seed ตั้งวันเกิดของ birthday@ = วันที่ติดตั้งจริง → ต้องย้ายให้ตรงกับนาฬิกาจำลองของ test (เดิมผ่านเฉพาะเมื่อรันในเดือน พ.ย.)
  engine.db.prepare('UPDATE users SET birth_date = ? WHERE id = 3').run(`1999-${at.slice(5, 10)}`);
  const settings = createSettings(db);
  const cart = createCartService({ db, settings });
  const checkout = createCheckoutService({ db, settings, cart, now });
  const bookings = createBookingService({ db, settings, now });
  const rewards = createRewardsService({ db, now });
  const one = (sql, ...p) => ({ ...engine.one(sql, ...p) });
  const addAddress = (userId) => Number(engine.db.prepare(
    `INSERT INTO addresses (user_id, recipient_name, phone, address_line1, subdistrict, district, province, postal_code, is_default)
     VALUES (?, 'ผู้รับ ทดสอบ', '0812345678', '99/1 ถนนทดสอบ', 'ลุมพินี', 'ปทุมวัน', 'กรุงเทพมหานคร', '10330', 1)`,
  ).run(userId).lastInsertRowid);
  const stock = (variantId) => one('SELECT quantity_on_hand AS onHand, quantity_reserved AS reserved FROM inventory WHERE variant_id = ?', variantId);
  return { engine, db, clock, cart, checkout, bookings, rewards, one, addAddress, stock };
}

const rejectsWith = (promise, status, code, field) => assert.rejects(promise, (e) => {
  assert.equal(e.statusCode, status, `${e.message} ${JSON.stringify(e.details || '')}`);
  if (code) assert.equal(e.code, code);
  if (field) assert.ok((e.details || []).some((d) => d.field === field || d.reason === field), JSON.stringify(e.details));
  return true;
});

describe('ตะกร้า', () => {
  test('เพิ่มสินค้า → รวมจำนวน SKU เดิม · ไม่เกินของที่เหลือ · ค่าส่งตามค่าตั้ง', async () => {
    const { cart } = setup();
    await cart.add(2, { variantId: 1, quantity: 2 }); // AF1 3,900 · คงเหลือ 4
    await cart.add(2, { variantId: 1, quantity: 1 });
    let s = await cart.summary(2);
    assert.equal(s.items.length, 1);
    assert.equal(s.items[0].quantity, 3);
    assert.equal(s.subtotal, 11700);
    assert.equal(s.shippingFee, 0); // ≥ 3,000 ส่งฟรี
    await rejectsWith(cart.add(2, { variantId: 1, quantity: 2 }), 409);
    await cart.setQuantity(2, s.items[0].id, 1);
    s = await cart.summary(2);
    assert.equal(s.count, 1);
    assert.equal(s.canCheckout, true);
  });

  test('รายการโปรด เพิ่มซ้ำไม่ซ้อน · ลบได้', async () => {
    const { cart } = setup();
    await cart.addWishlist(2, 3);
    await cart.addWishlist(2, 3);
    assert.equal((await cart.wishlist(2)).length, 1);
    await cart.removeWishlist(2, 3);
    assert.equal((await cart.wishlist(2)).length, 0);
  });
});

describe('สรุปยอดและรหัสส่วนลด', () => {
  test('WELCOME10: 10% ของ 3,900 = 390 · ยอดหลังหัก ≥ 3,000 ส่งฟรี · total ตรง CHECK', async () => {
    const { cart, checkout } = setup();
    await cart.add(2, { variantId: 1, quantity: 1 });
    const q = await checkout.quote(2, { promoCode: 'WELCOME10' });
    assert.equal(q.promotionDiscount, 390);
    assert.equal(q.shippingFee, 0);
    assert.equal(q.total, 3510);
    assert.equal(q.total, q.subtotal - q.promotionDiscount - q.birthdayDiscount + q.shippingFee);
    assert.deepEqual(q.paymentOptions.map((o) => o.method), ['bank_transfer', 'card_demo']); // ไม่มี PromptPay ID → ไม่แสดง
  });

  test('ยอดไม่ถึงขั้นต่ำ / ไม่มีรหัส / ตะกร้าว่าง', async () => {
    const { cart, checkout } = setup();
    await rejectsWith(checkout.quote(2, {}), 409, 'CART_EMPTY');
    await cart.add(2, { variantId: 1, quantity: 1 });
    await rejectsWith(checkout.quote(2, { promoCode: 'DEX500' }), 422, 'VALIDATION_ERROR', 'PROMO_MIN_ORDER');
    await rejectsWith(checkout.quote(2, { promoCode: 'NOPE' }), 422, 'VALIDATION_ERROR', 'PROMO_NOT_FOUND');
  });

  test('สิทธิ์วันเกิด: ใช้ได้เฉพาะในเดือนเกิด · ใช้ร่วมกับรหัสส่วนลดไม่ได้ (ตามค่าตั้ง)', async () => {
    const { cart, checkout } = setup();
    await cart.add(3, { variantId: 1, quantity: 1 });
    const q = await checkout.quote(3, { useBirthday: true });
    assert.equal(q.birthday.available, true);
    assert.equal(q.birthdayDiscount, 585); // 15% ของ 3,900
    await rejectsWith(checkout.quote(3, { useBirthday: true, promoCode: 'WELCOME10' }), 422, 'VALIDATION_ERROR', 'useBirthday');
    await cart.add(2, { variantId: 1, quantity: 1 });
    await rejectsWith(checkout.quote(2, { useBirthday: true }), 422, 'VALIDATION_ERROR', 'useBirthday');
  });

  test('birthdayInScope: วัน / สัปดาห์ (ข้ามปี) / เดือน', () => {
    const at = new Date('2026-12-30T05:00:00Z');
    assert.equal(birthdayInScope('2000-01-01', 'birth_week', at), true);
    assert.equal(birthdayInScope('2000-01-05', 'birth_week', at), false);
    assert.equal(birthdayInScope('2000-12-30', 'birth_day', at), true);
    assert.equal(birthdayInScope('2000-12-01', 'birth_month', at), true);
  });
});

describe('สร้างคำสั่งซื้อ', () => {
  test('กันสต็อก · บันทึกรายการ/การใช้โปร/การชำระเงิน/ประวัติ · ล้างตะกร้า · ใช้รหัสซ้ำไม่ได้', async () => {
    const { cart, checkout, one, addAddress, stock } = setup();
    const addressId = addAddress(2);
    await cart.add(2, { variantId: 1, quantity: 2 });
    const order = await checkout.placeOrder(2, { addressId, promoCode: 'WELCOME10', paymentMethod: 'bank_transfer' });
    assert.match(order.orderNumber, /^DX261116[A-Z0-9]{5}$/);
    assert.equal(order.status, 'pending_payment');
    assert.equal(order.total, 7800 - 500); // 10% = 780 แต่เพดาน 500
    assert.equal(order.paymentDueAt, '2026-11-17T10:00:00+07:00');
    assert.equal(order.items[0].quantity, 2);
    assert.equal(order.canSubmitSlip, true);
    assert.deepEqual(stock(1), { onHand: 4, reserved: 2 });
    assert.equal((await cart.lines(2)).length, 0);
    assert.equal(one('SELECT used_count FROM promotions WHERE id = 1').used_count, 1);
    assert.equal(one('SELECT is_demo FROM payments').is_demo, 0);
    assert.equal(one("SELECT COUNT(*) AS n FROM inventory_movements WHERE movement_type = 'reserve'").n, 1);
    await cart.add(2, { variantId: 2, quantity: 1 });
    await rejectsWith(checkout.quote(2, { promoCode: 'WELCOME10' }), 422, 'VALIDATION_ERROR', 'PROMO_USER_LIMIT');
  });

  test('ของชิ้นสุดท้าย: คนแรกได้ คนที่สองถูกปฏิเสธ (ไม่มีคำสั่งซื้อค้าง ไม่ติดลบ)', async () => {
    const { cart, checkout, one, addAddress, stock } = setup();
    const a2 = addAddress(2);
    const a3 = addAddress(3);
    await cart.add(2, { variantId: 3, quantity: 1 }); // คงเหลือ 1
    await cart.add(3, { variantId: 3, quantity: 1 });
    await checkout.placeOrder(2, { addressId: a2, paymentMethod: 'card_demo' });
    await rejectsWith(checkout.placeOrder(3, { addressId: a3, paymentMethod: 'card_demo' }), 409, 'CART_INVALID');
    assert.deepEqual(stock(3), { onHand: 1, reserved: 1 });
    assert.equal(one('SELECT COUNT(*) AS n FROM orders').n, 1);
  });

  test('inventory.reserve ล้มกลางทาง → rollback ทั้งก้อน', async () => {
    const { db, stock } = setup();
    await assert.rejects(db.withTransaction(async (tx) => {
      await inventory.reserve(tx, [{ variantId: 2, quantity: 1 }, { variantId: 3, quantity: 2 }], { refType: 'order', refId: 1 });
    }), (e) => e.code === 'OUT_OF_STOCK');
    assert.deepEqual(stock(2), { onHand: 7, reserved: 0 });
    assert.deepEqual(stock(3), { onHand: 1, reserved: 0 });
  });

  test('ช่องทางที่ปิดอยู่ / ที่อยู่ของคนอื่น → 422', async () => {
    const { cart, checkout, addAddress } = setup();
    const other = addAddress(3);
    await cart.add(2, { variantId: 1, quantity: 1 });
    await rejectsWith(checkout.placeOrder(2, { addressId: other, paymentMethod: 'card_demo' }), 422, 'VALIDATION_ERROR', 'addressId');
    await rejectsWith(checkout.placeOrder(2, { addressId: addAddress(2), paymentMethod: 'promptpay' }), 422, 'VALIDATION_ERROR', 'paymentMethod');
  });
});

describe('ชำระเงิน / ยกเลิก / หมดเวลา', () => {
  test('บัตรจำลอง → paid · ตัดสต็อกจริง · ยอดขาย · คะแนน + โบนัสวันเกิด', async () => {
    const { cart, checkout, one, addAddress, stock } = setup();
    await cart.add(3, { variantId: 1, quantity: 1 });
    const placed = await checkout.placeOrder(3, { addressId: addAddress(3), useBirthday: true, paymentMethod: 'card_demo' });
    assert.equal(placed.total, 3315);
    const paid = await checkout.payDemo(3, placed.orderNumber);
    assert.equal(paid.status, 'paid');
    assert.equal(paid.payment.isDemo, true);
    assert.equal(paid.pointsEarned, 132); // floor(3,315 / 25)
    assert.deepEqual(stock(1), { onHand: 3, reserved: 0 });
    assert.equal(one('SELECT sold_count FROM products WHERE id = 1').sold_count, 1);
    assert.deepEqual(one('SELECT points_balance AS b, lifetime_earned AS e FROM loyalty_accounts WHERE user_id = 3'), { b: 332, e: 332 });
    assert.equal(one("SELECT COUNT(*) AS n FROM birthday_claims WHERE user_id = 3").n, 2); // ส่วนลด + โบนัส
    await rejectsWith(checkout.payDemo(3, placed.orderNumber), 409, 'PAYMENT_METHOD');
    await rejectsWith(checkout.cancel(3, placed.orderNumber), 409, 'ORDER_STATE');
  });

  test('ยกเลิก → คืนสต็อก · คืนสิทธิ์รหัสส่วนลดและวันเกิด', async () => {
    const { cart, checkout, one, addAddress, stock } = setup();
    await cart.add(3, { variantId: 1, quantity: 1 });
    const o = await checkout.placeOrder(3, { addressId: addAddress(3), useBirthday: true, paymentMethod: 'bank_transfer' });
    const c = await checkout.cancel(3, o.orderNumber);
    assert.equal(c.status, 'cancelled');
    assert.deepEqual(stock(1), { onHand: 4, reserved: 0 });
    assert.equal(one('SELECT COUNT(*) AS n FROM birthday_claims').n, 0);
    await cart.add(3, { variantId: 1, quantity: 1 });
    assert.equal((await checkout.quote(3, { useBirthday: true })).birthday.available, true);
  });

  test('ยกเลิกแล้วรหัสส่วนลดใช้ได้อีก (is_reverted, used_count ลด)', async () => {
    const { cart, checkout, one, addAddress } = setup();
    await cart.add(2, { variantId: 1, quantity: 1 });
    const o = await checkout.placeOrder(2, { addressId: addAddress(2), promoCode: 'WELCOME10', paymentMethod: 'bank_transfer' });
    await checkout.cancel(2, o.orderNumber);
    assert.equal(one('SELECT used_count FROM promotions WHERE id = 1').used_count, 0);
    assert.equal(one('SELECT is_reverted FROM promotion_usages').is_reverted, 1);
    await cart.add(2, { variantId: 1, quantity: 1 });
    assert.equal((await checkout.quote(2, { promoCode: 'WELCOME10' })).promotionDiscount, 390);
  });

  test('แนบสลิป → รอตรวจสอบ · ยกเลิกเองไม่ได้ · ไม่ถูกยกเลิกอัตโนมัติ', async () => {
    const { cart, checkout, clock, one, addAddress } = setup();
    await cart.add(2, { variantId: 1, quantity: 1 });
    const o = await checkout.placeOrder(2, { addressId: addAddress(2), paymentMethod: 'bank_transfer' });
    const file = { filePath: 'payment_slip/2026/11/x.png', originalName: 'slip.png', mimeType: 'image/png', sizeBytes: 1234, width: 10, height: 10, checksum: 'a'.repeat(64) };
    const s = await checkout.submitSlip(2, o.orderNumber, { file, transferReference: 'REF1', transferredAt: '2026-11-16 10:05:00' });
    assert.equal(s.paymentStatus, 'pending_review');
    assert.equal(s.payment.status, 'submitted');
    assert.equal(s.payment.hasSlip, true);
    assert.equal(one("SELECT visibility FROM media_files WHERE context = 'payment_slip'").visibility, 'private');
    await rejectsWith(checkout.cancel(2, o.orderNumber), 409, 'ORDER_STATE');
    clock.now = new Date('2026-11-18T03:00:00Z');
    assert.equal(await checkout.expireOverdue(), 0);
  });

  test('เกินเวลาชำระ → ยกเลิกอัตโนมัติและคืนสต็อก', async () => {
    const { cart, checkout, clock, addAddress, stock } = setup();
    await cart.add(2, { variantId: 2, quantity: 3 });
    const o = await checkout.placeOrder(2, { addressId: addAddress(2), paymentMethod: 'bank_transfer' });
    clock.now = new Date('2026-11-17T02:59:00Z');
    assert.equal(await checkout.expireOverdue(), 0);
    clock.now = new Date('2026-11-17T03:00:01Z');
    const got = await checkout.getOrder(2, o.orderNumber);
    assert.equal(got.status, 'cancelled');
    assert.deepEqual(stock(2), { onHand: 7, reserved: 0 });
    await rejectsWith(checkout.payDemo(2, o.orderNumber), 409);
  });

  test('ดูคำสั่งซื้อของคนอื่นไม่ได้', async () => {
    const { cart, checkout, addAddress } = setup();
    await cart.add(2, { variantId: 1, quantity: 1 });
    const o = await checkout.placeOrder(2, { addressId: addAddress(2), paymentMethod: 'card_demo' });
    await rejectsWith(checkout.getOrder(3, o.orderNumber), 404, 'ORDER_NOT_FOUND');
    assert.equal((await checkout.listOrders(2)).length, 1);
    assert.equal((await checkout.listOrders(3)).length, 0);
  });
});

describe('จองลองที่ร้าน', () => {
  test('ช่วงเวลา: ตามเวลาทำการ · ต้องล่วงหน้า ≥ 3 ชม. · ไม่เกิน 14 วัน', async () => {
    const { bookings } = setup();
    const s = await bookings.slots();
    assert.equal(s.days[0].date, '2026-11-16');
    assert.equal(s.days[0].slots[0].time, '13:00'); // 10:00 + 3 ชม.
    assert.equal(s.days.at(-1).date, '2026-11-30');
    assert.deepEqual(dayStarts(cfgFrom({ 'store.business_hours': { sat: ['10:00', '12:30'] } }), '2026-11-21'), ['10:00', '11:00']);
  });

  test('จอง → กันสต็อก · ยกเลิก → คืน · จำกัดจำนวน/ช่วงเวลา', async () => {
    const { bookings, stock } = setup();
    const b = await bookings.create(2, { variantId: 2, quantity: 2, pickupDate: '2026-11-17', pickupTime: '15:00:00' });
    assert.match(b.bookingNumber, /^BK261116[A-Z0-9]{5}$/);
    assert.equal(b.status, 'pending');
    assert.deepEqual(stock(2), { onHand: 7, reserved: 2 });
    await rejectsWith(bookings.create(2, { variantId: 2, quantity: 3, pickupDate: '2026-11-17', pickupTime: '15:00' }), 422, 'VALIDATION_ERROR', 'quantity');
    await rejectsWith(bookings.create(2, { variantId: 2, pickupDate: '2026-11-16', pickupTime: '11:00' }), 422, 'VALIDATION_ERROR', 'pickupTime');
    await rejectsWith(bookings.create(2, { variantId: 2, pickupDate: '2026-12-15', pickupTime: '15:00' }), 422, 'VALIDATION_ERROR', 'pickupDate');
    await rejectsWith(bookings.create(2, { variantId: 2, pickupDate: '2026-11-17', pickupTime: '22:00' }), 422, 'VALIDATION_ERROR', 'pickupTime');
    await bookings.cancel(2, b.bookingNumber);
    assert.deepEqual(stock(2), { onHand: 7, reserved: 0 });
    await rejectsWith(bookings.cancel(2, b.bookingNumber), 409, 'BOOKING_STATE');
  });

  test('สมาชิกจองค้างได้ไม่เกิน 3 · เลยเวลานัด + 2 ชม. → expired คืนสต็อก', async () => {
    const { bookings, clock, stock } = setup();
    for (const v of [4, 5, 7]) await bookings.create(2, { variantId: v, pickupDate: '2026-11-17', pickupTime: '15:00' });
    await rejectsWith(bookings.create(2, { variantId: 8, pickupDate: '2026-11-17', pickupTime: '15:00' }), 409, 'BOOKING_LIMIT');
    clock.now = new Date('2026-11-17T10:00:00Z'); // 17:00 น. = นัด 15:00 + 2 ชม.
    assert.equal(await bookings.expireOverdue(), 3);
    assert.deepEqual(stock(4), { onHand: 4, reserved: 0 });
    assert.equal((await bookings.list(2))[0].status, 'expired');
  });
});

describe('แลกคะแนน', () => {
  test('คะแนนไม่พอ → 409 · พอ → หักคะแนน สร้างคูปองส่วนตัว ใช้ได้เฉพาะเจ้าของ ครั้งเดียว', async () => {
    const { engine, cart, checkout, rewards, one, addAddress } = setup();
    await assert.rejects(rewards.redeem(2, 1), (e) => e.code === 'POINTS_INSUFFICIENT');
    engine.db.exec('UPDATE loyalty_accounts SET points_balance = 600 WHERE user_id = 2');
    const r = await rewards.redeem(2, 1);
    assert.match(r.couponCode, /^RW[A-Z0-9]{8}$/);
    assert.equal(r.pointsBalance, 100);
    assert.equal(one("SELECT points FROM point_transactions WHERE type = 'redeem'").points, -500);
    const coupons = await rewards.coupons(2);
    assert.equal(coupons[0].code, r.couponCode);
    assert.equal(coupons[0].endsAt, '2026-12-16T10:00:00+07:00');

    await cart.add(3, { variantId: 1, quantity: 1 });
    await rejectsWith(checkout.quote(3, { promoCode: r.couponCode }), 422, 'VALIDATION_ERROR', 'PROMO_NOT_FOUND');
    await cart.add(2, { variantId: 1, quantity: 1 });
    const o = await checkout.placeOrder(2, { addressId: addAddress(2), promoCode: r.couponCode, paymentMethod: 'card_demo' });
    assert.equal(o.promotionDiscount, 300);
    assert.equal((await rewards.coupons(2)).length, 0);
    const cat = await rewards.catalog(2);
    assert.equal(cat.points, 100);
    assert.equal(cat.rewards.find((x) => x.id === 1).canRedeem, false);
  });

  test('ประวัติการแลก: ใหม่สุดก่อน · คูปองออกทันที (fulfilled + รหัส) · ของจริงรอร้าน (pending) · เห็นเฉพาะของตัวเอง', async () => {
    const { engine, clock, rewards } = setup();
    assert.deepEqual(await rewards.redemptions(2), []);
    engine.db.exec('UPDATE loyalty_accounts SET points_balance = 2000 WHERE user_id = 2');
    const coupon = await rewards.redeem(2, 1);
    clock.now = new Date('2026-11-16T04:00:00Z');
    const item = await rewards.redeem(2, 3);
    const list = await rewards.redemptions(2);
    assert.deepEqual(list.map((x) => [x.code, x.type, x.status, x.pointsSpent]), [
      [item.redemptionCode, 'item', 'pending', 800],
      [coupon.redemptionCode, 'coupon', 'fulfilled', 500],
    ]);
    assert.equal(list[1].couponCode, coupon.couponCode);
    assert.equal(list[0].couponCode, null);
    assert.equal(list[0].createdAt, '2026-11-16T11:00:00+07:00');
    assert.deepEqual(await rewards.redemptions(3), []);
  });

  test('สถานะสิทธิ์วันเกิด', async () => {
    const { rewards } = setup();
    assert.equal((await rewards.birthday(3)).state, 'in_window');
    assert.equal((await rewards.birthday(2)).state, 'outside_window');
    assert.equal((await rewards.birthday(1)).state, 'no_birth_date');
  });
});
