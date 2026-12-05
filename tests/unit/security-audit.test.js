'use strict';

/**
 * tests/unit/security-audit.test.js — Phase 10.1 ตรวจความปลอดภัยแบบอัตโนมัติ (ไม่ต้องมี MySQL)
 *   1. สิทธิ์ทุก route: ไล่ route จริงของแอป → ทุก route ที่ไม่อยู่ในรายการสาธารณะต้องตอบ 401 เมื่อไม่ login / token ปลอม
 *      (เพิ่ม route ใหม่โดยลืมใส่ requireAuth → test นี้ล้ม)
 *   2. CSRF: ทุก route ที่เปลี่ยนข้อมูล ปฏิเสธ Origin/Referer จากเว็บอื่น (403 ORIGIN_REJECTED)
 *   3. Header ความปลอดภัย: CSP ไม่มี unsafe-inline สำหรับ script, nosniff, frame-ancestors, no-store ที่ API
 *   4. IDOR: สมาชิกคนหนึ่งเข้าถึง/แก้ คำสั่งซื้อ การจอง ที่อยู่ รายการในตะกร้า ของอีกคนไม่ได้
 *   5. สแกนโค้ด: ไม่มี innerHTML/eval ในหน้าเว็บ · ไม่มี inline script/handler/style ใน HTML ·
 *      SQL ไม่แทรกค่าจาก input ผ่าน template string · ไม่มี secret ในไฟล์หน้าเว็บ · cookie httpOnly + SameSite
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createSqliteDb } = require('../helpers-sqlite');

const ROOT = path.resolve(__dirname, '../..');
const hasModule = (n) => { try { require.resolve(n); return true; } catch { return false; } };
const skipExpress = hasModule('express') && hasModule('jsonwebtoken') && hasModule('mysql2') ? false : 'ต้องรัน npm install ก่อน';

function walk(dir, ext, out = []) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) { if (f.name !== 'vendor' && f.name !== 'node_modules') walk(p, ext, out); } else if (ext.some((e) => p.endsWith(e))) out.push(p);
  }
  return out;
}
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');

/** route สาธารณะ (ไม่ต้อง login) — เพิ่ม route สาธารณะใหม่ต้องเพิ่มที่นี่โดยตั้งใจเท่านั้น */
const PUBLIC = new Set([
  'GET /health',
  'GET /catalog/home', 'GET /catalog/filters', 'GET /products', 'GET /products/:slug', 'GET /brands', 'GET /categories', 'GET /settings/public',
  'GET /pages/about', 'POST /contacts',
  'POST /auth/register', 'POST /auth/login', 'POST /auth/logout', 'GET /auth/me', 'POST /auth/forgot-password', 'POST /auth/reset-password',
  'GET /cart/count',
  // Live Chat (Phase 13): Guest ใช้ได้ — ห้องมาจาก session หรือ cookie dx_chat เท่านั้น (ตรวจใน tests/unit/chat.test.js)
  'GET /chat/status', 'GET /chat/conversation', 'POST /chat/conversations', 'POST /chat/messages', 'POST /chat/read',
]);

/** ไล่ route ทั้งหมดใต้ /api/v1 จาก router จริง → [{ method, path }] */
function listRoutes(router, prefix = '') {
  const out = [];
  for (const layer of router.stack) {
    if (layer.route) {
      const p = layer.route.path === '/' && prefix ? prefix : prefix + layer.route.path; // router.get('/') ใต้ /health → /health
      for (const m of Object.keys(layer.route.methods)) out.push({ method: m.toUpperCase(), path: p });
    } else if (layer.handle && layer.handle.stack) {
      const src = layer.regexp.source;
      const mount = (/^\^\\\/([a-z-]+)/.exec(src) || [])[1];
      out.push(...listRoutes(layer.handle, mount ? `${prefix}/${mount}` : prefix));
    }
  }
  return out;
}
const sample = (p) => p.replace(/:([A-Za-z]+)/g, (_, k) => ({ slug: 'air-max', orderNumber: 'DX2611150001', bookingNumber: 'BK2611150001' }[k] || '1'));

