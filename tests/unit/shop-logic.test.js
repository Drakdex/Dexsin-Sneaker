'use strict';

/**
 * tests/unit/shop-logic.test.js — URL ↔ ตัวกรองของหน้า /shop
 * ลิงก์ที่ผู้ใช้แก้เองต้องไม่ทำให้ API ตอบ 422 (ค่าผิดถูกตัดทิ้ง) และต้องแชร์ลิงก์ได้ (ลำดับคงที่)
 */

require('../helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../../public/assets/js/pages/shop-logic.js');

test('parseFilters: อ่าน csv/ค่าซ้ำ ตัดค่าผิด และสลับราคาที่กลับด้าน', async () => {
  const { parseFilters } = await load();
  const f = parseFilters('?q=%20%20air%20%20max&brand=nike,Adidas&brand=bad%20slug&size=42,42.5,99,abc&color=white,rainbow&min_price=5000&max_price=1000&in_stock=1&sort=hack&page=-3');
  assert.equal(f.q, 'air max');
  assert.deepEqual(f.brand, ['nike', 'adidas']);
  assert.deepEqual(f.size, [42, 42.5]);
  assert.deepEqual(f.color, ['white']);
  assert.equal(f.min_price, 1000);
  assert.equal(f.max_price, 5000);
  assert.equal(f.in_stock, true);
  assert.equal(f.sort, 'featured');
  assert.equal(f.page, 1);
  assert.equal([...parseFilters(`?q=${'ก'.repeat(120)}`).q].length, 80);
});

test('toSearch: ลำดับคงที่ ไม่มีค่าเริ่มต้น และอ่านกลับได้เหมือนเดิม', async () => {
  const { parseFilters, toSearch, toApiQuery } = await load();
  const f = parseFilters('?sort=price_asc&color=black&brand=vans,nike&page=2&on_sale=true');
  assert.equal(toSearch(f), 'brand=vans%2Cnike&color=black&on_sale=1&sort=price_asc&page=2');
  assert.deepEqual(parseFilters(toSearch(f)), f);
  assert.equal(toSearch(parseFilters('?sort=featured&page=1')), '');
  assert.deepEqual(toApiQuery(parseFilters('?size=42')), { limit: 12, size: '42' });
});

test('removeFilter / toggleValue / activeFilters / pageWindow', async () => {
  const { parseFilters, removeFilter, toggleValue, activeFilters, pageWindow } = await load();
  const f = parseFilters('?brand=nike,vans&best_seller=1&min_price=100&page=3');
  const g = removeFilter(f, 'brand', 'nike');
  assert.deepEqual(g.brand, ['vans']);
  assert.equal(g.page, 1);
  assert.equal(removeFilter(f, 'best_seller').best_seller, false);
  assert.equal(removeFilter(f, 'min_price').min_price, undefined);
  assert.deepEqual(toggleValue(['a'], 'b', true), ['a', 'b']);
  assert.deepEqual(toggleValue(['a', 'b'], 'a', false), ['b']);
  const chips = activeFilters(f, { brand: { nike: 'Nike' }, flag: { best_seller: 'สินค้าขายดี' } });
  assert.deepEqual(chips.map((c) => c.label), ['Nike', 'vans', 'ตั้งแต่ ฿100', 'สินค้าขายดี']);
  assert.deepEqual(pageWindow(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(pageWindow(6, 12), [1, '…', 5, 6, 7, '…', 12]);
  assert.deepEqual(pageWindow(1, 12), [1, 2, '…', 12]);
});
