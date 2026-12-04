'use strict';

/**
 * tests/integration/admin.test.js — แผงผู้ดูแล (Phase 8) บน Express + MySQL จริง
 *   npm run test:integration
 * สร้างผู้ดูแล/สมาชิกทดสอบ it8-<เวลา>-*@example.test (ไม่พึ่งรหัสผ่านของบัญชี seed) และลบทิ้งเมื่อจบ
 * สต็อกที่ทดสอบ restock/adjust คืนค่าเดิม + ลบ movement/บันทึกที่สร้าง
 * ขั้น 8.1: สิทธิ์ (401/403) · overview ตรงกับ SQL · activity · inventory.restock/adjust · audit log
 * ขั้น 8.2: สลิป private → ปฏิเสธ → ลูกค้าแนบใหม่ → อนุมัติ (markPaid) → จัดส่ง → สำเร็จ · ยกเลิกคืนสต็อก
 * ขั้น 8.3: จอง → ยืนยัน → พร้อมให้ลอง → รับสินค้า (คำสั่งซื้อรับที่ร้าน + markPaid) · ยกเลิกการจองคืนสต็อก
 *           คืนสต็อก/sold_count ของ SKU ที่ใช้ และลบคำสั่งซื้อ/ไฟล์สลิป/คะแนนของสมาชิกทดสอบเมื่อจบ
 * ขั้น 9.1–9.2: รายงานยอดขาย / สินค้าขายดี / คำสั่งซื้อ / การจอง / สมาชิก — ตัวเลขเทียบกับ SQL ตรง · CSV · สิทธิ์
 * ขั้น 8.7: ลบสินค้าที่ไม่เคยขาย (CASCADE ครบ + ไฟล์รูป) · สินค้าที่มีคำสั่งซื้อ → เก็บเข้าคลัง แล้วคืนสถานะเดิม
 * ขั้น 8.8: รูปหมวดหมู่ อัปโหลด/เปลี่ยน/ลบ (ไฟล์จริง · คืนรูปเดิมของร้านตอนจบ)
 * ขั้น 11.2–11.4: คืนเงินคำสั่งซื้อที่ชำระแล้ว · คะแนนหมดอายุ · ให้/ถอนสิทธิ์ผู้ดูแล
 */