describe('สิทธิ์และ CSRF ของทุก route (แอปจริง)', () => {
  test('ทุก route ที่ไม่ใช่สาธารณะ → 401 เมื่อไม่มี token และเมื่อ token ปลอม/ลายเซ็นผิด · รายการสาธารณะตรงกับ route จริง', { skip: skipExpress }, async () => {
    const app = require('../../server/app');
    const routes = listRoutes(require('../../server/routes'));
    assert.ok(routes.length > 80, `พบ route ${routes.length}`);
    const keys = new Set(routes.map((r) => `${r.method} ${r.path}`));
    for (const p of PUBLIC) assert.ok(keys.has(p), `รายการสาธารณะ "${p}" ไม่มี route จริงแล้ว — แก้ PUBLIC`);
    const jwt = require('jsonwebtoken');
    const forged = jwt.sign({ sub: 1, role: 'admin', tv: 0 }, 'not-the-real-secret-'.repeat(3), { algorithm: 'HS256' });
    const unsigned = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from('{"sub":1,"role":"admin"}').toString('base64url')}.`;
    const server = app.listen(0);
    try {
      const base = `http://127.0.0.1:${server.address().port}/api/v1`;
      const call = (r, cookie) => fetch(`${base}${sample(r.path)}`, {
        method: r.method,
        headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json' },
        body: r.method === 'GET' ? undefined : '{}',
      });
      // ทุก route: ไม่มี token → 401 (ไม่ถึง DB) · API จำกัด 300 ครั้ง/นาที จึงทดสอบ token ปลอมกับ route ตัวแทนของแต่ละกลุ่ม
      const protectedRoutes = routes.filter((r) => !PUBLIC.has(`${r.method} ${r.path}`));
      for (const r of protectedRoutes) assert.equal((await call(r)).status, 401, `${r.method} ${r.path} (ไม่มี token)`);
      assert.ok(protectedRoutes.length > 60, `ตรวจ ${protectedRoutes.length} route`);
      const reps = ['GET /account', 'POST /checkout/orders', 'DELETE /cart/items/:id', 'GET /admin/overview', 'POST /admin/orders/:orderNumber/approve', 'GET /admin/reports/members']
        .map((k) => protectedRoutes.find((r) => `${r.method} ${r.path}` === k) || assert.fail(`ไม่พบ route ตัวแทน ${k}`));
      for (const r of reps) {
        for (const cookie of [`dx_token=${forged}`, `dx_token=${unsigned}`, 'dx_token=garbage']) {
          assert.equal((await call(r, cookie)).status, 401, `${r.method} ${r.path} (${cookie.slice(0, 22)}…)`);
        }
      }
    } finally { server.close(); }
  });

  test('ทุก route ที่เปลี่ยนข้อมูล ปฏิเสธคำขอจากเว็บอื่น (Origin / Referer / Origin: null) ก่อนถึง route', { skip: skipExpress }, async () => {
    const app = require('../../server/app');
    const routes = listRoutes(require('../../server/routes')).filter((r) => r.method !== 'GET');
    const server = app.listen(0);
    try {
      const base = `http://127.0.0.1:${server.address().port}/api/v1`;
      for (const r of routes) {
        for (const headers of [{ origin: 'https://evil.example' }, { origin: 'null' }, { referer: 'https://evil.example/page' }]) {
          const res = await fetch(`${base}${sample(r.path)}`, { method: r.method, headers: { ...headers, 'content-type': 'application/json' }, body: '{}' });
          assert.equal(res.status, 403, `${r.method} ${r.path} ${JSON.stringify(headers)}`);
          assert.equal((await res.json()).error.code, 'ORIGIN_REJECTED');
        }
      }
    } finally { server.close(); }
  });

  test('header ความปลอดภัย: CSP (script ไม่มี unsafe-inline, frame-ancestors none, object-src none) · nosniff · API no-store · ไม่บอกชนิด server', { skip: skipExpress }, async () => {
    const app = require('../../server/app');
    const server = app.listen(0);
    try {
      const base = `http://127.0.0.1:${server.address().port}`;
      const page = await fetch(`${base}/home`);
      assert.equal(page.status, 200);
      const csp = page.headers.get('content-security-policy');
      const directive = (name) => (csp.split(';').map((s) => s.trim()).find((s) => s.startsWith(`${name} `)) || '');
      assert.match(directive('script-src'), /^script-src 'self'$/);
      assert.match(directive('frame-ancestors'), /'none'/);
      assert.match(directive('object-src'), /'none'/);
      assert.doesNotMatch(csp, /unsafe-eval/);
      assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(page.headers.get('x-powered-by'), null);
      const api = await fetch(`${base}/api/v1/admin/overview`);
      assert.equal(api.headers.get('cache-control'), 'no-store');
      assert.equal(api.headers.get('x-powered-by'), null);
    } finally { server.close(); }
  });

  test('cookie เข้าสู่ระบบ: httpOnly + SameSite=Lax + path / · secure ตาม COOKIE_SECURE (ค่าเริ่มต้น = production)', { skip: skipExpress }, () => {
    const token = require('../../server/utils/token');
    let set = null;
    token.setAuthCookie({ cookie: (name, value, opts) => { set = { name, value, opts }; } }, 'abc');
    assert.equal(set.name, 'dx_token');
    assert.deepEqual([set.opts.httpOnly, set.opts.sameSite, set.opts.path], [true, 'lax', '/']);
    const env = fs.readFileSync(path.join(ROOT, 'server/config/env.js'), 'utf8');
    assert.match(env, /cookieSecure:\s*bool\('COOKIE_SECURE',\s*isProduction\)/);
    const src = fs.readFileSync(path.join(ROOT, 'server/utils/token.js'), 'utf8');
    assert.match(src, /algorithms:\s*\['HS256'\]/, 'ตรวจ JWT ด้วยอัลกอริทึมที่กำหนดเท่านั้น (กัน alg: none)');
  });
});

