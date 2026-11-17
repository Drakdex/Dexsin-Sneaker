'use strict';

/**
 * tests/integration/commerce.test.js — ตะกร้า · สั่งซื้อ · ชำระเงิน · จอง (Phase 7) บน Express + MySQL จริง
 *   npm run test:integration
 * สร้างสมาชิกทดสอบ it7-<เวลา>-a/b@example.test · ใช้ SKU จาก seed แล้วคืนค่าสต็อก/ยอดขายเดิมเมื่อจบ
 * ทดสอบการแย่งชิ้นสุดท้ายพร้อมกันจริง (2 คำขอขนานบน connection pool ของ MySQL)
 */

require('../helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

let server;
let base;
let db;
const stamp = Date.now();
const users = [`it7-${stamp}-a@example.test`, `it7-${stamp}-b@example.test`];
const PASSWORD = 'Sneaker2026';
let ids = [];
let variant;
let snapshot;
let productSnapshot;

before(async () => {
  const { startServer } = require('../../server/bootstrap');
  const { hashPassword } = require('../../server/utils/password');
  db = require('../../server/config/database');
  server = await startServer({ port: 0, host: '127.0.0.1', quiet: true });
  base = `http://127.0.0.1:${server.address().port}`;

  const hash = await hashPassword(PASSWORD);
  for (const email of users) {
    const r = await db.query("INSERT INTO users (role, first_name, last_name, email, password_hash, status) VALUES ('member', 'ทดสอบ', 'Phase7', ?, ?, 'active')", [email, hash]);
    ids.push(Number(r.insertId));
    await db.query('INSERT INTO loyalty_accounts (user_id) VALUES (?)', [r.insertId]);
    await db.query(`INSERT INTO addresses (user_id, recipient_name, phone, address_line1, subdistrict, district, province, postal_code, is_default)
                    VALUES (?, 'ผู้รับ ทดสอบ', '0812345678', '1 ถนนทดสอบ', 'ลุมพินี', 'ปทุมวัน', 'กรุงเทพมหานคร', '10330', 1)`, [r.insertId]);
  }
  variant = await db.queryOne(
    `SELECT pv.id, pv.product_id FROM product_variants pv JOIN inventory i ON i.variant_id = pv.id JOIN products p ON p.id = pv.product_id
      WHERE pv.is_active = 1 AND p.status = 'active' AND p.is_bookable = 1 AND i.quantity_on_hand >= 2 ORDER BY pv.id LIMIT 1`,
  );
  snapshot = await db.queryOne('SELECT quantity_on_hand, quantity_reserved FROM inventory WHERE variant_id = ?', [variant.id]);
  productSnapshot = await db.queryOne('SELECT sold_count FROM products WHERE id = ?', [variant.product_id]);
});

after(async () => {
  if (ids.length) {
    const marks = ids.map(() => '?').join(',');
    const orders = (await db.query(`SELECT id FROM orders WHERE user_id IN (${marks})`, ids)).map((r) => r.id);
    const bookings = (await db.query(`SELECT id FROM bookings WHERE user_id IN (${marks})`, ids)).map((r) => r.id);
    const { removeStoredFile } = require('../../server/middleware/upload');
    const slips = await db.query(`SELECT id, file_path FROM media_files WHERE context = 'payment_slip' AND uploaded_by IN (${marks})`, ids);
    if (orders.length) {
      const om = orders.map(() => '?').join(',');
      await db.query(`DELETE FROM inventory_movements WHERE reference_type = 'order' AND reference_id IN (${om})`, orders);
      await db.query(`DELETE FROM payments WHERE order_id IN (${om})`, orders);
      await db.query(`DELETE FROM orders WHERE id IN (${om})`, orders);
    }
    if (bookings.length) {
      const bm = bookings.map(() => '?').join(',');
      await db.query(`DELETE FROM inventory_movements WHERE reference_type = 'booking' AND reference_id IN (${bm})`, bookings);
      await db.query(`DELETE FROM bookings WHERE id IN (${bm})`, bookings);
    }
    for (const s of slips) {
      await db.query('DELETE FROM media_files WHERE id = ?', [s.id]);
      await removeStoredFile(s.file_path, 'private').catch(() => {});
    }
    await db.query(`DELETE FROM point_transactions WHERE user_id IN (${marks})`, ids);
    await db.query(`DELETE FROM reward_redemptions WHERE user_id IN (${marks})`, ids);
    await db.query(`DELETE FROM users WHERE id IN (${marks})`, ids);
  }
  if (snapshot) {
    await db.query('UPDATE inventory SET quantity_on_hand = ?, quantity_reserved = ? WHERE variant_id = ?', [snapshot.quantity_on_hand, snapshot.quantity_reserved, variant.id]);
    await db.query('UPDATE products SET sold_count = ? WHERE id = ?', [productSnapshot.sold_count, variant.product_id]);
  }
  const { stopServer } = require('../../server/bootstrap');
  await stopServer(server);
});

function client() {
  let cookie = '';
  return async (method, path, body, { form } = {}) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { ...(form ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) },
      body: form || (body === undefined ? undefined : JSON.stringify(body)),
    });
    const set = res.headers.get('set-cookie');
    if (set) {
      const m = /dx_token=([^;]*)/.exec(set);
      cookie = m && m[1] ? `dx_token=${m[1]}` : '';
    }
    return { status: res.status, body: await res.json() };
  };
}