require('../helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

let server;
let base;
let db;
const stamp = Date.now();
const PASSWORD = 'Sneaker2026';
const accounts = { admin: `it8-${stamp}-admin@example.test`, member: `it8-${stamp}-member@example.test` };
const ids = {};
let variant;
let snapshot;
let sale;
let saleSnapshot;

before(async () => {
  const { startServer } = require('../../server/bootstrap');
  const { hashPassword } = require('../../server/utils/password');
  db = require('../../server/config/database');
  server = await startServer({ port: 0, host: '127.0.0.1', quiet: true });
  base = `http://127.0.0.1:${server.address().port}`;
  const hash = await hashPassword(PASSWORD);
  for (const [role, email] of Object.entries(accounts)) {
    const r = await db.query("INSERT INTO users (role, first_name, last_name, email, password_hash, status) VALUES (?, 'ทดสอบ', 'Phase8', ?, ?, 'active')", [role, email, hash]);
    ids[role] = Number(r.insertId);
    await db.query('INSERT INTO loyalty_accounts (user_id) VALUES (?)', [r.insertId]);
  }
  variant = await db.queryOne('SELECT variant_id AS id FROM inventory ORDER BY variant_id LIMIT 1');
  snapshot = await db.queryOne('SELECT quantity_on_hand, quantity_reserved FROM inventory WHERE variant_id = ?', [variant.id]);
  await db.query(`INSERT INTO addresses (user_id, recipient_name, phone, address_line1, subdistrict, district, province, postal_code, is_default)
                  VALUES (?, 'ผู้รับ ทดสอบ', '0812345678', '1 ถนนทดสอบ', 'ลุมพินี', 'ปทุมวัน', 'กรุงเทพมหานคร', '10330', 1)`, [ids.member]);
  sale = await db.queryOne(
    `SELECT pv.id, pv.product_id FROM product_variants pv JOIN inventory i ON i.variant_id = pv.id JOIN products p ON p.id = pv.product_id
       JOIN product_colors pc ON pc.id = pv.color_id
      WHERE pv.is_active = 1 AND pc.is_active = 1 AND p.status = 'active' AND p.is_bookable = 1
        AND i.quantity_on_hand - i.quantity_reserved >= 3 AND pv.id <> ?
      ORDER BY pv.id LIMIT 1`, [variant.id]);
  saleSnapshot = await db.queryOne('SELECT i.quantity_on_hand, i.quantity_reserved, p.sold_count FROM inventory i JOIN products p ON p.id = ? WHERE i.variant_id = ?', [sale.product_id, sale.id]);
});

after(async () => {
  if (ids.member) {
    const bks = (await db.query('SELECT id FROM bookings WHERE user_id = ?', [ids.member])).map((r) => r.id);
    if (bks.length) {
      const bm = bks.map(() => '?').join(',');
      await db.query(`DELETE FROM inventory_movements WHERE reference_type = 'booking' AND reference_id IN (${bm})`, bks);
      await db.query(`DELETE FROM bookings WHERE id IN (${bm})`, bks);
    }
    const { removeStoredFile } = require('../../server/middleware/upload');
    const orders = (await db.query('SELECT id FROM orders WHERE user_id = ?', [ids.member])).map((r) => r.id);
    if (orders.length) {
      const om = orders.map(() => '?').join(',');
      await db.query(`DELETE FROM inventory_movements WHERE reference_type = 'order' AND reference_id IN (${om})`, orders);
      await db.query(`DELETE FROM payments WHERE order_id IN (${om})`, orders);
      await db.query(`DELETE FROM orders WHERE id IN (${om})`, orders);
    }
    for (const s of await db.query("SELECT id, file_path FROM media_files WHERE context = 'payment_slip' AND uploaded_by = ?", [ids.member])) {
      await db.query('DELETE FROM media_files WHERE id = ?', [s.id]);
      await removeStoredFile(s.file_path, 'private').catch(() => {});
    }
    await db.query('DELETE FROM point_transactions WHERE user_id = ?', [ids.member]);
  }
  if (ids.admin) {
    await db.query('DELETE FROM inventory_movements WHERE created_by = ?', [ids.admin]);
    await db.query('DELETE FROM admin_activity_logs WHERE admin_id = ?', [ids.admin]);
  }
  if (snapshot) await db.query('UPDATE inventory SET quantity_on_hand = ?, quantity_reserved = ? WHERE variant_id = ?', [snapshot.quantity_on_hand, snapshot.quantity_reserved, variant.id]);
  if (saleSnapshot) {
    await db.query('UPDATE inventory SET quantity_on_hand = ?, quantity_reserved = ? WHERE variant_id = ?', [saleSnapshot.quantity_on_hand, saleSnapshot.quantity_reserved, sale.id]);
    await db.query('UPDATE products SET sold_count = ? WHERE id = ?', [saleSnapshot.sold_count, sale.product_id]);
  }
  const list = Object.values(ids);
  if (list.length) await db.query(`DELETE FROM users WHERE id IN (${list.map(() => '?').join(',')})`, list);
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
    if (set) { const m = /dx_token=([^;]*)/.exec(set); cookie = m && m[1] ? `dx_token=${m[1]}` : ''; }
    const json = /json/.test(res.headers.get('content-type') || '');
    return { status: res.status, headers: res.headers, body: json ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
}
async function login(email) {
  const call = client();
  const r = await call('POST', '/api/v1/auth/login', { email, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return call;
}

test('8.1 สิทธิ์: ผู้เยี่ยมชม 401 · สมาชิก 403 · ผู้ดูแล 200', async () => {
  const guest = client();
  assert.equal((await guest('GET', '/api/v1/admin/overview')).status, 401);
  const member = await login(accounts.member);
  const m = await member('GET', '/api/v1/admin/overview');
  assert.equal(m.status, 403);
  assert.equal(m.body.error.code, 'FORBIDDEN');
  const admin = await login(accounts.admin);
  assert.equal((await admin('GET', '/api/v1/admin/overview')).status, 200);
  assert.equal((await admin('GET', '/api/v1/admin/activity?page=1&limit=5')).status, 200);
  assert.equal((await admin('GET', '/api/v1/admin/activity?limit=500')).status, 422);
});

test('8.1 overview: ตัวเลขตรงกับ SQL บน MySQL', async () => {
  const admin = await login(accounts.admin);
  const { body } = await admin('GET', '/api/v1/admin/overview');
  const count = async (sql) => Number((await db.queryOne(sql)).n);
  assert.equal(body.data.orders.slipsPending, await count("SELECT COUNT(*) AS n FROM orders WHERE status = 'pending_payment' AND payment_status = 'pending_review'"));
  assert.equal(body.data.orders.toProcess, await count("SELECT COUNT(*) AS n FROM orders WHERE status = 'paid'"));
  assert.equal(body.data.contacts.new, await count("SELECT COUNT(*) AS n FROM contacts WHERE status = 'new'"));
  assert.match(body.data.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(body.data.lowStockItems.length <= 8);
});

test('8.1 inventory.restock / adjust + audit log บน MySQL (transaction จริง)', async () => {
  const inventory = require('../../server/services/inventory');
  const { createAudit } = require('../../server/services/admin/audit');
  const audit = createAudit();
  await db.withTransaction(async (tx) => {
    await inventory.restock(tx, variant.id, 3, { by: ids.admin, note: 'it8 restock' });
    await audit.log(tx, { adminId: ids.admin, action: 'inventory.restock', entityType: 'variant', entityId: variant.id, details: { quantity: 3 } });
  });
  let inv = await db.queryOne('SELECT quantity_on_hand, quantity_reserved FROM inventory WHERE variant_id = ?', [variant.id]);
  assert.equal(Number(inv.quantity_on_hand), Number(snapshot.quantity_on_hand) + 3);

  await assert.rejects(db.withTransaction((tx) => inventory.adjust(tx, variant.id, Number(inv.quantity_reserved) - 1, { by: ids.admin, note: 'x' })),
    (e) => (Number(inv.quantity_reserved) === 0 ? e.statusCode === 422 : e.code === 'STOCK_BELOW_RESERVED'));
  const out = await db.withTransaction((tx) => inventory.adjust(tx, variant.id, Number(snapshot.quantity_on_hand), { by: ids.admin, note: 'it8 adjust back' }));
  assert.equal(out.change, -3);
  inv = await db.queryOne('SELECT quantity_on_hand FROM inventory WHERE variant_id = ?', [variant.id]);
  assert.equal(Number(inv.quantity_on_hand), Number(snapshot.quantity_on_hand));

  const moves = await db.query('SELECT movement_type, quantity_change FROM inventory_movements WHERE created_by = ? ORDER BY id', [ids.admin]);
  assert.deepEqual(moves.map((m) => [m.movement_type, Number(m.quantity_change)]), [['restock', 3], ['adjustment', -3]]);

  // บันทึกขึ้นใน /admin/activity
  const admin = await login(accounts.admin);
  const { body } = await admin('GET', '/api/v1/admin/activity?limit=50');
  assert.ok(body.data.some((x) => x.action === 'inventory.restock' && x.entityId === variant.id && x.admin.email === accounts.admin));
});

// ---------------------------------------------------------------- 8.2
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const bkkNow = () => new Date(Date.now() + 7 * 3600e3 - 5 * 60e3).toISOString().slice(0, 16).replace('T', ' ');
async function placeOrder(member, { slip = true } = {}) {
  await member('POST', '/api/v1/cart/items', { variantId: sale.id, quantity: 1 });
  const addressId = (await member('GET', '/api/v1/account/addresses')).body.data[0].id;
  const placed = await member('POST', '/api/v1/checkout/orders', { addressId, paymentMethod: 'bank_transfer' });
  assert.equal(placed.status, 201, JSON.stringify(placed.body));
  const no = placed.body.data.order.orderNumber;
  if (slip) await uploadSlip(member, no);
  return no;
}
async function uploadSlip(member, no) {
  const form = new FormData();
  form.append('slip', new Blob([PNG], { type: 'image/png' }), 'slip.png');
  form.append('transferredAt', bkkNow());
  const s = await member('POST', `/api/v1/orders/${no}/slip`, undefined, { form });
  assert.equal(s.status, 200, JSON.stringify(s.body));
}
const stockOf = async () => db.queryOne('SELECT i.quantity_on_hand AS onHand, i.quantity_reserved AS reserved, p.sold_count AS sold FROM inventory i JOIN products p ON p.id = ? WHERE i.variant_id = ?', [sale.product_id, sale.id]);

test('8.2 สลิป private: ผู้ดูแลเปิดได้ (no-store) · สมาชิก 403 · ปฏิเสธ → ลูกค้าแนบใหม่ → อนุมัติ → ตัดสต็อก + คะแนน', async () => {
  const member = await login(accounts.member);
  const admin = await login(accounts.admin);
  const before = await stockOf();
  const no = await placeOrder(member);

  const list = await admin('GET', `/api/v1/admin/orders?payment_status=pending_review&q=${no}`);
  assert.deepEqual(list.body.data.map((o) => o.orderNumber), [no]);
  let d = (await admin('GET', `/api/v1/admin/orders/${no}`)).body.data;
  assert.equal(d.allowed.approve, true);
  const slip = await admin('GET', d.payments[0].slipUrl);
  assert.equal(slip.status, 200);
  assert.equal(slip.headers.get('content-type'), 'image/png');
  assert.match(slip.headers.get('cache-control'), /no-store/);
  assert.deepEqual(slip.body, PNG);
  assert.equal((await member('GET', d.payments[0].slipUrl)).status, 403);
  assert.equal((await member('POST', `/api/v1/admin/orders/${no}/approve`, {})).status, 403);

  assert.equal((await admin('POST', `/api/v1/admin/orders/${no}/reject`, { reason: 'x' })).status, 422);
  const rej = await admin('POST', `/api/v1/admin/orders/${no}/reject`, { reason: 'ยอดในสลิปไม่ตรง' });
  assert.equal(rej.status, 200, JSON.stringify(rej.body));
  const mine = (await member('GET', `/api/v1/orders/${no}`)).body.data.order;
  assert.deepEqual([mine.paymentStatus, mine.payment.rejectReason, mine.canSubmitSlip], ['rejected', 'ยอดในสลิปไม่ตรง', true]);
  await uploadSlip(member, no);

  const ok = await admin('POST', `/api/v1/admin/orders/${no}/approve`, {});
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  d = ok.body.data;
  assert.deepEqual([d.status, d.paymentStatus], ['paid', 'paid']);
  assert.ok(d.totals.pointsEarned > 0);
  const after = await stockOf();
  assert.deepEqual([Number(after.onHand), Number(after.reserved), Number(after.sold)], [Number(before.onHand) - 1, Number(before.reserved), Number(before.sold) + 1]);
  const pts = await db.queryOne("SELECT points FROM point_transactions WHERE user_id = ? AND type = 'earn'", [ids.member]);
  assert.equal(Number(pts.points), d.totals.pointsEarned);
  assert.equal((await admin('POST', `/api/v1/admin/orders/${no}/approve`, {})).status, 409);

  // จัดเตรียม → จัดส่ง (ต้องมีขนส่ง+เลขพัสดุ) → ได้รับ → สำเร็จ
  assert.equal((await admin('POST', `/api/v1/admin/orders/${no}/status`, { to: 'shipped', carrier: 'Kerry', trackingNumber: 'K1' })).status, 409);
  assert.equal((await admin('POST', `/api/v1/admin/orders/${no}/status`, { to: 'processing' })).status, 200);
  assert.equal((await admin('POST', `/api/v1/admin/orders/${no}/status`, { to: 'shipped', carrier: 'Kerry' })).status, 422);
  const shipped = await admin('POST', `/api/v1/admin/orders/${no}/status`, { to: 'shipped', carrier: 'Kerry Express', trackingNumber: 'kex-123' });
  assert.equal(shipped.body.data.shipping.trackingNumber, 'KEX-123');
  assert.equal((await admin('POST', `/api/v1/admin/orders/${no}/status`, { to: 'delivered' })).status, 200);
  const done = await admin('POST', `/api/v1/admin/orders/${no}/status`, { to: 'completed' });
  assert.equal(done.body.data.status, 'completed');
  assert.equal((await admin('PATCH', `/api/v1/admin/orders/${no}/note`, { adminNote: 'ทดสอบหมายเหตุ' })).body.data.adminNote, 'ทดสอบหมายเหตุ');

  const logs = await db.query('SELECT action FROM admin_activity_logs WHERE admin_id = ? ORDER BY id', [ids.admin]);
  for (const a of ['payment.reject', 'payment.approve', 'order.status', 'order.note']) assert.ok(logs.some((l) => l.action === a), a);
});

test('8.2 ยกเลิกคำสั่งซื้อที่ยังไม่ชำระ → คืนสต็อกที่กันไว้ · ชำระแล้วยกเลิกไม่ได้', async () => {
  const member = await login(accounts.member);
  const admin = await login(accounts.admin);
  const before = await stockOf();
  const no = await placeOrder(member, { slip: false });
  assert.equal(Number((await stockOf()).reserved), Number(before.reserved) + 1);
  const c = await admin('POST', `/api/v1/admin/orders/${no}/cancel`, { reason: 'ลูกค้าแจ้งยกเลิก' });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.equal(c.body.data.status, 'cancelled');
  assert.equal(Number((await stockOf()).reserved), Number(before.reserved));
  assert.equal((await admin('POST', `/api/v1/admin/orders/${no}/cancel`, { reason: 'ซ้ำอีกครั้ง' })).status, 409);
  assert.equal((await admin('GET', '/api/v1/admin/orders?from=2026-12-01&to=2026-11-01')).status, 422);
  assert.equal((await admin('GET', '/api/v1/admin/orders/DX000000AAAAA')).status, 404);
});
// ---------------------------------------------------------------- 8.3
async function book(member) {
  const slots = (await member('GET', '/api/v1/bookings/slots')).body.data;
  const day = slots.days.find((d) => d.slots.some((s) => s.available));
  const slot = day.slots.find((s) => s.available);
  const r = await member('POST', '/api/v1/bookings', { variantId: sale.id, quantity: 1, pickupDate: day.date, pickupTime: slot.time });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.data.booking.bookingNumber;
}

test('8.3 การจอง: ยืนยัน → พร้อมให้ลอง → รับสินค้า = คำสั่งซื้อรับที่ร้าน (ขายสต็อกที่จองไว้ + คะแนน) · ยกเลิกคืนสต็อก', async () => {
  const member = await login(accounts.member);
  const admin = await login(accounts.admin);
  const before = await stockOf();
  const a = await book(member);
  const b = await book(member);
  assert.equal(Number((await stockOf()).reserved), Number(before.reserved) + 2);

  const list = await admin('GET', `/api/v1/admin/bookings?status=pending&q=${a}`);
  assert.deepEqual(list.body.data.map((x) => x.bookingNumber), [a]);
  assert.equal((await member('POST', `/api/v1/admin/bookings/${a}/confirm`, {})).status, 403);
  assert.equal((await admin('POST', `/api/v1/admin/bookings/${a}/complete`, {})).status, 409);
  assert.equal((await admin('POST', `/api/v1/admin/bookings/${a}/confirm`, {})).body.data.booking.status, 'confirmed');
  assert.equal((await admin('POST', `/api/v1/admin/bookings/${a}/ready`, {})).body.data.booking.status, 'ready');
  assert.equal((await admin('POST', `/api/v1/admin/bookings/${a}/no-show`, {})).status, 409); // ยังไม่ถึงเวลานัด
  const done = await admin('POST', `/api/v1/admin/bookings/${a}/complete`, {});
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal(done.body.data.booking.status, 'completed');
  const o = (await admin('GET', `/api/v1/admin/orders/${done.body.data.orderNumber}`)).body.data;
  assert.deepEqual([o.channel, o.status, o.paymentStatus, o.payments[0].method, o.bookingNumber], ['store_pickup', 'completed', 'paid', 'pay_at_store', a]);
  assert.equal((await admin('POST', `/api/v1/admin/bookings/${a}/complete`, {})).status, 409);

  assert.equal((await admin('POST', `/api/v1/admin/bookings/${b}/cancel`, { reason: 'x' })).status, 422);
  const c = await admin('POST', `/api/v1/admin/bookings/${b}/cancel`, { reason: 'สินค้าชำรุด' });
  assert.equal(c.body.data.booking.status, 'cancelled');

  const after = await stockOf();
  assert.deepEqual([Number(after.onHand), Number(after.reserved), Number(after.sold)], [Number(before.onHand) - 1, Number(before.reserved), Number(before.sold) + 1]);
  const mine = (await member('GET', '/api/v1/bookings')).body.data.bookings;
  assert.equal(mine.find((x) => x.bookingNumber === b).cancelReason, 'ร้านยกเลิก: สินค้าชำรุด');
});
// ---------------------------------------------------------------- 8.4
test('8.4 แคตตาล็อก: สินค้า → สี → ไซซ์ + สต็อก → รูป (ไฟล์จริง) → เปิดขาย → หน้าร้านเห็น · แบรนด์ · แบนเนอร์ (ลบข้อมูล/ไฟล์ทดสอบเมื่อจบ)', async () => {
  const admin = await login(accounts.admin);
  const slug = `it8-${stamp}`;
  let productId = null;
  let brandId = null;
  const files = [];
  try {
    const p = await admin('POST', '/api/v1/admin/products', {
      name: `IT8 Product ${stamp}`, slug, brandId: 1, categoryId: 1, model: 'IT8', basePrice: 3000, salePrice: 2500, status: 'draft',
    });
    assert.equal(p.status, 201, JSON.stringify(p.body));
    productId = p.body.data.product.id;
    assert.equal((await admin('POST', '/api/v1/admin/products', { name: 'dup', slug, brandId: 1, categoryId: 1, model: 'x', basePrice: 1 })).status, 409);
    assert.equal((await admin('POST', '/api/v1/admin/products', { name: 'bad', slug: `${slug}-b`, brandId: 1, categoryId: 1, model: 'x', basePrice: 100, salePrice: 100 })).status, 422);

    const c = await admin('POST', `/api/v1/admin/products/${productId}/colors`, { name: 'IT Black', code: 'ITBLK', hex: '#111111', family: 'black' });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    const color = c.body.data.colors[0];
    const sizeIds = c.body.data.options.sizes.slice(5, 7).map((s) => s.id);
    const v = await admin('POST', `/api/v1/admin/colors/${color.id}/variants`, { sizeIds, initialStock: 3 });
    assert.equal(v.status, 201, JSON.stringify(v.body));
    const variants = v.body.data.colors[0].variants;
    assert.deepEqual(variants.map((x) => x.onHand), [3, 3]);
    assert.match(variants[0].sku, new RegExp(`^DX-${String(productId).padStart(4, '0')}-ITBLK-\\d+$`));
    assert.equal((await admin('POST', `/api/v1/admin/variants/${variants[0].id}/restock`, { quantity: 2 })).body.data.variant.onHand, 5);
    assert.equal((await admin('POST', `/api/v1/admin/variants/${variants[0].id}/adjust`, { quantityOnHand: 4, note: 'นับสต็อก IT' })).body.data.variant.onHand, 4);
    assert.equal((await admin('GET', `/api/v1/admin/variants/${variants[0].id}/movements`)).body.data.items.length, 3);

    const form = new FormData();
    form.append('images', new Blob([PNG], { type: 'image/png' }), 'it.png');
    form.append('colorId', String(color.id));
    const up = await admin('POST', `/api/v1/admin/products/${productId}/images`, undefined, { form });
    assert.equal(up.status, 201, JSON.stringify(up.body));
    const img = up.body.data.colors[0].images[0];
    assert.equal(img.isPrimary, true);
    const rel = decodeURIComponent(img.url.replace('/uploads/', ''));
    files.push(rel);
    const { openStoredFile } = require('../../server/middleware/upload'); // ดิสก์ (XAMPP) หรือ Vercel Blob ตาม STORAGE_DRIVER
    const stored = await openStoredFile(rel, 'public');
    assert.ok(stored, 'ไฟล์ถูกเขียนจริง');
    stored.stream.destroy();
    assert.equal((await fetch(`${base}${img.url}`)).status, 200);
    const fake = new FormData();
    fake.append('images', new Blob([Buffer.from('<svg/>')], { type: 'image/png' }), 'x.png');
    assert.equal((await admin('POST', `/api/v1/admin/products/${productId}/images`, undefined, { form: fake })).status, 415);

    assert.equal((await fetch(`${base}/api/v1/products/${slug}`)).status, 404); // ยังเป็นฉบับร่าง
    await admin('PUT', `/api/v1/admin/products/${productId}`, {
      name: `IT8 Product ${stamp}`, slug, brandId: 1, categoryId: 1, model: 'IT8', basePrice: 3000, salePrice: 2500, status: 'active',
    });
    const shop = await (await fetch(`${base}/api/v1/products/${slug}`)).json();
    assert.equal(shop.data.price.effective, 2500);
    assert.equal(shop.data.colors[0].images[0].url, img.url);
    assert.equal(shop.data.colors[0].sizes.length, 2);

    const del = await admin('DELETE', `/api/v1/admin/images/${img.id}`);
    assert.equal(del.status, 200);
    assert.equal(await openStoredFile(rel, 'public'), null, 'ลบไฟล์แล้ว');

    const b = await admin('POST', '/api/v1/admin/brands', { name: `IT8 Brand ${stamp}`, slug: `it8-brand-${stamp}` });
    assert.equal(b.status, 201, JSON.stringify(b.body));
    brandId = b.body.data.find((x) => x.slug === `it8-brand-${stamp}`).id;
    assert.equal((await admin('DELETE', '/api/v1/admin/brands/1')).status, 409);
    assert.equal((await admin('DELETE', `/api/v1/admin/brands/${brandId}`)).status, 200);
    brandId = null;

    // ลบแบรนด์ที่มีสินค้า: ย้ายสินค้าไปแบรนด์อื่นก่อน (?moveTo=) — สินค้าไม่หาย (MySQL FK + transaction จริง)
    const b2 = await admin('POST', '/api/v1/admin/brands', { name: `IT8 Move ${stamp}`, slug: `it8-move-${stamp}` });
    brandId = b2.body.data.find((x) => x.slug === `it8-move-${stamp}`).id;
    await admin('PUT', `/api/v1/admin/products/${productId}`, {
      name: `IT8 Product ${stamp}`, slug, brandId, categoryId: 1, model: 'IT8', basePrice: 3000, salePrice: 2500, status: 'active',
    });
    assert.equal((await admin('DELETE', `/api/v1/admin/brands/${brandId}`)).status, 409);
    assert.equal((await admin('DELETE', `/api/v1/admin/brands/${brandId}?moveTo=${brandId}`)).status, 422);
    assert.equal((await admin('DELETE', `/api/v1/admin/brands/${brandId}?moveTo=abc`)).status, 422);
    const mv = await admin('DELETE', `/api/v1/admin/brands/${brandId}?moveTo=1`);
    assert.equal(mv.status, 200, JSON.stringify(mv.body));
    assert.deepEqual([mv.body.meta.moved.products, mv.body.meta.moved.to.id], [1, 1]);
    brandId = null;
    assert.equal((await admin('GET', `/api/v1/admin/products/${productId}`)).body.data.product.brandId, 1);

    const bf = new FormData();
    bf.append('image', new Blob([PNG], { type: 'image/png' }), 'banner.png');
    bf.append('title', `IT8 Banner ${stamp}`);
    bf.append('linkUrl', 'https://evil.example');
    assert.equal((await admin('POST', '/api/v1/admin/banners', undefined, { form: bf })).status, 422);
    bf.set('linkUrl', '/shop');
    const bn = await admin('POST', '/api/v1/admin/banners', undefined, { form: bf });
    assert.equal(bn.status, 201, JSON.stringify(bn.body));
    const banner = bn.body.data.find((x) => x.title === `IT8 Banner ${stamp}`);
    files.push(decodeURIComponent(banner.image.url.replace('/uploads/', '')));
    const home = await (await fetch(`${base}/api/v1/catalog/home`)).json();
    assert.ok(home.data.banners.some((x) => x.title === `IT8 Banner ${stamp}`));
    assert.equal((await admin('DELETE', `/api/v1/admin/banners/${banner.id}`)).status, 200);
  } finally {
    if (productId) {
      const media = await db.query('SELECT m.id, m.file_path FROM product_images pi JOIN media_files m ON m.id = pi.media_id WHERE pi.product_id = ?', [productId]);
      await db.query('DELETE FROM products WHERE id = ?', [productId]); // cascade: สี, SKU, inventory, movements, product_images
      for (const m of media) { await db.query('DELETE FROM media_files WHERE id = ?', [m.id]); files.push(m.file_path); }
    }
    if (brandId) await db.query('DELETE FROM brands WHERE id = ?', [brandId]);
    const { removeStoredFile } = require('../../server/middleware/upload');
    for (const rel of files) await removeStoredFile(rel, 'public').catch(() => {});
    await db.query("DELETE FROM media_files WHERE uploaded_by = ? AND context IN ('product','banner')", [ids.admin]);
  }
});
// ---------------------------------------------------------------- 8.7
test('8.7 ลบสินค้า: ไม่เคยขาย → ลบถาวร (CASCADE บน MySQL ครบ) · มีคำสั่งซื้อ → เก็บเข้าคลัง ประวัติคงเดิม', async () => {
  const admin = await login(accounts.admin);
  const member = await login(accounts.member);
  const slug = `it87-${stamp}`;
  const name = `IT87 Delete ${stamp}`;
  let productId = null;
  let archived = null;
  const files = [];
  try {
    // ---- สินค้าใหม่: สี + ไซซ์ + รูป + ในตะกร้า/รายการโปรดของสมาชิก + เงื่อนไขโปรโมชั่น
    const p = await admin('POST', '/api/v1/admin/products', { name, slug, brandId: 1, categoryId: 1, model: 'IT87', basePrice: 2000, status: 'active' });
    assert.equal(p.status, 201, JSON.stringify(p.body));
    productId = p.body.data.product.id;
    const c = await admin('POST', `/api/v1/admin/products/${productId}/colors`, { name: 'IT87 Black', code: 'IT87B', hex: '#111111', family: 'black' });
    const color = c.body.data.colors[0];
    const v = await admin('POST', `/api/v1/admin/colors/${color.id}/variants`, { sizeIds: c.body.data.options.sizes.slice(5, 7).map((s) => s.id), initialStock: 2 });
    const variantId = v.body.data.colors[0].variants[0].id;
    const form = new FormData();
    form.append('images', new Blob([PNG], { type: 'image/png' }), 'it87.png');
    form.append('colorId', String(color.id));
    const up = await admin('POST', `/api/v1/admin/products/${productId}/images`, undefined, { form });
    assert.equal(up.status, 201, JSON.stringify(up.body));
    const imageFile = decodeURIComponent(up.body.data.colors[0].images[0].url.replace('/uploads/', ''));
    files.push(imageFile);
    assert.equal((await member('POST', '/api/v1/cart/items', { variantId, quantity: 1 })).status, 201);
    assert.equal((await member('POST', '/api/v1/account/wishlist', { productId })).status < 300, true);
    const promo = await db.queryOne('SELECT id FROM promotions ORDER BY id LIMIT 1');
    if (promo) await db.query('INSERT INTO promotion_targets (promotion_id, product_id) VALUES (?, ?)', [promo.id, productId]);

    const impact = await admin('GET', `/api/v1/admin/products/${productId}/deletion-impact`);
    assert.equal(impact.status, 200, JSON.stringify(impact.body));
    assert.equal(impact.body.data.action, 'delete');
    assert.equal(impact.body.data.impact.carts, 1);
    assert.equal((await member('GET', `/api/v1/admin/products/${productId}/deletion-impact`)).status, 403, 'สมาชิกห้ามเรียก');
    assert.equal((await member('DELETE', `/api/v1/admin/products/${productId}`, {})).status, 403);
    assert.equal((await admin('DELETE', `/api/v1/admin/products/${productId}`, { confirmName: 'ผิด' })).status, 422);

    const del = await admin('DELETE', `/api/v1/admin/products/${productId}`, { confirmName: name });
    assert.equal(del.status, 200, JSON.stringify(del.body));
    assert.equal(del.body.data.result, 'deleted');
    for (const [table, col] of [['products', 'id'], ['product_colors', 'product_id'], ['product_variants', 'product_id'], ['product_images', 'product_id'], ['wishlists', 'product_id'], ['promotion_targets', 'product_id']]) {
      assert.equal((await db.queryOne(`SELECT COUNT(*) AS n FROM ${table} WHERE ${col} = ?`, [productId])).n, 0, `${table} ยังเหลือ`);
    }
    for (const table of ['cart_items', 'inventory', 'inventory_movements']) {
      assert.equal((await db.queryOne(`SELECT COUNT(*) AS n FROM ${table} WHERE variant_id = ?`, [variantId])).n, 0, `${table} ยังเหลือ`);
    }
    assert.equal((await fetch(`${base}/uploads/${imageFile}`)).status, 404, 'ไฟล์รูปต้องถูกลบ');
    assert.equal((await fetch(`${base}/api/v1/products/${slug}`)).status, 404);
    assert.equal((await admin('GET', `/api/v1/admin/products/${productId}`)).status, 404);
    productId = null;

    // ---- สินค้าที่มีคำสั่งซื้อ → เก็บเข้าคลัง (คืนสถานะเดิมตอนจบ)
    const row = await db.queryOne(
      "SELECT oi.product_id, p.status, p.slug FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE p.status = 'active' ORDER BY oi.id LIMIT 1");
    if (!row) return; // ฐานข้อมูลไม่มีคำสั่งซื้อเลย (ไม่ได้ติดตั้ง demo) — ส่วนลบถาวรทดสอบแล้ว
    archived = row;
    const before = await db.queryOne('SELECT COUNT(*) AS n, COALESCE(SUM(line_total), 0) AS s FROM order_items WHERE product_id = ?', [row.product_id]);
    const ar = await admin('DELETE', `/api/v1/admin/products/${row.product_id}`, {});
    assert.equal(ar.status, 200, JSON.stringify(ar.body));
    assert.equal(ar.body.data.result, 'archived');
    assert.deepEqual(await db.queryOne('SELECT COUNT(*) AS n, COALESCE(SUM(line_total), 0) AS s FROM order_items WHERE product_id = ?', [row.product_id]), before, 'ประวัติคำสั่งซื้อต้องเหมือนเดิม');
    assert.equal((await fetch(`${base}/api/v1/products/${row.slug}`)).status, 404);
    const list = await (await fetch(`${base}/api/v1/products?pageSize=48`)).json();
    assert.ok(!list.data.some((x) => x.id === row.product_id));
    const rs = await admin('POST', `/api/v1/admin/products/${row.product_id}/restore`);
    assert.equal(rs.status, 200);
    assert.equal(rs.body.data.product.status, 'draft');
  } finally {
    if (productId) await db.query('DELETE FROM products WHERE id = ?', [productId]);
    if (archived) await db.query('UPDATE products SET status = ? WHERE id = ?', [archived.status, archived.product_id]);
    const { removeStoredFile } = require('../../server/middleware/upload');
    for (const rel of files) await removeStoredFile(rel, 'public').catch(() => {});
    await db.query("DELETE FROM media_files WHERE uploaded_by = ? AND context = 'product'", [ids.admin]);
  }
});

// ---------------------------------------------------------------- 8.8
test('8.8 รูปหมวดหมู่: อัปโหลด PNG (ไฟล์จริง) → หน้าร้านเห็น · GIF 415 · เปลี่ยนรูปแล้วไฟล์เก่าหาย · ลบรูป', async () => {
  const admin = await login(accounts.admin);
  const member = await login(accounts.member);
  const cat = await db.queryOne('SELECT id, slug, image_media_id FROM categories WHERE is_active = 1 ORDER BY sort_order, id LIMIT 1');
  const original = cat.image_media_id; // ร้านอาจมีรูปจริงอยู่แล้ว → คืนค่าเดิมตอนจบ
  const files = [];
  const upload = (buf, type, name) => {
    const form = new FormData();
    form.append('image', new Blob([buf], { type }), name);
    return admin('POST', `/api/v1/admin/categories/${cat.id}/image`, undefined, { form });
  };
  const GIF = Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64');
  try {
    if (original) await db.query('UPDATE categories SET image_media_id = NULL WHERE id = ?', [cat.id]); // กันไม่ให้ test ลบไฟล์จริงของร้าน
    assert.equal((await member('POST', `/api/v1/admin/categories/${cat.id}/image`)).status, 403);
    const gif = await upload(GIF, 'image/gif', 'c.gif');
    assert.equal(gif.status, 415, JSON.stringify(gif.body));

    const up = await upload(PNG, 'image/png', 'cat.png');
    assert.equal(up.status, 200, JSON.stringify(up.body));
    const url1 = up.body.data.find((c) => c.id === cat.id).image.url;
    files.push(decodeURIComponent(url1.replace('/uploads/', '')));
    assert.equal((await fetch(`${base}${url1}`)).status, 200);
    const store = await (await fetch(`${base}/api/v1/categories`)).json();
    assert.equal(store.data.find((c) => c.id === cat.id).image.url, url1, 'หน้าร้านต้องได้รูปจริง');
    assert.equal((await db.queryOne("SELECT context, visibility FROM media_files mf JOIN categories c ON c.image_media_id = mf.id WHERE c.id = ?", [cat.id])).context, 'category');

    const up2 = await upload(PNG, 'image/png', 'cat2.png');
    const url2 = up2.body.data.find((c) => c.id === cat.id).image.url;
    files.push(decodeURIComponent(url2.replace('/uploads/', '')));
    assert.notEqual(url2, url1);
    assert.equal((await fetch(`${base}${url1}`)).status, 404, 'ไฟล์เก่าต้องถูกลบ');

    const del = await admin('DELETE', `/api/v1/admin/categories/${cat.id}/image`);
    assert.equal(del.status, 200);
    assert.equal(del.body.data.find((c) => c.id === cat.id).image, null);
    assert.equal((await fetch(`${base}${url2}`)).status, 404);
    assert.equal((await admin('DELETE', `/api/v1/admin/categories/${cat.id}/image`)).status, 404);
  } finally {
    const cur = await db.queryOne('SELECT image_media_id FROM categories WHERE id = ?', [cat.id]);
    if (cur.image_media_id && cur.image_media_id !== original) {
      await db.query('UPDATE categories SET image_media_id = NULL WHERE id = ?', [cat.id]);
      await db.query('DELETE FROM media_files WHERE id = ?', [cur.image_media_id]);
    }
    if (original) await db.query('UPDATE categories SET image_media_id = ? WHERE id = ?', [original, cat.id]);
    const { removeStoredFile } = require('../../server/middleware/upload');
    for (const rel of files) await removeStoredFile(rel, 'public').catch(() => {});
    await db.query("DELETE FROM media_files WHERE uploaded_by = ? AND context = 'category'", [ids.admin]);
  }
});

// ---------------------------------------------------------------- 8.5
test('8.5 สมาชิก (ระงับ = เข้าระบบไม่ได้ทันที · ปรับคะแนน) · โปรโมชั่นมีผลกับ checkout · ยกเลิกการแลกคืนคะแนน · ข้อความติดต่อ', async () => {
  const admin = await login(accounts.admin);
  const member = await login(accounts.member);
  let promoId = null;
  let rewardId = null;
  try {
    // ปรับคะแนน (ชุดทดสอบก่อนหน้าอาจให้คะแนนสมาชิกนี้แล้ว → เทียบจากยอดเริ่มต้น)
    const start = (await admin('GET', `/api/v1/admin/members/${ids.member}`)).body.data.loyalty.balance;
    let d = await admin('POST', `/api/v1/admin/members/${ids.member}/points`, { points: 500, reason: 'ทดสอบ IT8' });
    assert.equal(d.status, 200, JSON.stringify(d.body));
    assert.equal(d.body.data.loyalty.balance, start + 500);
    assert.equal((await admin('POST', `/api/v1/admin/members/${ids.member}/points`, { points: -(start + 501), reason: 'หักเกิน' })).status, 409);
    assert.equal((await admin('POST', `/api/v1/admin/members/${ids.admin}/status`, { status: 'suspended', reason: 'ทดสอบ' })).status, 403);
    // ระงับ → token เดิมใช้ไม่ได้ + login ไม่ได้ → เปิดคืน
    d = await admin('POST', `/api/v1/admin/members/${ids.member}/status`, { status: 'suspended', reason: 'ทดสอบระงับ' });
    assert.equal(d.body.data.member.status, 'suspended');
    const old = await member('GET', '/api/v1/account'); // token เดิม → ถูกปฏิเสธทันที
    assert.deepEqual([old.status, old.body.error.code], [403, 'ACCOUNT_SUSPENDED']);
    const blocked = await client()('POST', '/api/v1/auth/login', { email: accounts.member, password: PASSWORD });
    assert.equal(blocked.status, 403);
    await admin('POST', `/api/v1/admin/members/${ids.member}/status`, { status: 'active', reason: 'ทดสอบเปิด' });
    const m2 = await login(accounts.member);

    // โปรโมชั่น (เฉพาะสินค้า sale) → checkout ใช้ได้ → ปิด → ใช้ไม่ได้
    const code = `IT${String(stamp).slice(-8)}`;
    const p = await admin('POST', '/api/v1/admin/promotions', {
      name: 'IT8 promo', code, discountType: 'fixed', discountValue: 100, minOrder: 0, appliesTo: 'targets', productIds: [sale.product_id],
      startsAt: '2026-01-01 00:00', endsAt: '2030-12-31 23:59', usageLimitTotal: 5, isActive: true,
    });
    assert.equal(p.status, 201, JSON.stringify(p.body));
    promoId = p.body.data.promotion.id;
    assert.equal((await admin('POST', '/api/v1/admin/promotions', { name: 'dup', code, discountType: 'fixed', discountValue: 1, startsAt: '2026-01-01 00:00', endsAt: '2030-01-01 00:00' })).status, 409);
    await m2('POST', '/api/v1/cart/items', { variantId: sale.id, quantity: 1 });
    const q = await m2('POST', '/api/v1/checkout/quote', { promoCode: code });
    assert.equal(q.status, 200, JSON.stringify(q.body));
    assert.equal(q.body.data.promotionDiscount, 100);
    await admin('PUT', `/api/v1/admin/promotions/${promoId}`, { ...p.body.data.promotion, productIds: [sale.product_id], categoryIds: [], brandIds: [], startsAt: '2026-01-01 00:00', endsAt: '2030-12-31 23:59', isActive: false });
    assert.equal((await m2('POST', '/api/v1/checkout/quote', { promoCode: code })).status, 422);
    const cartItems = (await m2('GET', '/api/v1/cart')).body.data.items;
    for (const it of cartItems) await m2('DELETE', `/api/v1/cart/items/${it.id}`);
    const del = await admin('DELETE', `/api/v1/admin/promotions/${promoId}`);
    assert.deepEqual([del.status, del.body.data.soft], [200, false]);
    promoId = null;

    // ของรางวัล → แลก → ยกเลิก (คืนคะแนน)
    const rw = await admin('POST', '/api/v1/admin/rewards', { name: `IT8 reward ${stamp}`, rewardType: 'item', pointsRequired: 200, stockQuantity: 3 });
    assert.equal(rw.status, 201, JSON.stringify(rw.body));
    rewardId = rw.body.data.find((r) => r.name === `IT8 reward ${stamp}`).id;
    const red = await m2('POST', `/api/v1/rewards/${rewardId}/redeem`, {});
    assert.equal(red.status, 201, JSON.stringify(red.body));
    const list = await admin('GET', `/api/v1/admin/redemptions?q=${red.body.data.redemptionCode}`);
    const rid = list.body.data[0].id;
    assert.equal((await admin('POST', `/api/v1/admin/redemptions/${rid}`, { action: 'cancel' })).status, 422);
    const c = await admin('POST', `/api/v1/admin/redemptions/${rid}`, { action: 'cancel', note: 'ทดสอบคืนคะแนน' });
    assert.equal(c.body.data.redemption.status, 'cancelled');
    assert.equal((await m2('GET', '/api/v1/account/loyalty')).body.data.balance, start + 500);
    assert.equal((await admin('DELETE', `/api/v1/admin/rewards/${rewardId}`)).status, 409);

    // ข้อความติดต่อ
    const ct = await client()('POST', '/api/v1/contacts', { name: 'IT8 ลูกค้า', email: 'it8@example.test', subject: 'IT8 ทดสอบ', message: 'ข้อความทดสอบจาก integration' });
    if (ct.status === 201) {
      const ticket = ct.body.data.contact.ticketNumber;
      const row = (await admin('GET', `/api/v1/admin/contacts?q=${ticket}`)).body.data[0];
      assert.equal((await admin('PATCH', `/api/v1/admin/contacts/${row.id}`, { status: 'replied' })).status, 422);
      const up = await admin('PATCH', `/api/v1/admin/contacts/${row.id}`, { status: 'replied', adminReply: 'ตอบทางอีเมลแล้ว' });
      assert.deepEqual([up.body.data.contact.status, up.body.data.contact.repliedBy], ['replied', 'ทดสอบ Phase8']);
      await db.query('DELETE FROM contacts WHERE ticket_number = ?', [ticket]);
    } else {
      assert.equal(ct.status, 429); // โควตาแบบฟอร์มติดต่อถูกใช้ไปโดย content.test.js ในรอบเดียวกัน
    }
  } finally {
    if (promoId) await db.query('DELETE FROM promotions WHERE id = ?', [promoId]);
    await db.query('DELETE FROM reward_redemptions WHERE user_id = ?', [ids.member]);
    if (rewardId) await db.query('DELETE FROM rewards WHERE id = ?', [rewardId]);
  }
});
// ---------------------------------------------------------------- 8.6
test('8.6 ตั้งค่าร้าน: ตรวจค่า · มีผลกับ /settings/public · ปิดโหมดจำลองต้องยืนยัน + บัญชีจริง · เนื้อหา About/ทีมงาน (คืนค่าเดิมทั้งหมดเมื่อจบ)', async () => {
  const admin = await login(accounts.admin);
  const snapshot = await db.query('SELECT setting_key, setting_value, updated_by, updated_at FROM store_settings');
  let teamId = null;
  try {
    assert.equal((await admin('PATCH', '/api/v1/admin/settings', { values: { 'store.phone': '123' } })).status, 422);
    assert.equal((await admin('PATCH', '/api/v1/admin/settings', { values: { 'jwt.secret': 'x' } })).status, 422);
    assert.equal((await admin('PATCH', '/api/v1/admin/settings', { values: { 'store.map_embed_url': 'https://evil.example/x' } })).status, 422);
    const ok = await admin('PATCH', '/api/v1/admin/settings', { values: { 'store.line_id': '@it8test', 'shipping.flat_fee': 77 } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const pub = (await (await fetch(`${base}/api/v1/settings/public`)).json()).data;
    assert.deepEqual([pub['store.line_id'], pub['shipping.flat_fee']], ['@it8test', 77]);
    const list = await admin('GET', '/api/v1/admin/settings');
    if (list.body.data.status.demoMode) {
      assert.equal((await admin('PATCH', '/api/v1/admin/settings', { values: { 'payment.demo_mode': false } })).status, 422);
    }

    const t = await admin('POST', '/api/v1/admin/team', { name: `IT8 ${stamp}`, roleTitle: 'ทดสอบ' });
    assert.equal(t.status, 201, JSON.stringify(t.body));
    teamId = t.body.data.find((m) => m.name === `IT8 ${stamp}`).id;
    const about = (await (await fetch(`${base}/api/v1/pages/about`)).json()).data;
    assert.ok(about.team.some((m) => m.name === `IT8 ${stamp}`));
    assert.equal((await admin('DELETE', `/api/v1/admin/team/${teamId}`)).status, 200);
    teamId = null;
  } finally {
    for (const s of snapshot) {
      await db.query('UPDATE store_settings SET setting_value = ?, updated_by = ?, updated_at = ? WHERE setting_key = ?', [s.setting_value, s.updated_by, s.updated_at, s.setting_key]);
    }
    if (teamId) await db.query('DELETE FROM team_members WHERE id = ?', [teamId]);
  }
});

test('เพลง Intro: อัปโหลด WAV (ไฟล์จริง) → /settings/public · เสิร์ฟ audio/wav · ไฟล์ปลอม 415 · ความดัง · ลบ (คืนค่าเดิมเมื่อจบ)', async () => {
  const admin = await login(accounts.admin);
  const keys = ['intro.music', 'intro.music_file', 'intro.music_enabled', 'intro.music_volume'];
  const snapshot = await db.query(`SELECT * FROM store_settings WHERE setting_key IN (${keys.map(() => '?').join(',')})`, keys);
  const tone = (() => { // WAV 8 kHz mono 0.5 วินาที
    const data = Buffer.alloc(8000);
    const h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
    h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(8000, 24); h.writeUInt32LE(16000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
    h.write('data', 36); h.writeUInt32LE(data.length, 40);
    return Buffer.concat([h, data]);
  })();
  let uploaded = null;
  try {
    const fake = new FormData();
    fake.append('audio', new Blob([Buffer.from('<html><script>x</script>')], { type: 'audio/mpeg' }), 'fake.mp3');
    assert.equal((await admin('POST', '/api/v1/admin/settings/intro-music', undefined, { form: fake })).status, 415);

    const form = new FormData();
    form.append('audio', new Blob([tone], { type: 'audio/wav' }), 'it-tone.wav');
    const up = await admin('POST', '/api/v1/admin/settings/intro-music', undefined, { form });
    assert.equal(up.status, 200, JSON.stringify(up.body));
    uploaded = up.body.data.introMusic.url.replace('/uploads/', '');
    assert.equal(up.body.data.introMusic.name, 'it-tone.wav');
    const file = await fetch(`${base}${up.body.data.introMusic.url}`);
    assert.equal(file.status, 200);
    assert.match(file.headers.get('content-type'), /audio\/(x-)?wav/);
    const pub = (await (await fetch(`${base}/api/v1/settings/public`)).json()).data;
    assert.deepEqual([pub['intro.music'], pub['intro.music_enabled'], pub['intro.music_file']], [uploaded, true, undefined]);

    assert.equal((await admin('PATCH', '/api/v1/admin/settings', { values: { 'intro.music_volume': 0 } })).status, 422);
    assert.equal((await admin('PATCH', '/api/v1/admin/settings', { values: { 'intro.music_volume': 40 } })).status, 200);
    assert.equal((await (await fetch(`${base}/api/v1/settings/public`)).json()).data['intro.music_volume'], 40);

    assert.equal((await admin('DELETE', '/api/v1/admin/settings/intro-music')).status, 200);
    assert.equal((await fetch(`${base}/uploads/${uploaded}`)).status, 404, 'ไฟล์ถูกลบ');
    uploaded = null;
    assert.equal((await admin('DELETE', '/api/v1/admin/settings/intro-music')).status, 404);
  } finally {
    await db.query(`DELETE FROM store_settings WHERE setting_key IN (${keys.map(() => '?').join(',')})`, keys);
    for (const s of snapshot) {
      await db.query('INSERT INTO store_settings (setting_key, setting_value, value_type, group_name, is_public, description, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [s.setting_key, s.setting_value, s.value_type, s.group_name, s.is_public, s.description, s.updated_by, s.updated_at]);
    }
    if (uploaded) await require('../../server/middleware/upload').removeStoredFile(uploaded, 'public').catch(() => {});
  }
});
// ---------------------------------------------------------------- 9.1
test('9.1 รายงานยอดขาย: ตัวเลข/รายวันตรงกับ SQL บน MySQL (DATE + timezone ร้าน) · CSV มี BOM · ช่วงผิด 422', async () => {
  const admin = await login(accounts.admin);
  const r = await admin('GET', '/api/v1/admin/reports/sales?preset=90d&group=day');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const d = r.body.data;
  const params = [`${d.range.from} 00:00:00`, `${d.range.to} 23:59:59`];
  const [row] = await db.query("SELECT COUNT(*) AS n, COALESCE(SUM(total_amount), 0) AS revenue FROM orders WHERE payment_status = 'paid' AND paid_at BETWEEN ? AND ?", params);
  assert.equal(d.summary.orders, Number(row.n));
  assert.equal(d.summary.revenue.toFixed(2), Number(row.revenue).toFixed(2));
  assert.equal(d.series.length, d.range.days);
  const days = await db.query("SELECT DATE_FORMAT(paid_at, '%Y-%m-%d') AS d, COUNT(*) AS n FROM orders WHERE payment_status = 'paid' AND paid_at BETWEEN ? AND ? GROUP BY DATE_FORMAT(paid_at, '%Y-%m-%d')", params);
  const got = Object.fromEntries(d.series.filter((b) => b.orders).map((b) => [b.key, b.orders]));
  assert.deepEqual(got, Object.fromEntries(days.map((x) => [x.d, Number(x.n)])));

  const csv = await admin('GET', `/api/v1/admin/reports/sales.csv?from=${d.range.from}&to=${d.range.to}&group=week`);
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type'), /^text\/csv/);
  assert.deepEqual([...csv.body.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.match(csv.body.toString('utf8'), /\r\nรวม,/);
  assert.equal((await admin('GET', '/api/v1/admin/reports/sales?from=2026-02-01&to=2026-01-01')).status, 422);
  const member = await login(accounts.member);
  assert.equal((await member('GET', '/api/v1/admin/reports/sales')).status, 403);
});

// ---------------------------------------------------------------- 9.2
test('9.2 รายงานสินค้าขายดี/คำสั่งซื้อ/การจอง/สมาชิก: ตัวเลขตรงกับ SQL บน MySQL · CSV ทุกตัว · สิทธิ์', async () => {
  const admin = await login(accounts.admin);
  const n = (v) => Number(v) || 0;
  const get = async (name, q = 'preset=90d&group=day') => {
    const r = await admin('GET', `/api/v1/admin/reports/${name}?${q}`);
    assert.equal(r.status, 200, `${name}: ${JSON.stringify(r.body)}`);
    return r.body.data;
  };

  // สินค้าขายดี — order_items ของคำสั่งซื้อที่ชำระแล้ว (ตาม paid_at)
  const p = await get('products');
  const range = [`${p.range.from} 00:00:00`, `${p.range.to} 23:59:59`];
  const [pt] = await db.query(`SELECT COALESCE(SUM(oi.quantity), 0) AS q, COALESCE(SUM(oi.line_total), 0) AS r, COUNT(DISTINCT oi.product_id) AS c
                                 FROM order_items oi JOIN orders o ON o.id = oi.order_id
                                WHERE o.payment_status = 'paid' AND o.paid_at BETWEEN ? AND ?`, range);
  assert.deepEqual([p.summary.items, p.summary.revenue.toFixed(2), p.summary.products], [n(pt.q), Number(pt.r).toFixed(2), n(pt.c)]);
  assert.equal(p.byBrand.reduce((s, x) => s + x.qty, 0), p.summary.items);
  assert.equal(p.bySize.reduce((s, x) => s + x.qty, 0), p.summary.items);

  // คำสั่งซื้อ — ตาม placed_at · รายวันตรงกับ DATE_FORMAT ของ MySQL
  const o = await get('orders');
  const [ot] = await db.query(`SELECT COUNT(*) AS n, SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS c,
                                      SUM(CASE WHEN payment_status = 'paid' THEN 1 ELSE 0 END) AS paid
                                 FROM orders WHERE placed_at BETWEEN ? AND ?`, range);
  assert.deepEqual([o.summary.placed, o.summary.cancelled, o.summary.paid], [n(ot.n), n(ot.c), n(ot.paid)]);
  const od = await db.query("SELECT DATE_FORMAT(placed_at, '%Y-%m-%d') AS d, COUNT(*) AS n FROM orders WHERE placed_at BETWEEN ? AND ? GROUP BY DATE_FORMAT(placed_at, '%Y-%m-%d')", range);
  assert.deepEqual(Object.fromEntries(o.series.filter((b) => b.placed).map((b) => [b.key, b.placed])), Object.fromEntries(od.map((x) => [x.d, n(x.n)])));

  // การจอง — ตามวันนัดรับ (DATE) · เวลา (TIME) แสดง HH:MM
  const b = await get('bookings');
  const bs = await db.query('SELECT status, COUNT(*) AS n FROM bookings WHERE pickup_date BETWEEN ? AND ? GROUP BY status', [b.range.from, b.range.to]);
  const want = Object.fromEntries(bs.map((x) => [x.status, n(x.n)]));
  for (const x of b.byStatus) assert.equal(x.bookings, want[x.status] || 0, `bookings ${x.status}`);
  assert.ok(b.byTime.every((x) => /^\d\d:\d\d$/.test(x.time)));
  const bd = await db.query("SELECT DATE_FORMAT(pickup_date, '%Y-%m-%d') AS d, COUNT(*) AS n FROM bookings WHERE pickup_date BETWEEN ? AND ? GROUP BY DATE_FORMAT(pickup_date, '%Y-%m-%d')", [b.range.from, b.range.to]);
  assert.deepEqual(Object.fromEntries(b.series.filter((x) => x.total).map((x) => [x.key, x.total])), Object.fromEntries(bd.map((x) => [x.d, n(x.n)])));

  // สมาชิก — สมัครใหม่ตาม created_at · ผู้ซื้อ = สมาชิกที่มีคำสั่งซื้อชำระแล้วในช่วง
  const m = await get('members');
  const [ms] = await db.query("SELECT COUNT(*) AS n FROM users WHERE role = 'member' AND created_at BETWEEN ? AND ?", range);
  const [mb] = await db.query("SELECT COUNT(DISTINCT user_id) AS n FROM orders WHERE payment_status = 'paid' AND paid_at BETWEEN ? AND ?", range);
  assert.deepEqual([m.summary.newMembers, m.summary.buyers], [n(ms.n), n(mb.n)]);
  assert.equal(m.summary.firstTimeBuyers + m.summary.returningBuyers, m.summary.buyers);

  for (const name of ['products', 'orders', 'bookings', 'members']) {
    const csv = await admin('GET', `/api/v1/admin/reports/${name}.csv?from=${p.range.from}&to=${p.range.to}`);
    assert.equal(csv.status, 200, `${name}.csv`);
    assert.match(csv.headers.get('content-type'), /^text\/csv/);
    assert.deepEqual([...csv.body.subarray(0, 3)], [0xef, 0xbb, 0xbf], `${name}.csv BOM`);
    assert.equal((await admin('GET', `/api/v1/admin/reports/${name}?preset=1y`)).status, 422);
  }
  const member = await login(accounts.member);
  for (const name of ['products', 'orders', 'bookings', 'members']) assert.equal((await member('GET', `/api/v1/admin/reports/${name}`)).status, 403);
});

// ---------------------------------------------------------------- Phase 11
test('11.2 คืนเงินคำสั่งซื้อที่ชำระแล้ว: คืนสต็อก + sold_count · หักคะแนน · payment refunded · สมาชิก 403 · ซ้ำ 409', async () => {
  const member = await login(accounts.member);
  const admin = await login(accounts.admin);
  const no = await placeOrder(member);
  const paid = await admin('POST', `/api/v1/admin/orders/${no}/approve`, {});
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  assert.deepEqual([paid.body.data.allowed.refund, paid.body.data.allowed.restockChoice], [true, false]);
  const before = await stockOf();
  const bal = Number((await db.queryOne('SELECT points_balance AS n FROM loyalty_accounts WHERE user_id = ?', [ids.member])).n);

  assert.equal((await member('POST', `/api/v1/admin/orders/${no}/refund`, { reason: 'ทดสอบสิทธิ์' })).status, 403);
  assert.equal((await admin('POST', `/api/v1/admin/orders/${no}/refund`, { reason: 'x' })).status, 422);
  const r = await admin('POST', `/api/v1/admin/orders/${no}/refund`, { reason: 'ลูกค้าขอคืนเงิน (ทดสอบ)', restock: false });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const d = r.body.data;
  assert.deepEqual([d.status, d.paymentStatus, d.payments[0].status, d.refund.restocked], ['refunded', 'refunded', 'refunded', true]);
  const after = await stockOf();
  assert.deepEqual([Number(after.onHand), Number(after.sold)], [Number(before.onHand) + 1, Number(before.sold) - 1]);
  const left = Number((await db.queryOne('SELECT points_balance AS n FROM loyalty_accounts WHERE user_id = ?', [ids.member])).n);
  assert.equal(left, bal - d.refund.pointsReversed);
  assert.equal(d.refund.pointsReversed, d.totals.pointsEarned);
  assert.equal((await admin('POST', `/api/v1/admin/orders/${no}/refund`, { reason: 'ซ้ำอีกครั้ง' })).status, 409);
  const mine = (await member('GET', `/api/v1/orders/${no}`)).body.data.order;
  assert.equal(mine.status, 'refunded');
  const log = await db.queryOne("SELECT details FROM admin_activity_logs WHERE admin_id = ? AND action = 'order.refund' ORDER BY id DESC LIMIT 1", [ids.admin]);
  assert.ok(log, 'บันทึกการทำงาน order.refund');
});

test('11.3 คะแนนหมดอายุบน MySQL: หน้าบัญชีตัดคะแนนที่หมดอายุ (FIFO) · เรียกซ้ำไม่ตัดซ้ำ', async () => {
  const member = await login(accounts.member);
  const start = Number((await db.queryOne('SELECT points_balance AS n FROM loyalty_accounts WHERE user_id = ?', [ids.member])).n);
  // ก้อนทดสอบที่หมดอายุไปแล้ว 120 คะแนน (คะแนนจากการซื้อในเทสก่อนหน้าหมดอายุอีก 1 ปี จึงไม่ถูกตัด)
  await db.query("UPDATE loyalty_accounts SET points_balance = points_balance + 120 WHERE user_id = ?", [ids.member]);
  await db.query(`INSERT INTO point_transactions (user_id, type, points, balance_after, reference_type, description, expires_at, created_at)
                  VALUES (?, 'adjust', 120, ?, 'admin', 'it11 expired lot', '2020-01-01 00:00:00', '2019-01-01 00:00:00')`, [ids.member, start + 120]);
  const spent = Number((await db.queryOne('SELECT COALESCE(SUM(-points), 0) AS n FROM point_transactions WHERE user_id = ? AND points < 0', [ids.member])).n);
  const l = (await member('GET', '/api/v1/account/loyalty')).body.data;
  const expectCut = Math.min(Math.max(0, 120 - spent), start + 120);
  assert.equal(l.balance, start + 120 - expectCut);
  if (expectCut > 0) assert.equal(l.history[0].type, 'expire');
  const again = (await member('GET', '/api/v1/account/loyalty')).body.data;
  assert.equal(again.balance, l.balance);
  assert.equal(Number((await db.queryOne("SELECT COUNT(*) AS n FROM point_transactions WHERE user_id = ? AND type = 'expire'", [ids.member])).n), expectCut > 0 ? 1 : 0);
});

test('11.4 ผู้ดูแลระบบ: ให้สิทธิ์ → เข้าแผงได้ · ถอนสิทธิ์ → ออกจากระบบทันที · ถอนตัวเอง 403 · สมาชิก 403', async () => {
  const admin = await login(accounts.admin);
  const member = await login(accounts.member);
  assert.equal((await member('GET', '/api/v1/admin/admins')).status, 403);
  assert.equal((await admin('POST', '/api/v1/admin/admins', { email: 'nobody-it11@example.test', reason: 'ทดสอบ' })).status, 404);
  const g = await admin('POST', '/api/v1/admin/admins', { email: accounts.member, reason: 'ทดสอบให้สิทธิ์' });
  assert.equal(g.status, 200, JSON.stringify(g.body));
  assert.ok(g.body.data.admins.some((a) => a.email === accounts.member));
  assert.equal((await member('GET', '/api/v1/admin/overview')).status, 200, 'สิทธิ์ใหม่มีผลทันที (role อ่านจาก DB ทุก request)');
  assert.equal((await admin('POST', `/api/v1/admin/admins/${ids.admin}/revoke`, { reason: 'ทดสอบ' })).status, 403);
  const rv = await admin('POST', `/api/v1/admin/admins/${ids.member}/revoke`, { reason: 'ทดสอบถอนสิทธิ์' });
  assert.equal(rv.status, 200, JSON.stringify(rv.body));
  assert.equal((await member('GET', '/api/v1/admin/overview')).status, 401, 'token เดิมถูกเพิกถอน');
  assert.equal((await db.queryOne('SELECT role FROM users WHERE id = ?', [ids.member])).role, 'member');
  const actions = (await db.query("SELECT action FROM admin_activity_logs WHERE admin_id = ? AND action LIKE 'admin.%' ORDER BY id", [ids.admin])).map((x) => x.action);
  assert.deepEqual(actions, ['admin.grant', 'admin.revoke']);
});