describe('IDOR: ข้อมูลของสมาชิกคนอื่น', () => {
  test('สมาชิก 3 ดู/ยกเลิก/จ่าย/แนบสลิปคำสั่งซื้อ · ดู/ยกเลิกการจอง · แก้/ลบที่อยู่ · แก้/ลบรายการตะกร้า ของสมาชิก 2 ไม่ได้ (404) และข้อมูลไม่เปลี่ยน', async () => {
    const { createSettings } = require('../../server/services/settings.service');
    const { createCartService } = require('../../server/services/cart.service');
    const { createCheckoutService } = require('../../server/services/checkout.service');
    const { createBookingService } = require('../../server/services/booking.service');
    const { createAccountService } = require('../../server/services/account.service');
    const now = () => new Date('2026-11-16T03:00:00Z');
    const { engine, db } = createSqliteDb({ demo: false });
    const settings = createSettings(db);
    const cart = createCartService({ db, settings });
    const checkout = createCheckoutService({ db, settings, cart, now });
    const bookings = createBookingService({ db, settings, now });
    const account = createAccountService({ db });
    const addr = { label: 'บ้าน', recipientName: 'ผู้รับ ทดสอบ', phone: '0812345678', line1: '1 ถนนทดสอบ', line2: null, subdistrict: 'ลุมพินี', district: 'ปทุมวัน', province: 'กรุงเทพมหานคร', postalCode: '10330', isDefault: true };
    const a2 = (await account.createAddress(2, addr)).id || (await account.listAddresses(2))[0].id;
    await cart.add(2, { variantId: 2, quantity: 1 });
    const order = (await checkout.placeOrder(2, { addressId: a2, paymentMethod: 'bank_transfer' })).orderNumber;
    await cart.add(2, { variantId: 4, quantity: 1 });
    const itemId = Number(engine.db.prepare('SELECT id FROM cart_items WHERE user_id = 2').get().id);
    const booking = (await bookings.create(2, { variantId: 2, quantity: 1, pickupDate: '2026-11-17', pickupTime: '15:00' })).bookingNumber;
    const snapshot = () => JSON.stringify([
      engine.db.prepare('SELECT status, payment_status FROM orders WHERE order_number = ?').get(order),
      engine.db.prepare('SELECT status FROM bookings WHERE booking_number = ?').get(booking),
      engine.db.prepare('SELECT recipient_name, is_default FROM addresses WHERE id = ?').get(a2),
      engine.db.prepare('SELECT quantity FROM cart_items WHERE id = ?').get(itemId),
    ]);
    const before = snapshot();
    const notFound = (p, label) => assert.rejects(p, (e) => { assert.equal(e.statusCode, 404, `${label}: ${e.statusCode} ${e.message}`); return true; });
    const SLIP = { file: { filePath: 'payment_slip/x.png', originalName: 's.png', mimeType: 'image/png', sizeBytes: 10, checksum: 'x' }, transferredAt: '2026-11-16 09:00:00' };
    await notFound(checkout.getOrder(3, order), 'getOrder');
    await notFound(checkout.cancel(3, order), 'cancel order');
    await notFound(checkout.payDemo(3, order), 'payDemo');
    await notFound(checkout.submitSlip(3, order, SLIP), 'submitSlip');
    await notFound(bookings.get(3, booking), 'get booking');
    await notFound(bookings.cancel(3, booking), 'cancel booking');
    await notFound(account.updateAddress(3, a2, { ...addr, recipientName: 'ถูกแก้' }), 'update address');
    await notFound(account.setDefaultAddress(3, a2), 'default address');
    await notFound(account.deleteAddress(3, a2), 'delete address');
    await notFound(cart.setQuantity(3, itemId, 5), 'cart quantity');
    await notFound(cart.remove(3, itemId), 'cart remove');
    assert.equal(snapshot(), before, 'ข้อมูลของสมาชิก 2 ต้องไม่เปลี่ยน');
    assert.ok((await checkout.listOrders(3)).every((o) => o.orderNumber !== order), 'รายการคำสั่งซื้อของสมาชิก 3 ไม่มีของสมาชิก 2');
    assert.ok((await bookings.list(3)).every((b) => b.bookingNumber !== booking));
  });
});

