'use strict';

/**
 * tests/unit/phase11.test.js — Phase 11: อีเมล (11.1) · คืนเงินคำสั่งซื้อที่ชำระแล้ว (11.2) · คะแนนหมดอายุ (11.3) · จัดการผู้ดูแล (11.4)
 * ฐานข้อมูลจริงของโปรเจกต์บน node:sqlite · นาฬิกาคงที่ 2026-11-16 10:00 (+07:00) · สมาชิก id 2 · ผู้ดูแล id 1
 * อีเมลใช้ transport ปลอม (เก็บข้อความไว้ตรวจ) — ไม่มีการส่งจริง
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createSqliteDb } = require('../helpers-sqlite');
const { createSettings } = require('../../server/services/settings.service');
const { createCartService } = require('../../server/services/cart.service');
const { createCheckoutService } = require('../../server/services/checkout.service');
const { createRewardsService } = require('../../server/services/rewards.service');
const { createAccountService } = require('../../server/services/account.service');
const { createAudit } = require('../../server/services/admin/audit');
const { createAdminOrdersService } = require('../../server/services/admin/orders.service');
const { createAdminAdminsService } = require('../../server/services/admin/admins.service');
const { createPointsExpiryService } = require('../../server/services/points-expiry.service');
const { createMailer } = require('../../server/services/mailer');
const { createNotifier } = require('../../server/services/notifier');
const T = require('../../server/services/mail-templates');

const ADMIN = { adminId: 1, ip: '127.0.0.1' };
const SLIP = { filePath: 'payment_slip/2026/11/p11.png', originalName: 'slip.png', mimeType: 'image/png', sizeBytes: 1200, checksum: 'x' };

function setup() {
  const clock = { now: new Date('2026-11-16T03:00:00Z') };
  const now = () => clock.now;
  const { engine, db } = createSqliteDb({ demo: false });
  const settings = createSettings(db);
  const cart = createCartService({ db, settings });
  const checkout = createCheckoutService({ db, settings, cart, now });
  const audit = createAudit({ now });
  const admin = createAdminOrdersService({ db, checkout, audit, settings, now });
  const one = (sql, ...p) => ({ ...engine.one(sql, ...p) });
  const addressId = Number(engine.db.prepare(
    `INSERT INTO addresses (user_id, recipient_name, phone, address_line1, subdistrict, district, province, postal_code, is_default)
     VALUES (2, 'ผู้รับ ทดสอบ', '0812345678', '99/1 ถนนทดสอบ', 'ลุมพินี', 'ปทุมวัน', 'กรุงเทพมหานคร', '10330', 1)`,
  ).run().lastInsertRowid);
  let seq = 0;
  /** คำสั่งซื้อที่ชำระแล้ว (แนบสลิป → ผู้ดูแลอนุมัติ) */
  async function paidOrder({ qty = 1, promoCode } = {}) {
    await cart.add(2, { variantId: 1, quantity: qty });
    const o = await checkout.placeOrder(2, { addressId, paymentMethod: 'bank_transfer', ...(promoCode ? { promoCode } : {}) });
    seq += 1;
    await checkout.submitSlip(2, o.orderNumber, { file: { ...SLIP, filePath: `payment_slip/2026/11/p11-${seq}.png` }, transferredAt: '2026-11-16 09:30:00' });
    await admin.approve(o.orderNumber, ADMIN);
    return o.orderNumber;
  }
  return { engine, db, clock, now, settings, cart, checkout, audit, admin, one, paidOrder };
}

const rejects = (p, status, code) => assert.rejects(p, (e) => {
  assert.equal(e.statusCode, status, e.message);
  if (code) assert.equal(e.code, code);
  return true;
});

