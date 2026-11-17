'use strict';

/**
 * tests/unit/admin-marketing.test.js — สมาชิก · โปรโมชั่น · คะแนน · วันเกิด · ของรางวัล · รายการแลก · ข้อความ (Phase 8.5)
 * ฐานข้อมูลจริงของโปรเจกต์บน node:sqlite · ตรวจว่าค่าที่ผู้ดูแลตั้ง "มีผลจริง" กับ checkout / rewards / contact ของฝั่งสมาชิก
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createSqliteDb } = require('../helpers-sqlite');
const { createSettings } = require('../../server/services/settings.service');
const { createCartService } = require('../../server/services/cart.service');
const { createCheckoutService } = require('../../server/services/checkout.service');
const { createRewardsService } = require('../../server/services/rewards.service');
const { createContactService } = require('../../server/services/contact.service');
const { createAudit } = require('../../server/services/admin/audit');
const { createAdminMembersService } = require('../../server/services/admin/members.service');
const { createAdminMarketingService } = require('../../server/services/admin/marketing.service');
const { createAdminInboxService } = require('../../server/services/admin/inbox.service');
const V = require('../../server/validators/admin');

const ADMIN = { adminId: 1, ip: '127.0.0.1' };
const now = () => new Date('2026-11-16T03:00:00Z'); // 10:00 เวลาร้าน

function setup() {
  const { engine, db } = createSqliteDb({ demo: false });
  const removed = [];
  const audit = createAudit({ now });
  const settings = createSettings(db);
  const cart = createCartService({ db, settings });
  const checkout = createCheckoutService({ db, settings, cart, now });
  const rewards = createRewardsService({ db, now });
  const members = createAdminMembersService({ db, audit, now });
  const marketing = createAdminMarketingService({ db, audit, removeFile: async (p) => { removed.push(p); }, now });
  const inbox = createAdminInboxService({ db, audit, now });
  const contacts = createContactService({ db, now });
  const one = (sql, ...p) => ({ ...engine.one(sql, ...p) });
  return { engine, db, cart, checkout, rewards, members, marketing, inbox, contacts, one, removed };
}
const rejects = (p, status, code, field) => assert.rejects(p, (e) => {
  assert.equal(e.statusCode, status, e.message);
  if (code) assert.equal(e.code, code);
  if (field) assert.ok((e.details || []).some((d) => d.field === field), JSON.stringify(e.details));
  return true;
});

describe('สมาชิก', () => {
  test('รายการ/ค้นหา · ระงับ = token_version + 1 · ระงับผู้ดูแลไม่ได้ · เปิดคืน', async () => {
    const { members, one } = setup();
    const list = await members.list({ q: 'member@' });
    assert.deepEqual(list.items.map((m) => m.email), ['member@dexsin.local']);
    assert.equal((await members.list({})).items.every((m) => m.role === 'member'), true);
    const tv = one('SELECT token_version AS n FROM users WHERE id = 2').n;
    await rejects(members.setStatus(2, { status: 'suspended' }, ADMIN), 422);
    let d = await members.setStatus(2, { status: 'suspended', reason: 'สงสัยใช้บัตรผิดปกติ' }, ADMIN);
    assert.equal(d.member.status, 'suspended');
    assert.equal(one('SELECT token_version AS n FROM users WHERE id = 2').n, tv + 1);
    await rejects(members.setStatus(2, { status: 'suspended', reason: 'ซ้ำ' }, ADMIN), 409, 'MEMBER_STATE');
    await rejects(members.setStatus(1, { status: 'suspended', reason: 'ทดสอบ' }, ADMIN), 403, 'ADMIN_PROTECTED');
    d = await members.setStatus(2, { status: 'active', reason: 'ตรวจสอบแล้ว' }, ADMIN);
    assert.equal(d.member.status, 'active');
  });

  test('ปรับคะแนน ±: ledger type adjust · หักเกินคงเหลือไม่ได้ · ผู้ทำ = ผู้ดูแล', async () => {
    const { members, one } = setup();
    const before = (await members.detail(2)).loyalty.balance;
    let d = await members.adjustPoints(2, { points: 150, reason: 'ชดเชยสินค้าส่งช้า' }, ADMIN);
    assert.equal(d.loyalty.balance, before + 150);
    assert.deepEqual([d.pointHistory[0].type, d.pointHistory[0].points, d.pointHistory[0].by], ['adjust', 150, 'Dexsin Admin']);
    await rejects(members.adjustPoints(2, { points: -(before + 151), reason: 'หักเกิน' }, ADMIN), 409, 'POINTS_INSUFFICIENT', 'points');
    d = await members.adjustPoints(2, { points: -50, reason: 'แก้คะแนนที่ให้ผิด' }, ADMIN);
    assert.equal(d.loyalty.balance, before + 100);
    assert.equal(one("SELECT COUNT(*) AS n FROM point_transactions WHERE user_id = 2 AND type = 'adjust' AND created_by = 1").n, 2);
    await rejects(members.adjustPoints(1, { points: 10, reason: 'ผู้ดูแล' }, ADMIN), 409);
  });
});

describe('โปรโมชั่น', () => {
  const base = {
    name: 'Nike Week', description: null, code: 'NIKE20', discountType: 'percent', discountValue: 20, maxDiscount: 2000, minOrder: 0,
    appliesTo: 'targets', categoryIds: [], brandIds: [1], productIds: [], startsAt: '2026-11-01 00:00:00', endsAt: '2026-12-31 23:59:00',
    usageLimitTotal: 10, usageLimitPerUser: 1, showOnHomepage: true, isActive: true,
  };

  test('สร้าง (เฉพาะแบรนด์) → checkout ใช้ได้กับสินค้า Nike เท่านั้น · รหัสซ้ำ 409 · ตรวจข้ามช่อง', async () => {
    const { marketing, cart, checkout } = setup();
    assert.deepEqual(V.crossCheckPromotion({ ...base, discountValue: 120 }).map((e) => e.field), ['discountValue']);
    assert.deepEqual(V.crossCheckPromotion({ ...base, brandIds: [] }).map((e) => e.field), ['appliesTo']);
    assert.deepEqual(V.crossCheckPromotion({ ...base, endsAt: '2026-10-01 00:00:00' }).map((e) => e.field), ['endsAt']);
    const out = await marketing.createPromotion(base, ADMIN);
    assert.deepEqual([out.promotion.state, out.promotion.brandIds], ['live', [1]]);
    await rejects(marketing.createPromotion({ ...base, code: 'WELCOME10' }, ADMIN), 409, 'CODE_TAKEN', 'code');
    await rejects(marketing.createPromotion({ ...base, code: 'X1', brandIds: [999] }, ADMIN), 422, 'VALIDATION_ERROR', 'brandIds');

    await cart.add(2, { variantId: 1, quantity: 1 }); // AF1 (Nike) 3,900
    const q = await checkout.quote(2, { promoCode: 'nike20' });
    assert.equal(q.promotionDiscount, 780);
    // เปลี่ยนเป็นเฉพาะแบรนด์อื่น → ใช้ไม่ได้กับตะกร้านี้
    await marketing.updatePromotion(out.promotion.id, { ...base, brandIds: [2] }, ADMIN);
    await rejects(checkout.quote(2, { promoCode: 'NIKE20' }), 422);
    // ปิดใช้งาน → ไม่พบรหัส
    await marketing.updatePromotion(out.promotion.id, { ...base, isActive: false }, ADMIN);
    await rejects(checkout.quote(2, { promoCode: 'NIKE20' }), 422);
  });

  test('สถานะ (live/scheduled/ended/inactive/deleted) · ลบ: ไม่เคยใช้ = ลบจริง, เคยใช้ = soft delete · จำกัดสิทธิ์ต้อง ≥ ที่ใช้แล้ว', async () => {
    const { engine, marketing } = setup();
    const a = (await marketing.createPromotion({ ...base, code: 'SOON', startsAt: '2026-12-01 00:00:00' }, ADMIN)).promotion;
    const b = (await marketing.createPromotion({ ...base, code: 'OLD', startsAt: '2026-01-01 00:00:00', endsAt: '2026-02-01 00:00:00' }, ADMIN)).promotion;
    assert.deepEqual([a.state, b.state], ['scheduled', 'ended']);
    assert.ok((await marketing.promotions({ state: 'scheduled' })).items.some((p) => p.code === 'SOON'));
    assert.ok((await marketing.promotions({ state: 'live' })).items.every((p) => p.state === 'live'));
    assert.equal((await marketing.removePromotion(a.id, ADMIN)).soft, false);
    await rejects(marketing.promotion(a.id), 404);
    engine.db.exec(`UPDATE promotions SET used_count = 3 WHERE id = ${b.id}`);
    await rejects(marketing.updatePromotion(b.id, { ...base, code: 'OLD', usageLimitTotal: 2 }, ADMIN), 422, 'VALIDATION_ERROR', 'usageLimitTotal');
    assert.equal((await marketing.removePromotion(b.id, ADMIN)).soft, true);
    assert.equal((await marketing.promotion(b.id)).promotion.state, 'deleted');
    assert.ok((await marketing.promotions({ state: 'deleted' })).items.some((p) => p.id === b.id));
    assert.ok(!(await marketing.promotions({})).items.some((p) => p.id === b.id));
  });

  test('รูปโปรโมชั่น: เปลี่ยนรูป (ลบไฟล์เก่า) · ลบรูป · หน้าแรกเห็นรูป', async () => {
    const { db, marketing, removed } = setup();
    const { createCatalogService } = require('../../server/services/catalog.service');
    const catalog = createCatalogService({ query: (sql, p) => db.query(sql, p), now });
    const f = (n) => ({ filePath: `promotion/2026/11/p${n}.webp`, originalName: 'p.webp', mimeType: 'image/webp', sizeBytes: 100 });
    let d = await marketing.setPromotionImage(1, f(1), ADMIN);
    assert.equal(d.promotion.image.url, '/uploads/promotion/2026/11/p1.webp');
    assert.equal((await catalog.home()).promotions.find((p) => p.id === 1).banner.url, '/uploads/promotion/2026/11/p1.webp');
    d = await marketing.setPromotionImage(1, f(2), ADMIN);
    assert.deepEqual(removed, ['promotion/2026/11/p1.webp']);
    d = await marketing.removePromotionImage(1, ADMIN);
    assert.equal(d.promotion.image, null);
    assert.deepEqual(removed, ['promotion/2026/11/p1.webp', 'promotion/2026/11/p2.webp']);
  });
});

describe('คะแนน / วันเกิด / ของรางวัล / รายการแลก', () => {
  test('เงื่อนไขคะแนนใหม่ที่เปิดอยู่ถูกใช้ (id ล่าสุด) → markPaid ให้คะแนนตามเงื่อนไขใหม่', async () => {
    const { engine, db, marketing, cart, checkout, one } = setup();
    let rules = await marketing.saveRule(null, { name: 'Double Points', amountPerPoint: 10, multiplier: 2, minOrderAmount: 0, pointsExpiryDays: null, isActive: true }, ADMIN);
    assert.deepEqual(rules.filter((r) => r.inUse).map((r) => r.name), ['Double Points']);
    const addr = Number(engine.db.prepare(`INSERT INTO addresses (user_id, recipient_name, phone, address_line1, subdistrict, district, province, postal_code, is_default)
      VALUES (2, 'ผู้รับ', '0812345678', '1 ถนน', 'ลุมพินี', 'ปทุมวัน', 'กรุงเทพมหานคร', '10330', 1)`).run().lastInsertRowid);
    await cart.add(2, { variantId: 1, quantity: 1 });
    const o = await checkout.placeOrder(2, { addressId: addr, paymentMethod: 'card_demo' });
    await db.withTransaction(async (tx) => checkout.markPaid(tx, Number(one('SELECT id FROM orders WHERE order_number = ?', o.orderNumber).id), { by: 1 }));
    assert.equal(one('SELECT points_earned AS n FROM orders WHERE order_number = ?', o.orderNumber).n, Math.floor(3900 / 10) * 2);
    rules = await marketing.saveRule(rules[0].id, { name: 'Double Points', amountPerPoint: 10, multiplier: 2, isActive: false }, ADMIN);
    assert.deepEqual(rules.filter((r) => r.inUse).map((r) => r.name), ['Standard Earn Rate']);
  });

  test('สิทธิ์วันเกิด: แก้แล้วสมาชิกเห็นทันที', async () => {
    const { marketing, rewards } = setup();
    const list = await marketing.saveBirthday(1, { name: 'Birthday Week Treat', validScope: 'birth_week', discountType: 'fixed', discountValue: 300, minOrderAmount: 0, bonusPoints: 50, isActive: true }, ADMIN);
    assert.deepEqual([list[0].name, list[0].discountValue, list[0].maxDiscount, list[0].inUse], ['Birthday Week Treat', 300, null, true]);
    const b = await rewards.birthday(3);
    assert.deepEqual([b.privilege.name, b.privilege.scope, b.privilege.bonusPoints], ['Birthday Week Treat', 'birth_week', 50]);
    assert.deepEqual(V.crossCheckBirthday({ discountType: null, bonusPoints: 0 }).map((e) => e.field), ['bonusPoints']);
  });

  test('ของรางวัลแบบของจริง: แลก → อนุมัติ → ส่งมอบ · อีกรายการยกเลิก → คืนคะแนน + คืนจำนวน · คูปองยกเลิกไม่ได้ · ลบได้เฉพาะที่ไม่เคยแลก', async () => {
    const { engine, marketing, rewards, one } = setup();
    engine.db.exec('UPDATE loyalty_accounts SET points_balance = 5000 WHERE user_id = 2');
    let list = await marketing.saveReward(null, { name: 'ถุงผ้า Dexsin', rewardType: 'item', pointsRequired: 300, stockQuantity: 5, perUserLimit: null, isActive: true }, ADMIN);
    const item = list.find((r) => r.name === 'ถุงผ้า Dexsin');
    assert.deepEqual(V.crossCheckReward({ rewardType: 'coupon' }).map((e) => e.field), ['couponDiscountType', 'couponDiscountValue', 'couponValidDays']);

    const r1 = await rewards.redeem(2, item.id);
    const r2 = await rewards.redeem(2, item.id);
    const c1 = await rewards.redeem(2, 1);
    const rows = (await marketing.redemptions({})).items;
    const byCode = (code) => rows.find((x) => x.code === code);
    assert.deepEqual(byCode(r1.redemptionCode).allowed, { approve: true, fulfill: true, cancel: true });
    assert.deepEqual(byCode(c1.redemptionCode).allowed, { approve: false, fulfill: false, cancel: false });

    let x = await marketing.redemptionAction(byCode(r1.redemptionCode).id, { action: 'approve' }, ADMIN);
    assert.equal(x.status, 'approved');
    x = await marketing.redemptionAction(x.id, { action: 'fulfill', note: 'ลูกค้ารับที่ร้าน' }, ADMIN);
    assert.deepEqual([x.status, x.handledBy, x.fulfilledAt], ['fulfilled', 'Dexsin Admin', '2026-11-16T10:00:00+07:00']);
    await rejects(marketing.redemptionAction(x.id, { action: 'cancel', note: 'ทดสอบ' }, ADMIN), 409, 'REDEMPTION_STATE');

    const bal = one('SELECT points_balance AS n FROM loyalty_accounts WHERE user_id = 2').n;
    const stock = one('SELECT stock_quantity AS n FROM rewards WHERE id = ?', item.id).n;
    await rejects(marketing.redemptionAction(byCode(r2.redemptionCode).id, { action: 'cancel' }, ADMIN), 422);
    x = await marketing.redemptionAction(byCode(r2.redemptionCode).id, { action: 'cancel', note: 'ของหมดสต็อกจริง' }, ADMIN);
    assert.equal(x.status, 'cancelled');
    assert.equal(one('SELECT points_balance AS n FROM loyalty_accounts WHERE user_id = 2').n, bal + 300);
    assert.equal(one('SELECT stock_quantity AS n FROM rewards WHERE id = ?', item.id).n, stock + 1);
    assert.equal(one("SELECT points AS n FROM point_transactions WHERE type = 'reversal' AND user_id = 2").n, 300);
    await rejects(marketing.redemptionAction(byCode(c1.redemptionCode).id, { action: 'cancel', note: 'คูปอง' }, ADMIN), 409);
    const mine = await rewards.redemptions(2);
    assert.equal(mine.find((m) => m.code === r2.redemptionCode).status, 'cancelled');

    await rejects(marketing.removeReward(item.id, ADMIN), 409, 'IN_USE');
    list = await marketing.saveReward(null, { name: 'ลบได้', rewardType: 'coupon', pointsRequired: 100, couponDiscountType: 'fixed', couponDiscountValue: 50, couponValidDays: 7 }, ADMIN);
    list = await marketing.removeReward(list.find((r) => r.name === 'ลบได้').id, ADMIN);
    assert.ok(!list.some((r) => r.name === 'ลบได้'));
  });
});

describe('ข้อความติดต่อ', () => {
  test('ใหม่มาก่อน · นับตามสถานะ · "ตอบกลับแล้ว" ต้องมีบันทึกคำตอบ · บันทึกผู้ตอบ/เวลา', async () => {
    const { inbox, contacts } = setup();
    const t = await contacts.submit({ name: 'ลูกค้า', email: 'c@example.com', topic: 'product', subject: 'ไซซ์ 44', message: 'มีไซซ์ 44 ไหมครับ' });
    let l = await inbox.list({});
    assert.equal(l.items[0].ticketNumber, t.ticketNumber);
    assert.equal(l.counts.new, 1);
    const id = l.items[0].id;
    await rejects(inbox.update(id, { status: 'replied' }, ADMIN), 422, 'VALIDATION_ERROR', 'adminReply');
    let c = await inbox.update(id, { status: 'in_progress' }, ADMIN);
    assert.deepEqual([c.status, c.repliedBy], ['in_progress', null]);
    c = await inbox.update(id, { status: 'replied', adminReply: 'โทรแจ้งลูกค้าแล้วว่ามีของ' }, ADMIN);
    assert.deepEqual([c.status, c.adminReply, c.repliedBy, c.repliedAt], ['replied', 'โทรแจ้งลูกค้าแล้วว่ามีของ', 'Dexsin Admin', '2026-11-16T10:00:00+07:00']);
    c = await inbox.update(id, { status: 'closed' }, ADMIN);
    assert.equal(c.adminReply, 'โทรแจ้งลูกค้าแล้วว่ามีของ');
    l = await inbox.list({ status: 'closed', q: t.ticketNumber.toLowerCase() });
    assert.equal(l.meta.total, 1);
  });
});