describe('สแกนโค้ด', () => {
  test('หน้าเว็บ: ไม่ใช้ innerHTML / outerHTML / insertAdjacentHTML / document.write / eval / new Function / setTimeout แบบ string', () => {
    const bad = /\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML\(|document\.write\(|\beval\(|new Function\(|set(Timeout|Interval)\(\s*['"`]/;
    const hits = walk(path.join(ROOT, 'public/assets/js'), ['.js']).flatMap((f) => fs.readFileSync(f, 'utf8').split('\n')
      .map((line, i) => (bad.test(line) && !/^\s*(\*|\/\/)/.test(line) ? `${rel(f)}:${i + 1}` : null)).filter(Boolean));
    assert.deepEqual(hits, []);
  });

  test('HTML ทุกหน้า: ไม่มี inline script / on*= handler / style= / javascript: URL · script ทุกตัวมาจาก /assets', () => {
    const hits = [];
    for (const f of walk(path.join(ROOT, 'public'), ['.html'])) {
      const html = fs.readFileSync(f, 'utf8');
      for (const [re, what] of [
        [/<script(?![^>]*\bsrc=)[^>]*>/i, 'inline script'],
        [/<[a-z][^>]*\son[a-z]+\s*=/i, 'on* handler'],
        [/<[a-z][^>]*\sstyle\s*=/i, 'style attribute'],
        [/javascript:/i, 'javascript: URL'],
        [/<script[^>]*\bsrc="(?!\/assets\/)/i, 'script นอก /assets'],
      ]) if (re.test(html)) hits.push(`${rel(f)}: ${what}`);
    }
    assert.deepEqual(hits, []);
  });

  test('SQL: ค่าที่แทรกใน template string ต้องเป็นค่าคงที่ของโค้ด ไม่ใช่ข้อมูลจาก request (ค่าจากผู้ใช้ต้องผ่าน ? เท่านั้น)', () => {
    const inputLike = /\b(req|request|body|query|params|input|filters|payload|b|q|f|data|value|valid)\s*(\.|\[)/;
    const hits = [];
    for (const f of walk(path.join(ROOT, 'server'), ['.js'])) {
      const src = fs.readFileSync(f, 'utf8');
      for (const m of src.matchAll(/`([^`]*)`/g)) {
        if (!/\b(SELECT|INSERT|UPDATE|DELETE)\b[\s\S]*\b(FROM|INTO|SET|WHERE)\b/.test(m[1])) continue;
        for (const x of m[1].matchAll(/\$\{([^}]+)\}/g)) {
          const expr = x[1].trim();
          // ยกเว้น: ตัวแปรอ้างอิงตารางจากค่าคงที่ใน SORT_SQL[...] ที่ตรวจ key แล้ว และ placeholder ที่สร้างจากจำนวนรายการ
          if (/^SORT_SQL\[\w+\]$/.test(expr) || /\.map\(\(\) => '\?'\)\.join/.test(expr)) continue;
          if (inputLike.test(expr)) hits.push(`${rel(f)}: \${${expr}}`);
        }
      }
    }
    assert.deepEqual(hits, []);
  });

  test('ไฟล์หน้าเว็บไม่มี secret / ข้อมูลเชื่อมต่อฐานข้อมูล / hash รหัสผ่าน', () => {
    const bad = /(JWT_SECRET|DB_PASSWORD|DB_USER|BEGIN (RSA |EC )?PRIVATE KEY|scrypt\$\d+\$|mysql:\/\/)/;
    const hits = walk(path.join(ROOT, 'public'), ['.js', '.html', '.css', '.json']).filter((f) => bad.test(fs.readFileSync(f, 'utf8'))).map(rel);
    assert.deepEqual(hits, []);
  });

  test('ไฟล์ที่อัปโหลด: path traversal ถูกปฏิเสธ · สลิป (private) แยกจากไฟล์สาธารณะ · ชนิดไฟล์จำกัดเฉพาะรูป', { skip: skipExpress }, () => {
    const { resolveStoredPath } = require('../../server/middleware/upload');
    const config = require('../../server/config/env');
    const traversal = ['../../.env', '../server/app.js', '/etc/passwd', 'payment_slip/../../../x'];
    if (process.platform === 'win32') traversal.push('..\\..\\.env'); // บน Linux "\" เป็นตัวอักษรในชื่อไฟล์ ไม่ใช่ตัวคั่น
    for (const bad of traversal) {
      for (const vis of ['public', 'private']) {
        assert.throws(() => resolveStoredPath(bad, vis), (e) => e.code === 'INVALID_FILE_PATH', `${vis}: ${bad}`);
      }
    }
    assert.ok(resolveStoredPath('product/2026/11/a.png', 'public').startsWith(config.upload.publicDir));
    assert.ok(resolveStoredPath('payment_slip/2026/11/a.png', 'private').startsWith(config.upload.privateDir));
    assert.ok(!config.upload.privateDir.startsWith(config.upload.publicDir), 'storage/private ต้องไม่อยู่ใต้โฟลเดอร์ที่เสิร์ฟสาธารณะ');
    assert.ok(!config.upload.privateDir.startsWith(path.join(ROOT, 'public')));
    const { UPLOAD_IMAGE_TYPES } = require('../../server/config/constants');
    assert.deepEqual(Object.keys(UPLOAD_IMAGE_TYPES).sort(), ['image/gif', 'image/jpeg', 'image/png', 'image/webp'], 'ไม่รับ SVG/HTML (เสี่ยง XSS)');
  });

  test('10.2 คำขอพร้อมกัน: transaction ที่ "นับก่อนแล้วค่อยเพิ่ม" เรียก lock เป็นคำสั่งแรก (ก่อน SELECT ใด ๆ — snapshot ของ InnoDB จะเกิดหลังได้ล็อก)', () => {
    const first = (file, fn, locks) => {
      const src = fs.readFileSync(path.join(ROOT, 'server/services', file), 'utf8');
      const start = src.indexOf(`async function ${fn}(`);
      assert.ok(start >= 0, `${file}: ${fn}`);
      const tx = src.indexOf('db.withTransaction(async (tx) => {', start);
      const body = src.slice(tx, tx + 600).split('\n').slice(1).map((l) => l.trim()).filter((l) => l && !l.startsWith('//'));
      assert.deepEqual(body.slice(0, locks.length), locks.map((l) => `await ${l};`), `${file} ${fn}: ${body.slice(0, 3).join(' | ')}`);
    };
    first('checkout.service.js', 'placeOrder', ['lockMember(tx, userId)']);
    first('rewards.service.js', 'redeem', ['lockMember(tx, userId)']);
    first('booking.service.js', 'create', ['lockBookingSlots(tx)', 'lockMember(tx, userId)']);
  });

  test('ข้อความถึงลูกค้าไม่อ้างสิ่งที่ระบบไม่ได้ทำ: โปรโมชั่นไม่มีรหัสไม่ถูกบอกว่า "ลดให้อัตโนมัติ" (checkout ลดเฉพาะเมื่อกรอกรหัส)', () => {
    const home = fs.readFileSync(path.join(ROOT, 'public/assets/js/pages/home.js'), 'utf8');
    assert.doesNotMatch(home, /ลดให้อัตโนมัติ/);
    const checkout = fs.readFileSync(path.join(ROOT, 'server/services/checkout.service.js'), 'utf8');
    assert.match(checkout, /const promotion = promoCode \? await promotionFor\(/, 'ถ้าเพิ่มการลดอัตโนมัติจริงใน checkout ให้แก้ test และข้อความหน้าแรกพร้อมกัน');
  });

  test('ไฟล์ .env ไม่ถูกเสิร์ฟ: อยู่นอก public และอยู่ใน .gitignore', () => {
    assert.ok(!fs.existsSync(path.join(ROOT, 'public/.env')));
    assert.match(fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8'), /^\.env$/m);
  });
});