describe('npm run db:check (integrity) กับธุรกรรมจริง', () => {
  const { INTEGRITY_CHECKS } = require('../../scripts/lib/integrity-checks');
  const failing = (engine) => INTEGRITY_CHECKS.filter((c) => engine.q(c.sql).length).map((c) => c.name);

  test('ข้อมูล demo ผ่านทุกข้อ', () => {
    assert.deepEqual(failing(createSqliteDb({ demo: true }).engine), []);
  });

  // เดิมสูตร reserved = reserve − release ไม่นับ sale → สั่งซื้อ + อนุมัติจริงครั้งแรกฟ้องผิด (พบบน XAMPP 19 พ.ย. 2026)
  test('สั่งซื้อ → แนบสลิป → อนุมัติ (ตัดสต็อก) → คืนเงิน: ผ่านทุกข้อทุกขั้น', async () => {
    const { engine, paidOrder, admin } = setup();
    const no = await paidOrder({ qty: 2 });
    assert.deepEqual(failing(engine), [], 'หลังอนุมัติ');
    await admin.refund(no, { reason: 'ทดสอบคืนเงิน', restock: true }, ADMIN);
    assert.deepEqual(failing(engine), [], 'หลังคืนเงิน');
  });
});
const stock = (one) => one('SELECT quantity_on_hand AS onHand, quantity_reserved AS reserved FROM inventory WHERE variant_id = 1');
const balance = (one, uid = 2) => one('SELECT points_balance AS n FROM loyalty_accounts WHERE user_id = ?', uid).n;

