'use strict';

/**
 * tests/unit/catalog-sql.test.js
 * ---------------------------------------------------------------------------
 * รัน SQL จริงของ server/services/catalog.service.js บนฐานข้อมูลที่สร้างจาก
 * database/schema.sql + seed.sql + demo.sql (ตัวจำลอง InnoDB บน node:sqlite — tests/schema/lib/engine.js)
 *
 * ผลของทุกตัวกรอง/การเรียง ถูกเทียบกับ "คำตอบอ้างอิง" ที่คำนวณใน JS จากตารางดิบ
 * (products, product_colors, product_variants, inventory, sizes) ไม่ได้ใช้ view หรือ SQL ของ service
 *
 * MySQL จริงทดสอบเพิ่มใน tests/integration/catalog.test.js
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { Engine } = require('../schema/lib/engine');
const { createCatalogService, _internal } = require('../../server/services/catalog.service');

const DB_DIR = path.resolve(__dirname, '../../database');
const NOW = new Date('2026-11-16T03:00:00Z'); // 10:00 เวลาไทย

function freshDb() {
  const e = new Engine('catalog');
  for (const f of ['schema.sql', 'seed.sql', 'demo.sql']) e.runFile(path.join(DB_DIR, f));
  return e;
}

function serviceFor(e) {
  return createCatalogService({ query: (sql, params) => e.q(sql, ...params), timezone: '+07:00', now: () => NOW });
}

/** คำตอบอ้างอิงจากตารางดิบ */
function oracle(e) {
  const products = e.q(`SELECT p.*, b.slug AS brand_slug, b.name AS brand_name, b.is_active AS brand_active,
                               c.slug AS category_slug, c.name AS category_name, c.is_active AS category_active
                          FROM products p JOIN brands b ON b.id = p.brand_id JOIN categories c ON c.id = p.category_id`);
  const variants = e.q(`SELECT pv.product_id, pv.is_active, pc.is_active AS color_active, pc.color_family, s.eu_size,
                               COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0) AS available
                          FROM product_variants pv JOIN product_colors pc ON pc.id = pv.color_id
                          JOIN sizes s ON s.id = pv.size_id LEFT JOIN inventory i ON i.variant_id = pv.id`);
  const top = e.q("SELECT id FROM products WHERE status = 'active' AND sold_count > 0 ORDER BY sold_count DESC, id ASC LIMIT 8").map((r) => r.id);
  const live = products.filter((p) => p.status === 'active' && p.brand_active === 1 && p.category_active === 1).map((p) => {
    const vs = variants.filter((v) => v.product_id === p.id && v.is_active === 1 && v.color_active === 1);
    return {
      ...p,
      effective: p.sale_price ?? p.base_price,
      vs,
      available: vs.reduce((s, v) => s + Math.max(0, v.available), 0),
      best: p.is_best_seller === 1 || top.includes(p.id),
    };
  });
  return { live, top };
}

function expectIds(live, f) {
  const like = f.q ? f.q.toLowerCase() : null;
  return live.filter((p) => {
    if (like && ![p.name, p.model, p.brand_name, p.model_code || '', p.category_name].some((s) => s.toLowerCase().includes(like))) return false;
    if (f.brand && !f.brand.includes(p.brand_slug)) return false;
    if (f.category && !f.category.includes(p.category_slug)) return false;
    if (f.model && p.model !== f.model) return false;
    if (f.min_price !== undefined && p.effective < f.min_price) return false;
    if (f.max_price !== undefined && p.effective > f.max_price) return false;
    if (f.in_stock && p.available <= 0) return false;
    if (f.on_sale && p.sale_price === null) return false;
    if (f.featured && p.is_featured !== 1) return false;
    if (f.best_seller && !p.best) return false;
    if (f.new_arrival && !(p.released_at && p.released_at >= '2026-09-17' && p.released_at <= '2026-11-16')) return false;
    if (f.size || f.color) {
      const hit = p.vs.some((v) => (!f.size || f.size.includes(Number(v.eu_size)))
        && (!f.color || f.color.includes(v.color_family))
        && (!(f.size || f.in_stock) || v.available > 0));
      if (!hit) return false;
    }
    return true;
  }).map((p) => p.id).sort((a, b) => a - b);
}

