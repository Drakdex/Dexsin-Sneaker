'use strict';

/**
 * tests/integration/catalog.test.js — API สินค้า (Phase 5) บน MySQL จริง
 *   npm run test:integration   (ต้อง npm run db:init ก่อน — ใช้ข้อมูลตัวอย่างจาก seed.sql)
 * SQL ของ service ทดสอบละเอียดแล้วใน tests/unit/catalog-sql.test.js (SQLite)
 * ชุดนี้ยืนยันว่า SQL เดียวกันทำงานบน MySQL/MariaDB และ route/validator ต่อกันถูกต้อง
 */

require('../helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

let server;
let base;

before(async () => {
  const { startServer } = require('../../server/bootstrap');
  server = await startServer({ port: 0, host: '127.0.0.1', quiet: true });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  const { stopServer } = require('../../server/bootstrap');
  await stopServer(server);
});

const get = async (path) => {
  const res = await fetch(`${base}${path}`);
  return { status: res.status, body: await res.json() };
};

test('GET /api/v1/products: แบ่งหน้า, เรียงราคา, กรองแบรนด์+ไซซ์+สี', async () => {
  const all = await get('/api/v1/products?limit=48');
  assert.equal(all.status, 200);
  assert.ok(all.body.meta.total >= 13);
  const asc = await get('/api/v1/products?sort=price_asc&limit=48');
  const prices = asc.body.data.map((p) => p.price.effective);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  const nike = await get('/api/v1/products?brand=nike&size=42&color=white&limit=48');
  assert.ok(nike.body.data.every((p) => p.brand.slug === 'nike'));
  const page2 = await get('/api/v1/products?limit=5&page=2');
  assert.equal(page2.body.meta.page, 2);
  assert.equal(page2.body.data.length, 5);
});

test('GET /api/v1/products: วันที่ตามเวลาไทย + ค้นหามีอักขระพิเศษไม่ error', async () => {
  const { body } = await get('/api/v1/products?q=air&limit=48');
  assert.ok(body.data.every((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.releasedAt)));
  const af1 = (await get('/api/v1/products?model=Air%20Force%201')).body.data[0];
  assert.equal(af1.releasedAt, '2026-01-10');
  for (const q of ['%25', '_', "'%20OR%201=1--", '!']) {
    const r = await get(`/api/v1/products?q=${q}`);
    assert.equal(r.status, 200, q);
    assert.equal(r.body.meta.total, 0, q);
  }
});

test('GET /api/v1/products: ค่าไม่ถูกต้อง → 422', async () => {
  for (const qs of ['color=rainbow', 'sort=name', 'limit=500', 'min_price=5000&max_price=10']) {
    const r = await get(`/api/v1/products?${qs}`);
    assert.equal(r.status, 422, qs);
    assert.equal(r.body.error.code, 'VALIDATION_ERROR');
  }
});

test('GET /api/v1/products/:slug — สี ไซซ์ สต็อก, 404 เมื่อไม่พบ', async () => {
  const { status, body } = await get('/api/v1/products/nike-air-force-1-07');
  assert.equal(status, 200);
  assert.equal(body.data.colors.length, 2);
  assert.ok(body.data.colors.every((c) => c.sizes.length > 0 && c.sizes.every((s) => /^DX-/.test(s.sku))));
  assert.ok(body.data.sizeChart.length > 0);
  assert.ok(body.data.related.length > 0);
  const missing = await get('/api/v1/products/no-such-shoe');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'PRODUCT_NOT_FOUND');
  assert.equal((await get('/api/v1/products/..%2Fetc')).status, 422);
});

test('GET /api/v1/catalog/home, /catalog/filters, /brands, /categories, /settings/public', async () => {
  const home = await get('/api/v1/catalog/home');
  assert.equal(home.status, 200);
  for (const key of ['banners', 'promotions', 'featured', 'newArrivals', 'bestSellers', 'categories', 'brands']) assert.ok(Array.isArray(home.body.data[key]), key);
  const filters = await get('/api/v1/catalog/filters');
  assert.ok(filters.body.data.sizes.length > 0 && filters.body.data.price.min > 0);
  assert.equal((await get('/api/v1/brands')).body.data.length >= 9, true);
  assert.equal((await get('/api/v1/categories')).body.data.length >= 6, true);
  const settings = (await get('/api/v1/settings/public')).body.data;
  assert.equal(typeof settings['intro.enabled'], 'boolean');
  assert.equal('order.payment_window_hours' in settings, false, 'ค่าตั้งภายในต้องไม่หลุด');
});

test('หน้าร้าน /home /shop /product เสิร์ฟด้วยดีไซน์ Editorial', async () => {
  for (const path of ['/home', '/shop', '/product']) {
    const res = await fetch(`${base}${path}`);
    assert.equal(res.status, 200, path);
    assert.match(await res.text(), /\/assets\/css\/editorial\/store\.css/, path);
  }
});