// ============================================================ 11.1 อีเมล
describe('11.1 อีเมล', () => {
  const fakeTransport = () => {
    const sent = [];
    return { sent, sendMail: async (m) => { sent.push(m); return { messageId: `<m${sent.length}@test>` }; } };
  };

  test('template: ค่าจากข้อมูลถูก escape · มีทั้ง text และ html · ลิงก์ปุ่มเป็น URL เต็ม', () => {
    const m = T.orderMail('shipped', {
      store: { name: 'Dexsin <Shop>', phone: '02-000-0000' }, name: '<img src=x onerror=alert(1)>', orderNumber: 'DX1',
      url: 'https://shop.example/order?no=DX1', carrier: 'Kerry "Express"', trackingNumber: 'TH123',
      items: [{ name: 'Air <b>', color: 'ดำ', size: '42', quantity: 1, lineTotal: 3900 }], totals: { subtotal: 3900, discount: 0, shipping: 0, total: 3900 },
    });
    assert.ok(!m.html.includes('<img src=x'), 'ชื่อลูกค้าต้องถูก escape');
    assert.ok(m.html.includes('&lt;img src=x'));
    assert.ok(m.html.includes('Kerry &quot;Express&quot;'));
    assert.ok(m.html.includes('href="https://shop.example/order?no=DX1"'));
    assert.ok(m.text.includes('เลขพัสดุ: TH123') && m.text.includes('https://shop.example/order?no=DX1'));
    assert.match(m.subject, /^\[Dexsin <Shop>\] จัดส่งแล้ว DX1$/);
    assert.ok(!/<script/i.test(m.html));
    for (const ev of ['placed', 'paid', 'slip_rejected', 'cancelled', 'refunded']) {
      const x = T.orderMail(ev, { store: {}, name: 'ก', orderNumber: 'DX2', url: 'http://x', items: [], totals: { total: 100 }, reason: 'r', paymentDue: 'พรุ่งนี้' });
      assert.ok(x.subject.includes('DX2') && x.text && x.html, ev);
    }
    assert.ok(T.orderMail('placed', { store: {}, name: 'ก', orderNumber: 'D', url: 'u', items: [], totals: {}, method: 'promptpay', paymentDue: 'x', demoMode: true }).text.includes('ห้ามโอนเงินจริง'));
  });

  test('mailer: ยังไม่ตั้งค่า → dev แสดงลิงก์ใน console · production ไม่แสดงลิงก์ · ตั้งค่าแล้วส่งผ่าน transport · ส่งล้มไม่ throw', async () => {
    const logs = [];
    const dev = createMailer({ isProduction: false, log: (s) => logs.push(s), warn: (s) => logs.push(s) });
    assert.equal(dev.configured, false);
    assert.deepEqual(await dev.sendPasswordReset({ to: 'a@b.co', name: 'ก', link: 'http://x/reset?token=abc', expiresInMinutes: 30 }), { delivered: false, channel: 'console' });
    assert.ok(logs.at(-1).includes('token=abc'));
    const prodLogs = [];
    const prod = createMailer({ isProduction: true, log: (s) => prodLogs.push(s), warn: (s) => prodLogs.push(s) });
    assert.equal((await prod.sendPasswordReset({ to: 'a@b.co', name: 'ก', link: 'http://x/reset?token=SECRET', expiresInMinutes: 30 })).channel, 'none');
    assert.ok(!prodLogs.join('\n').includes('SECRET'), 'production ห้ามพิมพ์ลิงก์รีเซ็ตลง log');

    const t = fakeTransport();
    const real = createMailer({ isProduction: true, transport: t, from: 'Dexsin <no-reply@shop.example>', replyTo: 'help@shop.example' });
    assert.equal(real.configured, true);
    const r = await real.sendPasswordReset({ to: 'm@x.co', name: 'สมาชิก', link: 'https://shop.example/reset-password?token=t1', expiresInMinutes: 30 });
    assert.deepEqual([r.delivered, r.channel], [true, 'smtp']);
    assert.equal(t.sent[0].to, 'm@x.co');
    assert.equal(t.sent[0].from, 'Dexsin <no-reply@shop.example>');
    assert.equal(t.sent[0].replyTo, 'help@shop.example');
    assert.ok(t.sent[0].html.includes('token=t1') && t.sent[0].text.includes('token=t1'));

    const broken = createMailer({ transport: { sendMail: async () => { throw new Error('ECONNREFUSED'); } }, from: 'a@b.co', warn: () => {} });
    assert.deepEqual(await broken.send({ to: 'x@y.co', subject: 's', text: 't', html: 'h' }), { delivered: false, channel: 'smtp', error: 'ECONNREFUSED' });
  });

  test('notifier: อีเมลคำสั่งซื้อจากข้อมูลจริง · ไม่ใส่ข้อมูลร้านที่ยังเป็น [ตั้งค่า…] · ยังไม่ตั้งค่า = ไม่อ่าน DB', async () => {
    const { engine, db, settings, paidOrder } = setup();
    engine.db.prepare("UPDATE store_settings SET setting_value = '[ตั้งค่าเบอร์โทร]' WHERE setting_key = 'store.phone'").run();
    engine.db.prepare("UPDATE store_settings SET setting_value = 'LINE_SHOP' WHERE setting_key = 'store.line_id'").run();
    const no = await paidOrder();
    const t = fakeTransport();
    const notifier = createNotifier({ db, settings, appUrl: 'https://shop.example/', mailer: createMailer({ transport: t, from: 'shop@shop.example' }) });
    const r = await notifier.order(no, 'paid');
    assert.equal(r.delivered, true);
    const m = t.sent[0];
    assert.equal(m.to, 'member@dexsin.local');
    assert.ok(m.subject.includes(no));
    assert.ok(m.text.includes(`https://shop.example/order?no=${no}`));
    assert.ok(m.text.includes('คะแนนสะสม'));
    assert.ok(m.text.includes('LINE LINE_SHOP'));
    assert.ok(!m.text.includes('[ตั้งค่า'), 'ห้ามส่งข้อความตัวอย่างถึงลูกค้า');
    assert.equal((await notifier.order('DX000000NONE', 'paid')).error, 'ORDER_NOT_FOUND');

    let touched = false;
    const off = createNotifier({ db: { queryOne: async () => { touched = true; } }, settings, appUrl: 'x', mailer: createMailer({}) });
    assert.deepEqual(await off.order(no, 'paid'), { delivered: false, channel: 'none' });
    assert.equal(touched, false);
    assert.equal(off.configured, false);
  });

  test('notifier: คำตอบข้อความติดต่อ — ต้องมีคำตอบก่อน · ส่งถึงอีเมลผู้ส่ง', async () => {
    const { engine, db, settings } = setup();
    const id = Number(engine.db.prepare(
      `INSERT INTO contacts (ticket_number, name, email, topic, subject, message, status) VALUES ('CT-1', 'ลูกค้า', 'guest@x.co', 'general', 'ถามไซซ์', 'มีเบอร์ 44 ไหม', 'new')`).run().lastInsertRowid);
    const t = fakeTransport();
    const notifier = createNotifier({ db, settings, appUrl: 'https://shop.example', mailer: createMailer({ transport: t, from: 'shop@shop.example' }) });
    assert.equal((await notifier.contactReply(id)).error, 'NO_REPLY');
    engine.db.prepare("UPDATE contacts SET admin_reply = 'มีครับ' WHERE id = ?").run(id);
    assert.equal((await notifier.contactReply(id)).delivered, true);
    assert.equal(t.sent[0].to, 'guest@x.co');
    assert.ok(t.sent[0].subject.includes('CT-1') && t.sent[0].text.includes('มีครับ') && t.sent[0].text.includes('มีเบอร์ 44 ไหม'));
  });
});