async function allIds(service, f) {
  const out = [];
  let page = 1;
  for (;;) {
    const { items, meta } = await service.listProducts({ ...f, page, limit: 5 });
    out.push(...items.map((i) => i.id));
    if (page >= meta.totalPages) { assert.equal(out.length, meta.total, 'รวมทุกหน้า = total'); break; }
    page += 1;
  }
  return out;
}

// ---------------------------------------------------------------- helpers ภายใน
describe('catalog.service helpers', () => {
  test('store clock ตามเวลาไทย และ new-arrival cutoff', () => {
    assert.deepEqual(_internal.storeClock(new Date('2026-11-15T18:30:00Z'), '+07:00'), { date: '2026-11-16', datetime: '2026-11-16 01:30:00' });
    assert.equal(_internal.addDays('2026-03-01', -1), '2026-02-28');
    assert.equal(_internal.addDays('2026-11-16', -60), '2026-09-17');
    assert.equal(_internal.offsetMinutes('-05:30'), -330);
  });
  test('DATE/DATETIME จาก mysql2 (Date) และ SQLite (string) แปลงเหมือนกัน', () => {
    // mysql2 + timezone '+07:00' สร้าง Date ที่เวลาไทยเป็นเที่ยงคืน
    assert.equal(_internal.toDateOnly(new Date('2026-01-09T17:00:00Z'), '+07:00'), '2026-01-10');
    assert.equal(_internal.toDateOnly('2026-01-10', '+07:00'), '2026-01-10');
    assert.equal(_internal.toIsoDateTime('2027-12-31 23:59:59', '+07:00'), '2027-12-31T23:59:59+07:00');
    assert.equal(_internal.toIsoDateTime(new Date('2027-12-31T16:59:59Z'), '+07:00'), '2027-12-31T23:59:59+07:00');
    assert.equal(_internal.toDateOnly(null), null);
  });
  test('LIKE escape, URL รูป, ลิงก์แบนเนอร์ภายในเท่านั้น', () => {
    assert.equal(_internal.likeContains('50%_off!'), '%50!%!_off!!%');
    assert.equal(_internal.uploadUrl('products/2026/11/a b.webp'), '/uploads/products/2026/11/a%20b.webp');
    assert.equal(_internal.uploadUrl(null), null);
    assert.equal(_internal.internalLink('/shop?brand=nike'), '/shop?brand=nike');
    for (const bad of ['https://evil.com', '//evil.com', '/\\evil.com', 'javascript:alert(1)', null]) assert.equal(_internal.internalLink(bad), null);
  });
  test('ส่วนลด, ค่าตั้ง, สถานะสต็อกราย SKU', () => {
    assert.equal(_internal.discountPercent(3800, 3400), 10);
    assert.equal(_internal.discountPercent(3900, null), 0);
    assert.equal(_internal.parseSetting('true', 'boolean'), true);
    assert.equal(_internal.parseSetting('abc', 'number'), null);
    assert.equal(_internal.parseSetting('{bad', 'json'), null);
    assert.deepEqual(_internal.variantStock(0, 3), { stock: 'out_of_stock', remaining: null });
    assert.deepEqual(_internal.variantStock(2, 3), { stock: 'low_stock', remaining: 2 });
    assert.deepEqual(_internal.variantStock(9, 3), { stock: 'in_stock', remaining: null });
    assert.deepEqual(_internal.variantStock(1, 0), { stock: 'low_stock', remaining: 1 });
  });
});