async function login(email) {
  const call = client();
  const r = await call('POST', '/api/v1/auth/login', { email, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return call;
}

const addressOf = async (call) => (await call('GET', '/api/v1/account/addresses')).body.data[0].id;

test('ผู้เยี่ยมชม: จำนวนในตะกร้า = 0 · API ตะกร้า/สั่งซื้อ → 401', async () => {
  const guest = client();
  assert.equal((await guest('GET', '/api/v1/cart/count')).body.data.count, 0);
  assert.equal((await guest('GET', '/api/v1/cart')).status, 401);
  assert.equal((await guest('POST', '/api/v1/checkout/orders', { addressId: 1, paymentMethod: 'card_demo' })).status, 401);
});

test('ชิ้นสุดท้าย 2 คนกดสั่งพร้อมกัน → สำเร็จ 1 · 409 อีก 1 · สต็อกไม่ติดลบ', async () => {
  // ให้เหลือขายได้ 1 ชิ้นพอดี (คืนค่าเดิมใน after)
  await db.query('UPDATE inventory SET quantity_reserved = quantity_on_hand - 1 WHERE variant_id = ?', [variant.id]);
  const [a, b] = [await login(users[0]), await login(users[1])];
  for (const call of [a, b]) assert.equal((await call('POST', '/api/v1/cart/items', { variantId: variant.id, quantity: 1 })).status, 201);
  const [addrA, addrB] = [await addressOf(a), await addressOf(b)];
  const results = await Promise.all([
    a('POST', '/api/v1/checkout/orders', { addressId: addrA, paymentMethod: 'card_demo' }),
    b('POST', '/api/v1/checkout/orders', { addressId: addrB, paymentMethod: 'card_demo' }),
  ]);
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [201, 409], JSON.stringify(results.map((r) => r.body)));
  const inv = await db.queryOne('SELECT quantity_on_hand AS h, quantity_reserved AS r FROM inventory WHERE variant_id = ?', [variant.id]);
  assert.equal(inv.r, inv.h);

  const winner = results[0].status === 201 ? a : b;
  const order = results.find((r) => r.status === 201).body.data.order;
  const paid = await winner('POST', `/api/v1/orders/${order.orderNumber}/pay-demo`, {});
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  assert.equal(paid.body.data.order.status, 'paid');
  const after = await db.queryOne('SELECT quantity_on_hand AS h, quantity_reserved AS r FROM inventory WHERE variant_id = ?', [variant.id]);
  assert.deepEqual({ ...after }, { h: inv.h - 1, r: inv.r - 1 });
  // คนแพ้ไม่เห็นคำสั่งซื้อของคนชนะ
  const loser = winner === a ? b : a;
  assert.equal((await loser('GET', `/api/v1/orders/${order.orderNumber}`)).status, 404);
  await db.query('UPDATE inventory SET quantity_on_hand = ?, quantity_reserved = ? WHERE variant_id = ?', [snapshot.quantity_on_hand, snapshot.quantity_reserved, variant.id]);
  await loser('DELETE', `/api/v1/cart/items/${(await loser('GET', '/api/v1/cart')).body.data.items[0].id}`);
});

test('โอนเงิน → แนบสลิป (ไฟล์ private) → รอตรวจสอบ · ยกเลิกเองไม่ได้', async () => {
  const a = await login(users[0]);
  await a('POST', '/api/v1/cart/items', { variantId: variant.id, quantity: 1 });
  const placed = await a('POST', '/api/v1/checkout/orders', { addressId: await addressOf(a), paymentMethod: 'bank_transfer' });
  assert.equal(placed.status, 201, JSON.stringify(placed.body));
  const no = placed.body.data.order.orderNumber;
  // PNG 1×1
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const form = new FormData();
  form.append('slip', new Blob([png], { type: 'image/png' }), 'slip.png');
  form.append('transferredAt', '2026-11-16 10:05');
  const s = await a('POST', `/api/v1/orders/${no}/slip`, undefined, { form });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  assert.equal(s.body.data.order.paymentStatus, 'pending_review');
  const media = await db.queryOne("SELECT file_path FROM media_files WHERE context = 'payment_slip' AND uploaded_by = ?", [ids[0]]);
  assert.equal((await fetch(`${base}/uploads/${media.file_path}`)).status, 404);
  assert.equal((await a('POST', `/api/v1/orders/${no}/cancel`, {})).status, 409);
});

test('จองลองที่ร้าน → ยกเลิก → สต็อกกลับเท่าเดิม', async () => {
  const b = await login(users[1]);
  const before = await db.queryOne('SELECT quantity_reserved AS r FROM inventory WHERE variant_id = ?', [variant.id]);
  const slots = (await b('GET', '/api/v1/bookings/slots')).body.data;
  const day = slots.days.find((d) => d.slots.some((s) => s.available));
  const slot = day.slots.find((s) => s.available);
  const made = await b('POST', '/api/v1/bookings', { variantId: variant.id, quantity: 1, pickupDate: day.date, pickupTime: slot.time });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const no = made.body.data.booking.bookingNumber;
  assert.equal((await db.queryOne('SELECT quantity_reserved AS r FROM inventory WHERE variant_id = ?', [variant.id])).r, before.r + 1);
  assert.equal((await b('POST', `/api/v1/bookings/${no}/cancel`, {})).body.data.booking.status, 'cancelled');
  assert.equal((await db.queryOne('SELECT quantity_reserved AS r FROM inventory WHERE variant_id = ?', [variant.id])).r, before.r);
});

test('หน้าเว็บ Phase 7 เปิดได้ และสคริปต์เป็น module ภายนอก (ผ่าน CSP)', async () => {
  for (const [path, title] of [['/cart', 'ตะกร้าสินค้า'], ['/checkout', 'ชำระเงิน'], ['/order', 'คำสั่งซื้อ']]) {
    const res = await fetch(`${base}${path}`);
    assert.equal(res.status, 200, path);
    const html = await res.text();
    assert.match(html, new RegExp(`<title>${title} — Dexsin Sneaker</title>`));
    assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/.test(html), false, `${path}: inline script`);
  }
});
