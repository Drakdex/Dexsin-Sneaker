'use strict';

/**
 * tests/integration/race.test.js — คำขอพร้อมกันจริงบน MySQL (Phase 10.2)
 *   npm run test:integration
 * ยิงคำขอขนานผ่าน HTTP → แต่ละคำขอได้ connection ของตัวเองจาก pool → transaction ซ้อนกันจริงใน InnoDB
 *   1. แลกคะแนนพร้อมกัน คะแนนพอแลกได้ครั้งเดียว → สำเร็จ 1 · คะแนนไม่ติดลบ
 *   2. ของรางวัลจำกัด 1 ครั้งต่อคน กดแลกพร้อมกัน 4 ครั้ง (คะแนนพอ) → สำเร็จ 1          (server/services/locks.js)
 *   3. รหัสส่วนลดใช้ได้ทั้งหมด 1 ครั้ง สมาชิก 3 คนสั่งพร้อมกัน → ใช้ได้ 1 · used_count = 1
 *   4. สมาชิกคนเดียวกดสั่งซื้อซ้ำพร้อมกัน (รหัสจำกัด 1 ครั้งต่อคน) → ได้คำสั่งซื้อเดียว · ใช้รหัส 1 ครั้ง (locks.js)
 *   5. ช่วงเวลานัดเหลือ 1 ที่ สมาชิก 3 คนจองพร้อมกัน → จองได้ 1 · ที่เหลือ SLOT_FULL      (locks.js)
 * สร้างสมาชิก/ของรางวัล/รหัสส่วนลดทดสอบ (it10-<เวลา>) และลบทั้งหมด + คืนสต็อก/ค่าตั้งเดิมเมื่อจบ
 */