// ============================================================ 11.2 คืนเงิน
describe('11.2 คืนเงินคำสั่งซื้อที่ชำระแล้ว', () => {
  test('ยังไม่ส่ง → คืนสต็อกเสมอ · sold_count ลด · หักคะแนนคืน · คืนสิทธิ์โค้ด · payment refunded · ไทม์ไลน์ · บันทึกการทำงาน', async () => {
    const { engine, admin, one, paidOrder } = setup();
    const before = stock(one);
    const sold = one('SELECT sold_count AS n FROM products WHERE id = (SELECT product_id FROM product_variants WHERE id = 1)').n;
    const no = await paidOrder({ promoCode: 'WELCOME10' });
    let d = await admin.detail(no);
    assert.deepEqual([d.allowed.refund, d.allowed.restockChoice], [true, false]);
    const earned = d.totals.pointsEarned;
    assert.ok(earned > 0);
    assert.equal(balance(one), earned);
    assert.equal(stock(one).onHand, before.onHand - 1);

    await rejects(admin.refund(no, { reason: 'x' }, ADMIN), 422);
    d = await admin.refund(no, { reason: 'ลูกค้าเปลี่ยนใจ', restock: false }, ADMIN);
    assert.deepEqual([d.status, d.paymentStatus], ['refunded', 'refunded']);
    assert.deepEqual(d.refund, { amount: d.totals.total, restocked: true, pointsReversed: earned, pointsShortfall: 0 });
    assert.deepEqual(stock(one), before, 'ของยังอยู่ที่ร้าน → คืนเข้าสต็อกแม้ไม่ได้ติ๊ก');
    assert.equal(one('SELECT sold_count AS n FROM products WHERE id = (SELECT product_id FROM product_variants WHERE id = 1)').n, sold);
    assert.equal(balance(one), 0);
    assert.equal(one("SELECT points AS n FROM point_transactions WHERE user_id = 2 AND type = 'reversal'").n, -earned);
    assert.equal(one("SELECT movement_type AS t, quantity_change AS c FROM inventory_movements WHERE variant_id = 1 ORDER BY id DESC LIMIT 1").t, 'return');
    assert.equal(d.payments[0].status, 'refunded');
    assert.equal(one('SELECT is_reverted AS n FROM promotion_usages WHERE promotion_id = 1').n, 1);
    assert.equal(one('SELECT used_count AS n FROM promotions WHERE id = 1').n, 0);
    assert.ok(d.timeline.at(-1).to === 'refunded' && d.timeline.at(-1).note.includes('ลูกค้าเปลี่ยนใจ'));
    assert.deepEqual([d.allowed.refund, d.allowed.next], [false, []]);
    const log = engine.db.prepare("SELECT details FROM admin_activity_logs WHERE action = 'order.refund'").get();
    assert.equal(JSON.parse(log.details).orderNumber, no);
    await rejects(admin.refund(no, { reason: 'ซ้ำอีกครั้ง' }, ADMIN), 409, 'ORDER_STATE');
  });

  test('ส่งแล้ว: restock = false ไม่คืนสต็อก / true คืนสต็อก · คะแนนที่ใช้ไปแล้วหักได้เท่าที่เหลือ (shortfall)', async () => {
    const { engine, admin, one, paidOrder } = setup();
    const no = await paidOrder();
    await admin.setStatus(no, { to: 'processing' }, ADMIN);
    await admin.setStatus(no, { to: 'shipped', carrier: 'Kerry Express', trackingNumber: 'TH1' }, ADMIN);
    assert.equal((await admin.detail(no)).allowed.restockChoice, true);
    const onHand = stock(one).onHand;
    const earned = balance(one);
    // สมาชิกใช้คะแนนไปบางส่วนแล้ว
    engine.db.prepare('UPDATE loyalty_accounts SET points_balance = ? WHERE user_id = 2').run(earned - 10);
    engine.db.prepare("INSERT INTO point_transactions (user_id, type, points, balance_after, reference_type, description) VALUES (2, 'redeem', -10, ?, 'admin', 'test')").run(earned - 10);
    const d = await admin.refund(no, { reason: 'สินค้าตีกลับ ไม่รับคืน', restock: false }, ADMIN);
    assert.equal(stock(one).onHand, onHand);
    assert.deepEqual([d.refund.restocked, d.refund.pointsReversed, d.refund.pointsShortfall], [false, earned - 10, 10]);
    assert.equal(balance(one), 0);

    const no2 = await paidOrder();
    await admin.setStatus(no2, { to: 'processing' }, ADMIN);
    await admin.setStatus(no2, { to: 'shipped', carrier: 'Kerry Express', trackingNumber: 'TH2' }, ADMIN);
    const before = stock(one).onHand;
    assert.equal((await admin.refund(no2, { reason: 'ลูกค้าส่งของคืนแล้ว', restock: true }, ADMIN)).refund.restocked, true);
    assert.equal(stock(one).onHand, before + 1);
  });

  test('ยังไม่ชำระ → คืนเงินไม่ได้ (ใช้ยกเลิกแทน)', async () => {
    const { admin, cart, checkout, engine } = setup();
    const addressId = engine.db.prepare('SELECT id FROM addresses WHERE user_id = 2').get().id;
    await cart.add(2, { variantId: 1, quantity: 1 });
    const o = await checkout.placeOrder(2, { addressId, paymentMethod: 'bank_transfer' });
    assert.equal((await admin.detail(o.orderNumber)).allowed.refund, false);
    await rejects(admin.refund(o.orderNumber, { reason: 'ทดสอบคืนเงิน' }, ADMIN), 409, 'ORDER_STATE');
  });
});