// ---------------------------------------------------------------- รายการสินค้า
describe('listProducts บนฐานข้อมูลจริง (schema + seed + demo)', () => {
  const e = freshDb();
  const service = serviceFor(e);
  const { live } = oracle(e);

  const CASES = [
    {},
    { q: 'air' }, { q: 'AIR' }, { q: 'nike' }, { q: 'running' }, { q: "'07" },
    { brand: ['nike'] }, { brand: ['nike', 'adidas', 'vans'] },
    { category: ['lifestyle'] }, { category: ['streetwear', 'boots-outdoor'] },
    { model: 'Samba' }, { model: '550' },
    { min_price: 3000 }, { max_price: 3500 }, { min_price: 3500 }, { max_price: 2500 }, { min_price: 3400, max_price: 5000 },
    { size: [42] }, { size: [36, 36.5] }, { size: [46] }, { size: [42.5, 44] },
    { color: ['white'] }, { color: ['red', 'green'] }, { color: ['purple'] },
    { size: [42], color: ['white'] }, { size: [38], color: ['black'], brand: ['nike'] },
    { in_stock: true }, { on_sale: true }, { featured: true }, { best_seller: true }, { new_arrival: true },
    { q: 'nike', on_sale: true }, { brand: ['adidas'], max_price: 3500 },
    { color: ['black'], in_stock: true },
  ];
  for (const f of CASES) {
    test(`ตัวกรอง ${JSON.stringify(f)} ตรงกับคำตอบอ้างอิง`, async () => {
      const got = await allIds(service, f);
      assert.equal(new Set(got).size, got.length, 'ไม่มีสินค้าซ้ำข้ามหน้า');
      assert.deepEqual([...got].sort((a, b) => a - b), expectIds(live, f));
    });
  }

  test('การเรียงราคา / ใหม่ / ขายดี ถูกต้องและคงที่', async () => {
    const asc = (await service.listProducts({ sort: 'price_asc', limit: 48 })).items;
    for (let i = 1; i < asc.length; i += 1) assert.ok(asc[i - 1].price.effective <= asc[i].price.effective);
    const desc = (await service.listProducts({ sort: 'price_desc', limit: 48 })).items;
    for (let i = 1; i < desc.length; i += 1) assert.ok(desc[i - 1].price.effective >= desc[i].price.effective);
    const newest = (await service.listProducts({ sort: 'newest', limit: 48 })).items;
    for (let i = 1; i < newest.length; i += 1) assert.ok(newest[i - 1].releasedAt >= newest[i].releasedAt);
    const best = (await service.listProducts({ sort: 'best_selling', limit: 48 })).items;
    const sold = Object.fromEntries(live.map((p) => [p.id, p.sold_count]));
    for (let i = 1; i < best.length; i += 1) assert.ok(sold[best[i - 1].id] >= sold[best[i].id]);
    assert.deepEqual(asc.map((p) => p.id), (await service.listProducts({ sort: 'price_asc', limit: 48 })).items.map((p) => p.id));
  });

  test('sort ที่ไม่อยู่ใน whitelist → featured, limit/page ถูกจำกัด', async () => {
    const r = await service.listProducts({ sort: 'name; DROP TABLE products', limit: 999, page: 0 });
    assert.equal(r.meta.sort, 'featured');
    assert.equal(r.meta.limit, 48);
    assert.equal(r.meta.page, 1);
    const empty = await service.listProducts({ page: 99 });
    assert.equal(empty.items.length, 0);
    assert.equal(empty.meta.total, live.length);
  });

  test('คำค้นที่มีอักขระพิเศษ / SQL injection ไม่หลุดเงื่อนไข', async () => {
    for (const q of ['%', '_', '!', "' OR 1=1 --", '") OR ("1"="1', '\\']) {
      const r = await service.listProducts({ q });
      assert.equal(r.meta.total, 0, `q=${q}`);
    }
    assert.equal(e.one('SELECT COUNT(*) c FROM products').c, 13, 'ตารางไม่ถูกแก้ไข');
  });

  test('ข้อมูลการ์ด: ราคา ส่วนลด สี ป้าย และไม่มีจำนวนสต็อกจริง', async () => {
    const { items } = await service.listProducts({ limit: 48 });
    const samba = items.find((p) => p.slug === 'adidas-samba-og');
    assert.deepEqual(samba.price, { base: 3800, sale: 3400, effective: 3400, discountPercent: 10 });
    assert.equal(samba.badges.onSale, true);
    assert.equal(samba.badges.bestSeller, true);
    assert.deepEqual(samba.colors.map((c) => c.name), ['Cloud White / Core Black', 'Core Black / Cloud White']);
    assert.equal(samba.image, null, 'ยังไม่มีรูปสินค้าจริงใน seed');
    const kayano = items.find((p) => p.slug === 'asics-gel-kayano-14');
    assert.equal(kayano.badges.isNew, true);
    const af1 = items.find((p) => p.slug === 'nike-air-force-1-07');
    assert.equal(af1.badges.isNew, false);
    assert.equal(af1.badges.bestSeller, true, 'ขายได้ใน demo → อยู่ใน top N');
    for (const p of items) {
      assert.equal('total_available' in p, false);
      assert.equal('sold_count' in p, false);
      assert.match(p.releasedAt, /^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

// ---------------------------------------------------------------- สถานะที่เปลี่ยนไป
describe('การเปลี่ยนแปลงข้อมูลสะท้อนในหน้าร้านทันที', () => {
  test('สินค้าหมดสต็อก → out_of_stock, ถูกกรองออกจาก in_stock/size, อยู่ท้ายสุดของ featured', async () => {
    const e = freshDb();
    const service = serviceFor(e);
    // ASICS GEL-KAYANO 14 = สินค้าแนะนำ + ใหม่ที่สุด (ปกติอยู่ต้นรายการ)
    e.changes('UPDATE inventory SET quantity_reserved = 0 WHERE variant_id IN (SELECT id FROM product_variants WHERE product_id = 10)');
    e.changes('UPDATE inventory SET quantity_on_hand = 0 WHERE variant_id IN (SELECT id FROM product_variants WHERE product_id = 10)');
    const all = (await service.listProducts({ limit: 48 })).items;
    assert.equal(all.at(-1).slug, 'asics-gel-kayano-14');
    assert.equal(all.at(-1).stockStatus, 'out_of_stock');
    assert.equal((await allIds(service, { in_stock: true })).includes(10), false);
    assert.equal((await allIds(service, { size: [42] })).includes(10), false);
    assert.equal((await allIds(service, { color: ['grey'] })).includes(10), true, 'กรองสีอย่างเดียวยังแสดง');
    assert.equal((await allIds(service, { color: ['grey'], in_stock: true })).includes(10), false);
    const detail = await service.getProduct('asics-gel-kayano-14');
    assert.ok(detail.colors.every((c) => c.stockStatus === 'out_of_stock' && c.sizes.every((s) => s.stock === 'out_of_stock')));
    assert.equal(detail.remaining, null);
  });

  test('ยังไม่มียอดขาย → ขายดี = เฉพาะที่ Admin ปักหมุด, top N = 0 ปิดการจัดอันดับอัตโนมัติ', async () => {
    const e = freshDb();
    e.changes('UPDATE products SET sold_count = 0');
    const flagged = e.q('SELECT id FROM products WHERE is_best_seller = 1 ORDER BY id').map((r) => r.id);
    assert.deepEqual(await allIds(serviceFor(e), { best_seller: true }).then((x) => x.sort((a, b) => a - b)), flagged);
    const e2 = freshDb();
    e2.changes("UPDATE store_settings SET setting_value = '0' WHERE setting_key = 'catalog.best_seller_top_n'");
    const ids = (await allIds(serviceFor(e2), { best_seller: true })).sort((a, b) => a - b);
    assert.deepEqual(ids, e2.q('SELECT id FROM products WHERE is_best_seller = 1 ORDER BY id').map((r) => r.id));
    assert.equal(ids.includes(6), false, 'NB 550 ขายได้แต่ไม่ได้ปักหมุด');
  });

  test('สินค้า draft / แบรนด์ปิด / หมวดปิด / สีปิด ไม่แสดง', async () => {
    const e = freshDb();
    const service = serviceFor(e);
    e.changes("UPDATE products SET status = 'draft' WHERE id = 1");
    e.changes('UPDATE brands SET is_active = 0 WHERE slug = ?', 'vans');
    e.changes('UPDATE categories SET is_active = 0 WHERE slug = ?', 'boots-outdoor');
    e.changes('UPDATE product_colors SET is_active = 0 WHERE id = 7'); // Samba สีดำ
    const ids = await allIds(service, {});
    for (const hidden of [1, 9, 13]) assert.equal(ids.includes(hidden), false, `id ${hidden}`);
    assert.equal(await service.getProduct('nike-air-force-1-07'), null);
    assert.equal(await service.getProduct('vans-old-skool'), null);
    const samba = await service.getProduct('adidas-samba-og');
    assert.deepEqual(samba.colors.map((c) => c.id), [6]);
    assert.deepEqual(samba.colors[0].sizes.length, samba.sizeChart.length);
    assert.equal((await allIds(service, { model: 'Samba', color: ['black'] })).length, 0, 'สีที่ปิดไม่ถูกนับในตัวกรองสี');
    assert.equal((await service.listProducts({ model: 'Samba' })).items[0].colors.length, 1);
    assert.equal((await service.brands()).some((b) => b.slug === 'vans'), false);
    const f = await service.filters();
    assert.equal(f.categories.some((c) => c.slug === 'boots-outdoor'), false);
    assert.equal(f.models.some((m) => m.model === 'Air Force 1'), false);
  });

  test('รูปที่อัปโหลด: รูปตามสี + รูปทุกสี + รูปหลักบนการ์ด, รูป private ไม่แสดง', async () => {
    const e = freshDb();
    const service = serviceFor(e);
    e.changes(`INSERT INTO media_files (id, context, visibility, file_path, original_name, mime_type, size_bytes, width, height) VALUES
      (901, 'product', 'public', 'products/2026/11/af1-white.webp', 'a.webp', 'image/webp', 1000, 1600, 1200),
      (902, 'product', 'public', 'products/2026/11/af1-any.webp', 'b.webp', 'image/webp', 1000, 1600, 1200),
      (903, 'product', 'private', 'products/2026/11/secret.webp', 'c.webp', 'image/webp', 1000, 1600, 1200)`);
    e.changes(`INSERT INTO product_images (product_id, color_id, media_id, alt_text, is_primary, sort_order) VALUES
      (1, 1, 901, 'AF1 สีขาว', 1, 1), (1, NULL, 902, NULL, 0, 2), (1, 2, 903, NULL, 0, 3)`);
    const p = await service.getProduct('nike-air-force-1-07');
    assert.deepEqual(p.colors[0].images.map((i) => i.url), ['/uploads/products/2026/11/af1-white.webp', '/uploads/products/2026/11/af1-any.webp']);
    assert.deepEqual(p.colors[1].images.map((i) => i.url), ['/uploads/products/2026/11/af1-any.webp']);
    assert.equal(p.colors[1].images[0].alt, p.name, 'ไม่มี alt → ใช้ชื่อสินค้า');
    const card = (await service.listProducts({ model: 'Air Force 1' })).items[0];
    assert.equal(card.image.url, '/uploads/products/2026/11/af1-white.webp');
  });
});

// ---------------------------------------------------------------- รายละเอียดสินค้า
describe('getProduct', () => {
  const e = freshDb();
  const service = serviceFor(e);

  test('สี → ไซซ์ → สต็อกแยกตามสีและไซซ์ ตรงกับตาราง inventory', async () => {
    const p = await service.getProduct('nike-air-force-1-07');
    assert.equal(p.colors.length, 2);
    const rows = e.q(`SELECT pv.id, pv.color_id, s.eu_size, i.quantity_on_hand - i.quantity_reserved AS a, i.low_stock_threshold t
                        FROM product_variants pv JOIN sizes s ON s.id = pv.size_id JOIN inventory i ON i.variant_id = pv.id
                       WHERE pv.product_id = 1`);
    const sizes = p.colors.flatMap((c) => c.sizes.map((s) => ({ ...s, colorId: c.id })));
    assert.equal(sizes.length, rows.length);
    for (const r of rows) {
      const s = sizes.find((x) => x.variantId === r.id);
      assert.equal(s.colorId, r.color_id);
      assert.equal(s.eu, Number(r.eu_size));
      const expected = r.a <= 0 ? 'out_of_stock' : r.a <= r.t ? 'low_stock' : 'in_stock';
      assert.equal(s.stock, expected, `variant ${r.id}`);
      assert.equal(s.remaining, expected === 'low_stock' ? r.a : null);
      assert.match(s.sku, /^DX-0001-/);
    }
    assert.deepEqual(p.sizeChart.map((s) => s.eu), [...new Set(rows.map((r) => Number(r.eu_size)))].sort((a, b) => a - b));
    assert.ok(p.sizeChart.every((s) => s.us && s.uk && s.cm));
  });

  test('ข้อมูลครบตาม System Requirements: แบรนด์ รุ่น วัสดุ การจัดส่ง สถานะ คำอธิบาย', async () => {
    const p = await service.getProduct('timberland-6-inch-premium-boot');
    assert.equal(p.brand.name, 'Timberland');
    assert.equal(p.model, '6-Inch Premium');
    assert.equal(p.category.slug, 'boots-outdoor');
    assert.match(p.material, /นูบัค/);
    assert.deepEqual(p.shipping, { minDays: 2, maxDays: 5 });
    assert.match(p.description, /^\[ข้อมูลตัวอย่าง\]/);
    assert.equal(p.stockStatus, 'in_stock');
    assert.equal(p.sizeChart[0].eu, 40, 'รุ่นผู้ชายเริ่ม EU 40');
  });

  test('สินค้าที่เกี่ยวข้อง: ไม่รวมตัวเอง ≤ 4 หมวดเดียวกันก่อน', async () => {
    const p = await service.getProduct('nike-air-force-1-07');
    assert.ok(p.related.length > 0 && p.related.length <= 4);
    assert.equal(p.related.some((r) => r.id === p.id), false);
    const firstOther = p.related.findIndex((r) => r.category.slug !== 'lifestyle');
    if (firstOther !== -1) assert.ok(p.related.slice(firstOther).every((r) => r.category.slug !== 'lifestyle'));
    assert.ok(p.related.every((r) => r.category.slug === 'lifestyle' || r.brand.slug === 'nike'));
  });

  test('slug ที่ไม่มี → null', async () => {
    assert.equal(await service.getProduct('no-such-shoe'), null);
  });
});

// ---------------------------------------------------------------- หน้าแรก ตัวกรอง ค่าตั้ง
describe('home / filters / settings', () => {
  test('หน้าแรก: แนะนำ ใหม่ ขายดี หมวด แบรนด์ โปรโมชั่น', async () => {
    const e = freshDb();
    const service = serviceFor(e);
    const h = await service.home();
    assert.ok(h.featured.length > 0 && h.featured.every((p) => p.badges.featured));
    assert.equal(h.newArrivals.length, 8);
    for (let i = 1; i < h.newArrivals.length; i += 1) assert.ok(h.newArrivals[i - 1].releasedAt >= h.newArrivals[i].releasedAt);
    assert.ok(h.bestSellers.length > 0 && h.bestSellers.every((p) => p.badges.bestSeller));
    assert.deepEqual(h.categories.map((c) => c.slug), ['lifestyle', 'basketball', 'running', 'sportstyle', 'streetwear', 'boots-outdoor']);
    assert.equal(h.brands.length, 9);
    assert.deepEqual(h.promotions.map((p) => p.code), ['WELCOME10', 'DEX500'], 'show_on_homepage = 1 เท่านั้น');
    assert.deepEqual(h.banners, []);
    assert.equal(h.newArrivalDays, 60);
  });

  test('โปรโมชั่นหมดอายุ / ปิด / ใช้ครบ / ส่วนตัว / ลบแล้ว ไม่แสดง · แสดงเป้าหมายของโปรเฉพาะหมวด', async () => {
    const e = freshDb();
    const service = serviceFor(e);
    e.changes("UPDATE promotions SET ends_at = '2026-11-16 09:59:59' WHERE id = 1");          // หมดก่อน 10:00
    e.changes('UPDATE promotions SET usage_limit_total = 3, used_count = 3 WHERE id = 2');    // ใช้ครบ
    e.changes('UPDATE promotions SET show_on_homepage = 1 WHERE id = 3');
    assert.deepEqual((await service.home()).promotions.map((p) => [p.code, p.targets]), [['RUN15', ['Running Sneakers']]]);
    e.changes('UPDATE promotions SET deleted_at = ? WHERE id = 3', '2026-11-01 00:00:00');
    assert.deepEqual((await service.home()).promotions, []);
  });

  test('แบนเนอร์: เฉพาะที่เปิดและอยู่ในช่วงเวลา, ลิงก์ภายนอกถูกตัดทิ้ง', async () => {
    const e = freshDb();
    const service = serviceFor(e);
    e.changes(`INSERT INTO media_files (id, context, visibility, file_path, original_name, mime_type, size_bytes, width, height)
               VALUES (950, 'banner', 'public', 'banners/hero.webp', 'h.webp', 'image/webp', 10, 1920, 800)`);
    e.changes(`INSERT INTO banners (title, link_url, media_id, placement, sort_order, is_active, starts_at, ends_at) VALUES
      ('A', '/shop?category=running', 950, 'hero', 1, 1, NULL, NULL),
      ('B', 'https://evil.example', 950, 'hero', 2, 1, NULL, NULL),
      ('C', '/shop', 950, 'hero', 3, 1, '2026-12-01 00:00:00', NULL),
      ('D', '/shop', 950, 'hero', 4, 0, NULL, NULL),
      ('E', '/shop', 950, 'promo_strip', 5, 1, NULL, NULL)`);
    const { banners } = await service.home();
    assert.deepEqual(banners.map((b) => [b.title, b.link]), [['A', '/shop?category=running'], ['B', null]]);
    assert.equal(banners[0].image.url, '/uploads/banners/hero.webp');
  });

  test('ตัวกรอง: ไซซ์เรียงตามลำดับ, กลุ่มสีตามลำดับมาตรฐาน, ช่วงราคา', async () => {
    const e = freshDb();
    const f = await serviceFor(e).filters();
    assert.equal(f.brands.length, 9);
    assert.equal(f.models.length, 13);
    assert.deepEqual(f.sizes.map((s) => s.eu), [36.5, 37.5, 38, 38.5, 39, 40, 40.5, 41, 42, 42.5, 43, 44, 44.5, 45, 46]);
    assert.deepEqual(f.colors.map((c) => c.family), ['black', 'white', 'grey', 'brown', 'beige', 'red', 'green', 'blue']);
    assert.deepEqual(f.price, { min: 2490, max: 7900 });
    assert.deepEqual(f.sorts, ['newest', 'best_selling', 'price_asc', 'price_desc', 'featured']);
  });

  test('ค่าตั้งสาธารณะ: แปลงชนิดข้อมูล และไม่มีค่าที่ไม่เปิดเผย', async () => {
    const e = freshDb();
    const s = await serviceFor(e).publicSettings();
    assert.equal(s['intro.enabled'], true);
    assert.equal(s['shipping.flat_fee'], 60);
    assert.equal(typeof s['store.business_hours'], 'object');
    assert.equal('order.payment_window_hours' in s, false);
    assert.equal('booking.max_per_slot' in s, false);
    e.changes("UPDATE store_settings SET setting_value = 'false' WHERE setting_key = 'intro.enabled'");
    assert.equal((await serviceFor(e).publicSettings())['intro.enabled'], false);
  });
});