require('../helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

let server;
let base;
let db;
const stamp = Date.now();
const PASSWORD = 'Sneaker2026';
const emails = [0, 1, 2].map((i) => `it10-${stamp}-${i}@example.test`);
const ids = [];
const rewardIds = [];
const promoIds = [];
let variant;
let invSnapshot;
let soldSnapshot;
let slotSetting;

before(async () => {
  const { startServer } = require('../../server/bootstrap');
  const { hashPassword } = require('../../server/utils/password');
  db = require('../../server/config/database');
  server = await startServer({ port: 0, host: '127.0.0.1', quiet: true });
  base = `http://127.0.0.1:${server.address().port}`;
  const hash = await hashPassword(PASSWORD);
  for (const email of emails) {
    const r = await db.query("INSERT INTO users (role, first_name, last_name, email, password_hash, status) VALUES ('member', 'ทดสอบ', 'Phase10', ?, ?, 'active')", [email, hash]);
    ids.push(Number(r.insertId));
    await db.query('INSERT INTO loyalty_accounts (user_id) VALUES (?)', [r.insertId]);
    await db.query(`INSERT INTO addresses (user_id, recipient_name, phone, address_line1, subdistrict, district, province, postal_code, is_default)
                    VALUES (?, 'ผู้รับ ทดสอบ', '0812345678', '1 ถนนทดสอบ', 'ลุมพินี', 'ปทุมวัน', 'กรุงเทพมหานคร', '10330', 1)`, [r.insertId]);
  }
  variant = await db.queryOne(
    `SELECT pv.id, pv.product_id FROM product_variants pv JOIN inventory i ON i.variant_id = pv.id JOIN products p ON p.id = pv.product_id
       JOIN product_colors pc ON pc.id = pv.color_id
      WHERE pv.is_active = 1 AND pc.is_active = 1 AND p.status = 'active' AND p.is_bookable = 1
        AND i.quantity_on_hand - i.quantity_reserved >= 6
      ORDER BY pv.id LIMIT 1`);
  assert.ok(variant, 'ต้องมี SKU ที่จองได้และเหลือ ≥ 6 คู่');
  invSnapshot = await db.queryOne('SELECT quantity_on_hand, quantity_reserved FROM inventory WHERE variant_id = ?', [variant.id]);
  soldSnapshot = await db.queryOne('SELECT sold_count FROM products WHERE id = ?', [variant.product_id]);
  slotSetting = await db.queryOne("SELECT setting_value FROM store_settings WHERE setting_key = 'booking.max_per_slot'");
});

after(async () => {
  if (slotSetting) await db.query("UPDATE store_settings SET setting_value = ? WHERE setting_key = 'booking.max_per_slot'", [slotSetting.setting_value]);
  if (ids.length) {
    const m = ids.map(() => '?').join(',');
    const orders = (await db.query(`SELECT id FROM orders WHERE user_id IN (${m})`, ids)).map((r) => r.id);
    const bookings = (await db.query(`SELECT id FROM bookings WHERE user_id IN (${m})`, ids)).map((r) => r.id);
    if (orders.length) {
      const om = orders.map(() => '?').join(',');
      await db.query(`DELETE FROM promotion_usages WHERE order_id IN (${om})`, orders);
      await db.query(`DELETE FROM inventory_movements WHERE reference_type = 'order' AND reference_id IN (${om})`, orders);
      await db.query(`DELETE FROM payments WHERE order_id IN (${om})`, orders);
      await db.query(`DELETE FROM orders WHERE id IN (${om})`, orders);
    }
    if (bookings.length) {
      const bm = bookings.map(() => '?').join(',');
      await db.query(`DELETE FROM inventory_movements WHERE reference_type = 'booking' AND reference_id IN (${bm})`, bookings);
      await db.query(`DELETE FROM bookings WHERE id IN (${bm})`, bookings);
    }
    await db.query(`DELETE FROM point_transactions WHERE user_id IN (${m})`, ids);
    await db.query(`DELETE FROM reward_redemptions WHERE user_id IN (${m})`, ids);
    await db.query(`DELETE FROM cart_items WHERE user_id IN (${m})`, ids);
    await db.query(`DELETE FROM promotions WHERE assigned_user_id IN (${m})`, ids);
  }
  for (const id of promoIds) await db.query('DELETE FROM promotions WHERE id = ?', [id]);
  for (const id of rewardIds) await db.query('DELETE FROM rewards WHERE id = ?', [id]);
  if (ids.length) await db.query(`DELETE FROM users WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
  if (invSnapshot) {
    await db.query('UPDATE inventory SET quantity_on_hand = ?, quantity_reserved = ? WHERE variant_id = ?', [invSnapshot.quantity_on_hand, invSnapshot.quantity_reserved, variant.id]);
    await db.query('UPDATE products SET sold_count = ? WHERE id = ?', [soldSnapshot.sold_count, variant.product_id]);
  }
  const { stopServer } = require('../../server/bootstrap');
  await stopServer(server);
});

function client() {
  let cookie = '';
  return async (method, path, body) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) { const m = /dx_token=([^;]*)/.exec(set); cookie = m && m[1] ? `dx_token=${m[1]}` : ''; }
    return { status: res.status, body: await res.json() };
  };
}
async function login(email) {
  const call = client();
  const r = await call('POST', '/api/v1/auth/login', { email, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return call;
}
const codes = (results) => results.map((r) => r.status).sort((a, b) => a - b);
const errCodes = (results) => results.filter((r) => r.status >= 400).map((r) => r.body.error.code);
async function newReward({ points, perUser = null }) {
  const r = await db.query(
    "INSERT INTO rewards (name, reward_type, points_required, per_user_limit, is_active, sort_order) VALUES (?, 'item', ?, ?, 1, 999)",
    [`IT10 ${stamp} ${rewardIds.length}`, points, perUser]);
  rewardIds.push(Number(r.insertId));
  return Number(r.insertId);
}
async function newPromo({ total = null, perUser = null }) {
  const code = `IT10${String(stamp).slice(-6)}${promoIds.length}`;
  const r = await db.query(
    `INSERT INTO promotions (name, code, discount_type, discount_value, min_order_amount, applies_to, starts_at, ends_at,
                             usage_limit_total, usage_limit_per_user, used_count, is_active)
     VALUES (?, ?, 'fixed', 100, 0, 'all', DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_ADD(NOW(), INTERVAL 1 DAY), ?, ?, 0, 1)`,
    [`IT10 ${code}`, code, total, perUser]);
  promoIds.push(Number(r.insertId));
  return { id: Number(r.insertId), code };
}
const setPoints = (uid, n) => db.query('UPDATE loyalty_accounts SET points_balance = ? WHERE user_id = ?', [n, uid]);
const addressOf = async (call) => (await call('GET', '/api/v1/account/addresses')).body.data[0].id;
async function cancelOpenOrders(call, uid) {
  for (const o of await db.query("SELECT order_number FROM orders WHERE user_id = ? AND status = 'pending_payment'", [uid])) {
    assert.equal((await call('POST', `/api/v1/orders/${o.order_number}/cancel`, {})).status, 200);
  }
}

test('1. แลกคะแนนพร้อมกัน 5 ครั้ง คะแนนพอครั้งเดียว → สำเร็จ 1 · ที่เหลือ POINTS_INSUFFICIENT · คะแนนเหลือ 0 ไม่ติดลบ', async () => {
  const reward = await newReward({ points: 100 });
  await setPoints(ids[0], 100);
  const a = await login(emails[0]);
  const results = await Promise.all(Array.from({ length: 5 }, () => a('POST', `/api/v1/rewards/${reward}/redeem`, {})));
  assert.deepEqual(codes(results), [201, 409, 409, 409, 409], JSON.stringify(results.map((r) => r.body)));
  assert.ok(errCodes(results).every((c) => c === 'POINTS_INSUFFICIENT'), errCodes(results).join());
  const acct = await db.queryOne('SELECT points_balance AS b FROM loyalty_accounts WHERE user_id = ?', [ids[0]]);
  assert.equal(Number(acct.b), 0);
  const [{ n }] = await db.query('SELECT COUNT(*) AS n FROM reward_redemptions WHERE user_id = ? AND reward_id = ?', [ids[0], reward]);
  assert.equal(Number(n), 1);
  const [{ t }] = await db.query("SELECT COUNT(*) AS t FROM point_transactions WHERE user_id = ? AND type = 'redeem'", [ids[0]]);
  assert.equal(Number(t), 1, 'สมุดคะแนนมีรายการแลกครั้งเดียว');
});

test('2. ของรางวัลจำกัด 1 ครั้งต่อคน กดแลกพร้อมกัน 4 ครั้ง (คะแนนพอ 4 ครั้ง) → สำเร็จ 1 · ที่เหลือ REWARD_USER_LIMIT · หักคะแนนครั้งเดียว', async () => {
  const reward = await newReward({ points: 50, perUser: 1 });
  await setPoints(ids[1], 200);
  const b = await login(emails[1]);
  const results = await Promise.all(Array.from({ length: 4 }, () => b('POST', `/api/v1/rewards/${reward}/redeem`, {})));
  assert.deepEqual(codes(results), [201, 409, 409, 409], JSON.stringify(results.map((r) => r.body)));
  assert.ok(errCodes(results).every((c) => c === 'REWARD_USER_LIMIT'), errCodes(results).join());
  const acct = await db.queryOne('SELECT points_balance AS b FROM loyalty_accounts WHERE user_id = ?', [ids[1]]);
  assert.equal(Number(acct.b), 150);
  const [{ n }] = await db.query("SELECT COUNT(*) AS n FROM reward_redemptions WHERE user_id = ? AND reward_id = ? AND status <> 'cancelled'", [ids[1], reward]);
  assert.equal(Number(n), 1);
});

test('3. รหัสส่วนลดใช้ได้ทั้งหมด 1 ครั้ง สมาชิก 3 คนสั่งพร้อมกัน → ใช้ได้ 1 คน · used_count = 1 · คนอื่นได้ 422 ที่ช่อง promoCode', async () => {
  const promo = await newPromo({ total: 1 });
  const calls = await Promise.all(emails.map(login));
  for (const call of calls) assert.equal((await call('POST', '/api/v1/cart/items', { variantId: variant.id, quantity: 1 })).status, 201);
  const addrs = await Promise.all(calls.map(addressOf));
  const results = await Promise.all(calls.map((call, i) => call('POST', '/api/v1/checkout/orders', { addressId: addrs[i], paymentMethod: 'bank_transfer', promoCode: promo.code })));
  assert.deepEqual(codes(results), [201, 422, 422], JSON.stringify(results.map((r) => r.body)));
  for (const r of results.filter((x) => x.status === 422)) assert.ok(r.body.error.details.some((d) => d.field === 'promoCode'), JSON.stringify(r.body));
  const p = await db.queryOne('SELECT used_count FROM promotions WHERE id = ?', [promo.id]);
  assert.equal(Number(p.used_count), 1);
  const [{ n }] = await db.query('SELECT COUNT(*) AS n FROM promotion_usages WHERE promotion_id = ?', [promo.id]);
  assert.equal(Number(n), 1);
  // ล้างสถานะ: ยกเลิกคำสั่งซื้อที่สร้าง (คืนสต็อก + คืนสิทธิ์รหัส) · ลบตะกร้าที่เหลือ
  for (let i = 0; i < calls.length; i += 1) await cancelOpenOrders(calls[i], ids[i]);
  assert.equal(Number((await db.queryOne('SELECT used_count FROM promotions WHERE id = ?', [promo.id])).used_count), 0, 'ยกเลิกแล้วคืนสิทธิ์รหัส');
  await db.query(`DELETE FROM cart_items WHERE user_id IN (${ids.map(() => '?').join(',')})`, ids);
});

test('4. สมาชิกคนเดียวกดสั่งซื้อซ้ำพร้อมกัน 3 ครั้ง (รหัสจำกัด 1 ครั้งต่อคน) → ได้คำสั่งซื้อเดียว · ใช้รหัส 1 ครั้ง · จองสต็อกครั้งเดียว', async () => {
  const promo = await newPromo({ perUser: 1 });
  const a = await login(emails[0]);
  await cancelOpenOrders(a, ids[0]);
  assert.equal((await a('POST', '/api/v1/cart/items', { variantId: variant.id, quantity: 1 })).status, 201);
  const reservedBefore = Number((await db.queryOne('SELECT quantity_reserved AS r FROM inventory WHERE variant_id = ?', [variant.id])).r);
  const ordersBefore = Number((await db.queryOne('SELECT COUNT(*) AS n FROM orders WHERE user_id = ?', [ids[0]])).n);
  const addr = await addressOf(a);
  const results = await Promise.all(Array.from({ length: 3 }, () => a('POST', '/api/v1/checkout/orders', { addressId: addr, paymentMethod: 'bank_transfer', promoCode: promo.code })));
  assert.equal(results.filter((r) => r.status === 201).length, 1, JSON.stringify(results.map((r) => r.body)));
  // คำขอที่รอคิวเห็นตะกร้าว่างแล้ว (409 CART_EMPTY) หรือสิทธิ์รหัสหมด (422) — ไม่มีคำสั่งซื้อที่สอง
  for (const r of results.filter((x) => x.status !== 201)) assert.ok([409, 422].includes(r.status), JSON.stringify(r.body));
  const ordersAfter = Number((await db.queryOne('SELECT COUNT(*) AS n FROM orders WHERE user_id = ?', [ids[0]])).n);
  assert.equal(ordersAfter - ordersBefore, 1);
  const [{ n }] = await db.query('SELECT COUNT(*) AS n FROM promotion_usages WHERE promotion_id = ? AND user_id = ?', [promo.id, ids[0]]);
  assert.equal(Number(n), 1);
  const reservedAfter = Number((await db.queryOne('SELECT quantity_reserved AS r FROM inventory WHERE variant_id = ?', [variant.id])).r);
  assert.equal(reservedAfter - reservedBefore, 1);
  await cancelOpenOrders(a, ids[0]);
});

test('5. ช่วงเวลานัดเหลือ 1 ที่ สมาชิก 3 คนจองพร้อมกัน → จองได้ 1 · ที่เหลือ SLOT_FULL · ช่วงเวลานั้นมีการจองเปิดอยู่ 1', async () => {
  await db.query("UPDATE store_settings SET setting_value = '1' WHERE setting_key = 'booking.max_per_slot'");
  const calls = await Promise.all(emails.map(login));
  const slots = (await calls[0]('GET', '/api/v1/bookings/slots')).body.data;
  let pick = null;
  for (const d of slots.days) {
    for (const t of d.slots.filter((s) => s.available)) {
      const [{ n }] = await db.query("SELECT COUNT(*) AS n FROM bookings WHERE pickup_date = ? AND pickup_time = ? AND status IN ('pending','confirmed','ready')", [d.date, `${t.time}:00`]);
      if (Number(n) === 0) { pick = { date: d.date, time: t.time }; break; }
    }
    if (pick) break;
  }
  assert.ok(pick, 'ต้องมีช่วงเวลาว่างอย่างน้อย 1 ช่วง');
  const results = await Promise.all(calls.map((call) => call('POST', '/api/v1/bookings', { variantId: variant.id, quantity: 1, pickupDate: pick.date, pickupTime: pick.time })));
  assert.deepEqual(codes(results), [201, 409, 409], JSON.stringify(results.map((r) => r.body)));
  assert.ok(errCodes(results).every((c) => c === 'SLOT_FULL'), errCodes(results).join());
  const [{ n }] = await db.query("SELECT COUNT(*) AS n FROM bookings WHERE pickup_date = ? AND pickup_time = ? AND status IN ('pending','confirmed','ready')", [pick.date, `${pick.time}:00`]);
  assert.equal(Number(n), 1);
  const winner = results.findIndex((r) => r.status === 201);
  assert.equal((await calls[winner]('POST', `/api/v1/bookings/${results[winner].body.data.booking.bookingNumber}/cancel`, {})).status, 200);
});