// ============================================================ 11.3 คะแนนหมดอายุ
describe('11.3 คะแนนหมดอายุ', () => {
  function seedLots(engine, lots) {
    let bal = 0;
    for (const [points, expiresAt, type = points > 0 ? 'earn' : 'redeem'] of lots) {
      bal += points;
      engine.db.prepare(`INSERT INTO point_transactions (user_id, type, points, balance_after, reference_type, description, expires_at, created_at)
                         VALUES (2, ?, ?, ?, 'admin', 'test', ?, '2025-01-01 00:00:00')`).run(type, points, bal, expiresAt);
    }
    engine.db.prepare('UPDATE loyalty_accounts SET points_balance = ? WHERE user_id = 2').run(bal);
    return bal;
  }

  test('FIFO: ใช้คะแนนจากก้อนที่หมดอายุก่อน · ตัดเฉพาะส่วนที่เหลือ · เรียกซ้ำไม่ตัดซ้ำ · ก้อนไม่มีวันหมดอายุไม่ถูกตัด', async () => {
    const { engine, db, now, one } = setup();
    // ก้อน 100 หมดแล้ว · ก้อน 50 หมดแล้ว · ก้อน 80 ยังไม่หมด · โบนัส 20 ไม่มีวันหมดอายุ · ใช้ไป 70
    seedLots(engine, [[100, '2026-10-01 00:00:00'], [50, '2026-11-16 09:59:59'], [80, '2027-06-01 00:00:00'], [20, null, 'adjust'], [-70, null]]);
    assert.equal(balance(one), 180);
    const expiry = createPointsExpiryService({ db, now });
    assert.deepEqual(await expiry.expireAll(), { members: 1, points: 80 }); // (100 + 50) − 70
    assert.equal(balance(one), 100);
    const row = one("SELECT points, balance_after AS after, reference_type AS ref FROM point_transactions WHERE type = 'expire'");
    assert.deepEqual(row, { points: -80, after: 100, ref: 'system' });
    assert.deepEqual(await expiry.expireAll(), { members: 0, points: 0 });
    assert.equal(await expiry.expireUser(2), 0);
    assert.equal(balance(one), 100);
  });

  test('ไม่ตัดเกินคงเหลือ · สมาชิกอื่นไม่ถูกแตะ · upcoming บอกคะแนนที่จะหมดใน 30 วัน', async () => {
    const { engine, db, now, one } = setup();
    seedLots(engine, [[60, '2026-12-01 00:00:00'], [40, '2027-03-01 00:00:00'], [-30, null]]);
    const expiry = createPointsExpiryService({ db, now });
    assert.deepEqual(await expiry.upcoming(2), { points: 30, earliestAt: '2026-12-01T00:00:00+07:00', withinDays: 30 });
    engine.db.prepare('UPDATE loyalty_accounts SET points_balance = 5 WHERE user_id = 2').run(); // คงเหลือน้อยกว่าที่ต้องตัด
    const later = createPointsExpiryService({ db, now: () => new Date('2026-12-02T00:00:00Z') });
    assert.equal(await later.expireUser(2), 5);
    assert.equal(balance(one), 0);
    assert.equal(await later.upcoming(2), null);
  });

  test('แลกรางวัล/หน้าบัญชีตัดคะแนนหมดอายุก่อนเสมอ', async () => {
    const { engine, db, now, one } = setup();
    seedLots(engine, [[5000, '2026-01-01 00:00:00']]);
    const account = createAccountService({ db, now });
    const l = await account.loyalty(2);
    assert.equal(l.balance, 0);
    assert.equal(l.history[0].type, 'expire');
    seedLots(engine, [[5000, '2026-01-01 00:00:00']]); // คงเหลือกลับเป็น 5,000 แต่หมดอายุแล้ว
    const rewards = createRewardsService({ db, now });
    const cheap = one('SELECT id FROM rewards WHERE is_active = 1 ORDER BY points_required LIMIT 1').id;
    await rejects(rewards.redeem(2, cheap), 409); // คะแนนหมดอายุใช้แลกไม่ได้ (transaction ที่ล้ม rollback ทั้งก้อน)
    const c = await rewards.catalog(2); // หน้ารางวัลตัดคะแนนหมดอายุจริง
    assert.equal(c.points, 0);
    assert.equal(balance(one), 0);
  });
});

