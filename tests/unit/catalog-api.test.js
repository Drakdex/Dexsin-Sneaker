'use strict';

/**
 * tests/unit/catalog-api.test.js
 * ---------------------------------------------------------------------------
 * ตรวจ validator + controller ของ API สินค้า (ไม่ต้องมี Express/MySQL)
 *   - query ถูกแปลงชนิดและตัด field แปลกปลอม
 *   - ค่าที่ไม่ถูกต้อง → 422 พร้อมชื่อ field
 *   - controller ส่ง meta การแบ่งหน้า / 404 เมื่อไม่พบสินค้า
 */

const { mockReq, mockRes, runMiddleware } = require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const validate = require('../../server/middleware/validate');
const { productListQuery, productSlugParams } = require('../../server/validators/catalog');
const { createCatalogController } = require('../../server/controllers/catalog.controller');

async function validQuery(query) {
  const req = mockReq({ query });
  const err = await runMiddleware(validate({ query: productListQuery }), req, mockRes());
  return { err, value: req.valid && req.valid.query };
}

describe('validator: GET /api/v1/products', () => {
  test('แปลง csv, ตัวเลข, boolean และตั้งค่าเริ่มต้น', async () => {
    const { err, value } = await validQuery({
      q: '  Dunk  ', brand: 'nike,adidas', size: '42,42.5', color: 'white,black',
      min_price: '1000', in_stock: '1', new_arrival: 'true', page: '2', role: 'admin',
    });
    assert.equal(err, undefined);
    assert.deepEqual(value, {
      q: 'Dunk', brand: ['nike', 'adidas'], size: [42, 42.5], color: ['white', 'black'],
      min_price: 1000, in_stock: true, new_arrival: true, sort: 'featured', page: 2, limit: 12,
    });
    assert.equal('role' in value, false, 'field ที่ไม่ได้ประกาศถูกตัดทิ้ง');
  });

  test('รับ query แบบซ้ำ (?brand=a&brand=b) เป็น array', async () => {
    const { value } = await validQuery({ brand: ['nike', 'vans'] });
    assert.deepEqual(value.brand, ['nike', 'vans']);
  });

  test('ค่าที่ไม่ถูกต้อง → 422 VALIDATION_ERROR ราย field', async () => {
    const cases = [
      [{ color: 'rainbow' }, 'color'],
      [{ sort: 'name DESC' }, 'sort'],
      [{ limit: '500' }, 'limit'],
      [{ page: '0' }, 'page'],
      [{ size: '42.25' }, 'size'],
      [{ size: '99' }, 'size'],
      [{ brand: 'Nike Inc' }, 'brand'],
      [{ brand: "nike' OR 1=1" }, 'brand'],
      [{ min_price: '-1' }, 'min_price'],
      [{ max_price: 'abc' }, 'max_price'],
      [{ q: 'x'.repeat(81) }, 'q'],
      [{ q: { $gt: '' } }, 'q'],
      [{ in_stock: 'yes' }, 'in_stock'],
    ];
    for (const [query, field] of cases) {
      const { err } = await validQuery(query);
      assert.ok(err, `ต้องไม่ผ่าน: ${JSON.stringify(query)}`);
      assert.equal(err.statusCode, 422);
      assert.equal(err.code, 'VALIDATION_ERROR');
      assert.ok(err.details.some((d) => d.field === field && d.location === 'query'), JSON.stringify(err.details));
    }
  });

  test('slug สินค้า: ตัวพิมพ์เล็ก a-z 0-9 - เท่านั้น', async () => {
    const run = async (slug) => {
      const req = mockReq({ params: { slug } });
      const err = await runMiddleware(validate({ params: productSlugParams }), req, mockRes());
      return { err, value: req.valid && req.valid.params };
    };
    assert.deepEqual((await run('Nike-Air-Force-1-07')).value, { slug: 'nike-air-force-1-07' });
    for (const bad of ['../etc/passwd', 'a b', 'nike--dunk', '<script>', 'x'.repeat(221)]) {
      assert.ok((await run(bad)).err, bad);
    }
  });
});

describe('catalog.controller', () => {
  const calls = [];
  const fakeService = {
    async home() { return { featured: [] }; },
    async filters() { return { brands: [] }; },
    async listProducts(q) {
      calls.push(q);
      return { items: [{ id: 1 }], meta: { page: q.page || 1, limit: q.limit || 12, total: 25, sort: q.sort || 'featured' } };
    },
    async getProduct(slug) { return slug === 'have-it' ? { id: 9, slug } : null; },
    async brands() { return [{ slug: 'nike' }]; },
    async categories() { return [{ slug: 'running' }]; },
    async publicSettings() { return { 'intro.enabled': true }; },
  };
  const c = createCatalogController(fakeService);

  test('listProducts: ส่ง meta การแบ่งหน้า', async () => {
    const res = mockRes();
    await c.listProducts(mockReq({ query: {} }), res, () => {});
    // controller อ่านจาก req.valid เท่านั้น — ไม่มี req.valid → ส่ง {} ให้ service
    assert.deepEqual(calls.at(-1), {});
    const req = mockReq();
    req.valid = { query: { page: 2, limit: 12, sort: 'price_asc' } };
    await c.listProducts(req, res);
    assert.deepEqual(res.body, {
      success: true,
      data: [{ id: 1 }],
      meta: { page: 2, limit: 12, total: 25, totalPages: 3, sort: 'price_asc' },
    });
  });

  test('listProducts: ราคาต่ำสุด > สูงสุด → 422 ที่ max_price', async () => {
    const req = mockReq();
    req.valid = { query: { min_price: 5000, max_price: 1000 } };
    await assert.rejects(c.listProducts(req, mockRes()), (err) => err.statusCode === 422
      && err.details[0].field === 'max_price');
  });

  test('getProduct: พบ → 200, ไม่พบ → 404 PRODUCT_NOT_FOUND', async () => {
    const res = mockRes();
    const req = mockReq();
    req.valid = { params: { slug: 'have-it' } };
    await c.getProduct(req, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.data, { id: 9, slug: 'have-it' });
    req.valid = { params: { slug: 'missing' } };
    await assert.rejects(c.getProduct(req, mockRes()), (err) => err.statusCode === 404 && err.code === 'PRODUCT_NOT_FOUND');
  });

  test('home / filters / brands / categories / settings ห่อด้วย { success, data }', async () => {
    for (const [fn, expected] of [
      ['home', { featured: [] }], ['filters', { brands: [] }], ['brands', [{ slug: 'nike' }]],
      ['categories', [{ slug: 'running' }]], ['publicSettings', { 'intro.enabled': true }],
    ]) {
      const res = mockRes();
      await c[fn](mockReq(), res);
      assert.deepEqual(res.body, { success: true, data: expected }, fn);
    }
  });
});