// ============================================================ เลขคำสั่งซื้อ/การจองตัวอย่าง (พบระหว่างทดสอบเบราว์เซอร์ Phase 11)
test('validator รับเลขที่ระบบสร้าง + เลขข้อมูลตัวอย่าง DX-DEMO-0001 / BK-DEMO-0001 · ปฏิเสธรูปแบบอื่น', () => {
  const { ORDER_NO, BOOKING_NO } = require('../../server/validators/commerce');
  for (const ok of ['DX261116AB12C', 'DX-DEMO-0001', 'DX-DEMO-0003']) assert.ok(ORDER_NO.test(ok), ok);
  for (const ok of ['BK261116AB12C', 'BK-DEMO-0001']) assert.ok(BOOKING_NO.test(ok), ok);
  for (const bad of ['DX-DEMO-1', 'DX-DEMO-00010', 'DX-TEST-0001', 'DX26111', "DX-DEMO-0001' OR 1=1", 'BK-DEMO-0001']) assert.ok(!ORDER_NO.test(bad), bad);
  assert.ok(!BOOKING_NO.test('DX-DEMO-0001'));
  // demo.sql ใช้รูปแบบนี้จริง
  const demo = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../database/demo.sql'), 'utf8');
  for (const no of new Set(demo.match(/'(DX|BK)-DEMO-\d+'/g).map((s) => s.slice(1, -1)))) {
    assert.ok((no.startsWith('DX') ? ORDER_NO : BOOKING_NO).test(no), `demo.sql ${no}`);
  }
});

// ============================================================ 11.4 ผู้ดูแล
describe('11.4 จัดการผู้ดูแลระบบ', () => {
  test('ให้สิทธิ์สมาชิกที่สมัครแล้ว · ถอนสิทธิ์ (ออกจากระบบทุกอุปกรณ์) · ห้ามถอนตัวเอง · ต้องเหลืออย่างน้อย 1 คน · บันทึกการทำงาน', async () => {
    const { engine, db, now, one } = setup();
    const admins = createAdminAdminsService({ db, audit: createAudit({ now }), now });
    let list = await admins.list(1);
    assert.deepEqual(list.map((a) => [a.id, a.isSelf]), [[1, true]]);

    await rejects(admins.grant({ email: 'nobody@x.co', reason: 'ทดสอบ' }, ADMIN), 404, 'USER_NOT_FOUND');
    await rejects(admins.grant({ email: 'admin@dexsin.local', reason: 'ทดสอบ' }, ADMIN), 409, 'ALREADY_ADMIN');
    const r = await admins.grant({ email: 'MEMBER@dexsin.local', reason: 'ผู้จัดการร้าน' }, ADMIN);
    assert.equal(r.granted.id, 2);
    assert.equal(one('SELECT role FROM users WHERE id = 2').role, 'admin');
    assert.equal(r.admins.length, 2);

    await rejects(admins.revoke(1, { reason: 'ทดสอบ' }, ADMIN), 403, 'ADMIN_SELF');
    const tv = one('SELECT token_version AS v FROM users WHERE id = 2').v;
    list = (await admins.revoke(2, { reason: 'ย้ายงาน' }, ADMIN)).admins;
    assert.deepEqual(list.map((a) => a.id), [1]);
    assert.deepEqual(one('SELECT role, token_version AS v FROM users WHERE id = 2'), { role: 'member', v: tv + 1 });
    await rejects(admins.revoke(2, { reason: 'ซ้ำ' }, ADMIN), 404, 'ADMIN_NOT_FOUND');

    // เหลือคนเดียว: ผู้ดูแลคนที่ 2 ถอนผู้ดูแลคนแรกไม่ได้ถ้าตัวเองถูกระงับ
    await admins.grant({ email: 'member@dexsin.local', reason: 'กลับมา' }, ADMIN);
    engine.db.prepare("UPDATE users SET status = 'suspended' WHERE id = 2").run();
    await rejects(admins.revoke(1, { reason: 'ทดสอบ' }, { adminId: 2, ip: null }), 409, 'LAST_ADMIN');

    const actions = engine.db.prepare("SELECT action FROM admin_activity_logs WHERE action LIKE 'admin.%' ORDER BY id").all().map((x) => x.action);
    assert.deepEqual(actions, ['admin.grant', 'admin.revoke', 'admin.grant']);
  });

  test('สมาชิกที่ถูกระงับให้สิทธิ์ไม่ได้ · ถอนสิทธิ์ผู้ดูแลที่ไม่มีบัญชีคะแนน → สร้างให้', async () => {
    const { engine, db, now, one } = setup();
    const admins = createAdminAdminsService({ db, audit: createAudit({ now }), now });
    engine.db.prepare("UPDATE users SET status = 'suspended' WHERE id = 2").run();
    await rejects(admins.grant({ email: 'member@dexsin.local', reason: 'ทดสอบ' }, ADMIN), 409, 'MEMBER_STATE');
    engine.db.prepare("UPDATE users SET status = 'active' WHERE id = 2").run();
    await admins.grant({ email: 'member@dexsin.local', reason: 'ทดสอบ' }, ADMIN);
    engine.db.prepare('DELETE FROM loyalty_accounts WHERE user_id = 1').run();
    await admins.revoke(1, { reason: 'ส่งมอบงาน' }, { adminId: 2, ip: null });
    assert.equal(one('SELECT points_balance AS n FROM loyalty_accounts WHERE user_id = 1').n, 0);
  });
});
