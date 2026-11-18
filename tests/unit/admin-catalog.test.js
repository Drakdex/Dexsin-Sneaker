'use strict';

/**
 * tests/unit/admin-catalog.test.js — ผู้ดูแลจัดการแคตตาล็อก (Phase 8.4)
 * ฐานข้อมูลจริงของโปรเจกต์บน node:sqlite · ตรวจด้วยว่าข้อมูลที่ผู้ดูแลเพิ่ม "แสดงจริง" ผ่าน catalog.service ของหน้าร้าน
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createSqliteDb } = require('../helpers-sqlite');
const { createAudit } = require('../../server/services/admin/audit');
const { createAdminProductsService, skuOf } = require('../../server/services/admin/products.service');
const { createAdminTaxonomyService } = require('../../server/services/admin/taxonomy.service');
const { createCatalogService } = require('../../server/services/catalog.service');

const ADMIN = { adminId: 1, ip: '127.0.0.1' };
const now = () => new Date('2026-11-16T03:00:00Z');
const file = (n) => ({ filePath: `product/2026/11/test-${n}.webp`, originalName: `p${n}.webp`, mimeType: 'image/webp', sizeBytes: 2048, width: 1200, height: 900, checksum: `c${n}` });

function setup() {
  const { engine, db } = createSqliteDb({ demo: false });
  const removed = [];
  const removeFile = async (p, vis) => { removed.push([p, vis]); return true; };
  const audit = createAudit({ now });
  const products = createAdminProductsService({ db, audit, removeFile, now });
  const taxonomy = createAdminTaxonomyService({ db, audit, removeFile, now });
  const catalog = createCatalogService({ query: (sql, p) => db.query(sql, p), now });
  const one = (sql, ...p) => ({ ...engine.one(sql, ...p) });
  const actions = () => engine.db.prepare('SELECT action FROM admin_activity_logs ORDER BY id').all().map((r) => r.action);
  return { engine, db, products, taxonomy, catalog, one, removed, actions };
}
const rejects = (p, status, code, field) => assert.rejects(p, (e) => {
  assert.equal(e.statusCode, status, e.message);
  if (code) assert.equal(e.code, code);
  if (field) assert.ok((e.details || []).some((d) => d.field === field), JSON.stringify(e.details));
  return true;
});
const base = {
  name: 'Nike Test Runner', slug: 'nike-test-runner', brandId: 1, categoryId: 3, model: 'Test Runner', modelCode: 'TR-01', material: 'Mesh',
  gender: 'unisex', shortDescription: '[ทดสอบ]', description: null, basePrice: 4200, salePrice: null, shippingDaysMin: 1, shippingDaysMax: 3,
  status: 'draft', isFeatured: false, isBestSeller: false, isBookable: true, releasedAt: '2026-11-01',
};

describe('สินค้า → สี → SKU → สต็อก → หน้าร้าน', () => {
  test('สร้างสินค้า draft (ไม่แสดงหน้าร้าน) → สี → ไซซ์ + สต็อกเริ่มต้น → เปิดขาย → หน้าร้านเห็นสี/ไซซ์/สต็อกจริง', async () => {
    const { products, catalog, one, actions } = setup();
    let d = await products.create(base, ADMIN);
    const id = d.product.id;
    assert.deepEqual([d.product.status, d.product.slug, d.product.releasedAt, d.colors.length], ['draft', 'nike-test-runner', '2026-11-01', 0]);
    assert.equal(await catalog.getProduct('nike-test-runner'), null);

    await rejects(products.create({ ...base, name: 'ซ้ำ' }, ADMIN), 409, 'SLUG_TAKEN', 'slug');
    await rejects(products.create({ ...base, slug: 'x-1', brandId: 999 }, ADMIN), 422, 'VALIDATION_ERROR', 'brandId');
    await rejects(products.create({ ...base, slug: 'x-2', salePrice: 4200 }, ADMIN), 422, 'VALIDATION_ERROR', 'salePrice');

    d = await products.addColor(id, { name: 'Triple Black', code: 'BLK', hex: '#111111', family: 'black', sortOrder: 1 }, ADMIN);
    const colorId = d.colors[0].id;
    await rejects(products.addColor(id, { name: 'อีกสี', code: 'BLK', family: 'black' }, ADMIN), 409, 'COLOR_CODE_TAKEN', 'code');

    const sizes = d.options.sizes.filter((s) => [41, 42, 42.5].includes(s.eu)).map((s) => s.id);
    d = await products.addVariants(colorId, { sizeIds: sizes, initialStock: 4, lowStockThreshold: 2 }, ADMIN);
    const v = d.colors[0].variants;
    assert.deepEqual(v.map((x) => x.sku), [skuOf(id, 'BLK', 41), skuOf(id, 'BLK', 42), skuOf(id, 'BLK', 42.5)]);
    assert.equal(v[2].sku, `DX-${String(id).padStart(4, '0')}-BLK-425`);
    assert.deepEqual(v.map((x) => [x.onHand, x.reserved, x.threshold]), [[4, 0, 2], [4, 0, 2], [4, 0, 2]]);
    assert.equal(one("SELECT COUNT(*) AS n FROM inventory_movements WHERE movement_type = 'restock' AND note = 'สต็อกเริ่มต้น (เพิ่มไซซ์ใหม่)'").n, 3);
    await rejects(products.addVariants(colorId, { sizeIds: [sizes[0]] }, ADMIN), 409, 'VARIANT_EXISTS');

    d = await products.update(id, { ...base, status: 'active', salePrice: 3900 }, ADMIN);
    const shop = await catalog.getProduct('nike-test-runner');
    assert.equal(shop.price.effective, 3900);
    assert.deepEqual(shop.colors.map((c) => c.name), ['Triple Black']);
    assert.deepEqual(shop.colors[0].sizes.map((s) => s.eu), [41, 42, 42.5]);

    // ปิดไซซ์ 42 → หน้าร้านไม่เห็นไซซ์นั้น
    await products.updateVariant(v[1].id, { isActive: false, lowStockThreshold: 2 }, ADMIN);
    assert.deepEqual((await catalog.getProduct('nike-test-runner')).colors[0].sizes.map((s) => s.eu), [41, 42.5]);
    // ปิดสี → ไม่มีสีให้เลือก
    await products.updateColor(colorId, { name: 'Triple Black', hex: '#111111', family: 'black', sortOrder: 1, isActive: false }, ADMIN);
    assert.equal((await catalog.getProduct('nike-test-runner')).colors.length, 0);
    // "ลบ" = archived → หน้าร้าน 404
    await products.update(id, { ...base, status: 'archived' }, ADMIN);
    assert.equal(await catalog.getProduct('nike-test-runner'), null);
    assert.deepEqual(actions(), ['product.create', 'color.create', 'variant.create', 'product.update', 'variant.update', 'color.update', 'product.update']);
  });

  test('เติม/ปรับสต็อก: บันทึก movement + ผู้ทำ · ปรับต่ำกว่าที่จองไว้ไม่ได้ · ปรับต้องมีเหตุผล · รายการใกล้หมด', async () => {
    const { engine, products } = setup();
    engine.db.exec('UPDATE inventory SET quantity_on_hand = 3, quantity_reserved = 2, low_stock_threshold = 2 WHERE variant_id = 1');
    let v = await products.restock(1, { quantity: 5, note: 'ใบรับของ #12' }, ADMIN);
    assert.deepEqual([v.onHand, v.reserved, v.available], [8, 2, 6]);
    await rejects(products.adjust(1, { quantityOnHand: 1, note: 'นับสต็อก' }, ADMIN), 409, 'STOCK_BELOW_RESERVED');
    await rejects(products.adjust(1, { quantityOnHand: 4 }, ADMIN), 422);
    v = await products.adjust(1, { quantityOnHand: 4, note: 'ของเสีย 4 คู่' }, ADMIN);
    assert.deepEqual([v.onHand, v.available], [4, 2]);
    const m = await products.movements(1, { page: 1, limit: 2 });
    assert.deepEqual(m.items.map((x) => [x.type, x.change, x.note, x.by]), [['adjustment', -4, 'ของเสีย 4 คู่', 'Dexsin Admin'], ['restock', 5, 'ใบรับของ #12', 'Dexsin Admin']]);
    assert.ok(m.meta.total >= 2);
    assert.deepEqual((await products.stockList({ stock: 'low', q: v.sku })).items.map((x) => [x.id, x.available]), [[1, 2]]);
    const low = await products.stockList({ stock: 'low' });
    assert.ok(low.items.every((x) => x.available <= x.threshold));
    assert.deepEqual(low.items.map((x) => x.available), [...low.items.map((x) => x.available)].sort((a, b) => a - b));
    const out = await products.stockList({ stock: 'out' });
    assert.ok(out.items.every((x) => x.available <= 0));
    assert.equal((await products.stockList({ stock: 'all', q: v.sku })).items[0].id, 1);
  });

  test('รายการสินค้า: ค้นหาชื่อ/SKU · กรองสถานะ/สต็อก · % ไม่ใช่ wildcard', async () => {
    const { products } = setup();
    const all = await products.list({});
    assert.ok(all.meta.total >= 13);
    const af1 = await products.list({ q: 'air force' });
    assert.ok(af1.items.length >= 1 && af1.items.every((x) => /air force/i.test(x.name)));
    assert.equal((await products.list({ q: 'DX-0001-WHT' })).items[0].id, 1);
    assert.equal((await products.list({ q: '%' })).meta.total, 0);
    assert.equal((await products.list({ status: 'archived' })).meta.total, 0);
    const low = await products.list({ stock: 'low' });
    assert.ok(low.items.every((x) => x.lowCount > 0));
  });
});

describe('รูปสินค้า', () => {
  test('อัปโหลดตามสี (รูปแรกเป็นรูปหลัก) · หน้าร้านเห็นรูปของสีนั้น · ตั้งรูปหลัก · เรียง · ลบ (ลบไฟล์ + ย้ายรูปหลัก)', async () => {
    const { products, catalog, removed, one } = setup();
    const d0 = await products.detail(1);
    const white = d0.colors[0].id;
    let d = await products.addImages(1, { colorId: white, altText: 'ด้านข้าง' }, [file(1), file(2)], ADMIN);
    let imgs = d.colors[0].images;
    assert.deepEqual(imgs.map((i) => [i.isPrimary, i.alt]), [[true, 'ด้านข้าง'], [false, 'ด้านข้าง']]);
    assert.equal(imgs[0].url, '/uploads/product/2026/11/test-1.webp');
    d = await products.addImages(1, {}, [file(3)], ADMIN);
    assert.equal(d.genericImages.length, 1);
    await rejects(products.addImages(1, { colorId: 999 }, [file(9)], ADMIN), 404);
    const otherColor = Number(one('SELECT id FROM product_colors WHERE product_id = 2 LIMIT 1').id);
    await rejects(products.addImages(1, { colorId: otherColor }, [file(9)], ADMIN), 422, 'VALIDATION_ERROR', 'colorId');

    const shop = await catalog.getProduct(d0.product.slug);
    assert.deepEqual(shop.colors[0].images.map((i) => i.url), ['/uploads/product/2026/11/test-1.webp', '/uploads/product/2026/11/test-2.webp', '/uploads/product/2026/11/test-3.webp']);
    assert.equal(shop.colors[1].images.length, 1, 'รูปไม่ระบุสีใช้ได้ทุกสี');
    assert.equal((await catalog.listProducts({ q: 'Air Force 1' })).items.find((x) => x.id === 1).image.url, '/uploads/product/2026/11/test-1.webp');

    d = await products.setPrimary(imgs[1].id, ADMIN);
    assert.equal(d.colors[0].images[0].id, imgs[1].id);
    d = await products.reorder(1, { imageIds: [imgs[1].id, d.genericImages[0].id, imgs[0].id] }, ADMIN);
    await rejects(products.reorder(1, { imageIds: [999] }, ADMIN), 422);
    d = await products.updateImage(imgs[0].id, { altText: 'มุมบน' }, ADMIN);
    assert.equal(d.colors[0].images.find((i) => i.id === imgs[0].id).alt, 'มุมบน');

    d = await products.removeImage(imgs[1].id, ADMIN); // ลบรูปหลัก → รูปถัดไปเป็นหลักแทน
    assert.deepEqual(removed, [['product/2026/11/test-2.webp', 'public']]);
    assert.equal([...d.colors[0].images, ...d.genericImages].filter((i) => i.isPrimary).length, 1);
    assert.equal(one('SELECT COUNT(*) AS n FROM media_files WHERE file_path = ?', 'product/2026/11/test-2.webp').n, 0);
  });
});

describe('แบรนด์ / หมวดหมู่ / แบนเนอร์', () => {
  test('แบรนด์: สร้าง · slug ซ้ำ 409 · ปิดใช้งาน · ลบได้เฉพาะที่ไม่มีสินค้า', async () => {
    const { taxonomy } = setup();
    const id = await taxonomy.brands.create({ name: 'Reebok', slug: 'reebok', sortOrder: 10, isActive: true }, ADMIN);
    await rejects(taxonomy.brands.create({ name: 'Reebok 2', slug: 'reebok' }, ADMIN), 409, 'SLUG_TAKEN');
    await taxonomy.brands.update(id, { name: 'Reebok', slug: 'reebok', isActive: false }, ADMIN);
    const list = await taxonomy.brands.list();
    assert.equal(list.find((b) => b.id === id).isActive, false);
    assert.ok(list.find((b) => b.slug === 'nike').productCount > 0);
    await rejects(taxonomy.brands.remove(1, ADMIN), 409, 'IN_USE');
    await taxonomy.brands.remove(id, ADMIN);
    assert.ok(!(await taxonomy.brands.list()).some((b) => b.id === id));
  });

  test('แบรนด์ที่มีสินค้า: ลบพร้อมย้ายสินค้าไปแบรนด์อื่น (moveTo) · สินค้าไม่หาย หน้าร้านยังเห็น', async () => {
    const { taxonomy, catalog, one, actions } = setup();
    const count = (brandId) => one('SELECT COUNT(*) AS n FROM products WHERE brand_id = ?', brandId).n;
    const before = { from: count(1), to: count(2), all: one('SELECT COUNT(*) AS n FROM products').n };
    assert.ok(before.from > 0);
    await rejects(taxonomy.brands.remove(1, ADMIN, { moveTo: 1 }), 422, 'VALIDATION_ERROR', 'moveTo');
    await rejects(taxonomy.brands.remove(1, ADMIN, { moveTo: 999 }), 422, 'VALIDATION_ERROR', 'moveTo');
    assert.equal(count(1), before.from, 'ล้มแล้วไม่มีอะไรถูกย้าย');

    const moved = await taxonomy.brands.remove(1, ADMIN, { moveTo: 2 });
    assert.deepEqual([moved.products, moved.to.id], [before.from, 2]);
    assert.equal(count(2), before.to + before.from);
    assert.equal(one('SELECT COUNT(*) AS n FROM products').n, before.all, 'ไม่มีสินค้าถูกลบ');
    assert.ok(!(await taxonomy.brands.list()).some((b) => b.id === 1));
    assert.equal(actions().at(-1), 'brand.delete');
    const slug = (await taxonomy.brands.list()).find((b) => b.id === 2).slug;
    const shop = await catalog.listProducts({ brand: [slug], limit: 48 });
    assert.equal(shop.meta.total, one("SELECT COUNT(*) AS n FROM products WHERE brand_id = 2 AND status = 'active'").n, 'หน้าร้านเห็นสินค้าที่ย้ายมาใต้แบรนด์ใหม่');
  });

  test('หมวดหมู่ที่อยู่ในโปรโมชั่น: ย้ายสินค้า + เงื่อนไขโปรโมชั่น · โปรโมชั่นที่อ้างทั้งสองหมวดไม่เกิดแถวซ้ำ', async () => {
    const { taxonomy, engine, one } = setup();
    const running = (await taxonomy.categories.list()).find((c) => c.promotionCount > 0);
    assert.ok(running, 'seed มีหมวดที่อยู่ในเงื่อนไขโปรโมชั่น');
    const dest = (await taxonomy.categories.list()).find((c) => c.id !== running.id);
    const promo = one('SELECT promotion_id AS p FROM promotion_targets WHERE category_id = ?', running.id).p;
    engine.db.prepare('INSERT INTO promotion_targets (promotion_id, category_id) VALUES (?, ?)').run(promo, dest.id);
    await rejects(taxonomy.categories.remove(running.id, ADMIN), 409, 'IN_USE');

    const moved = await taxonomy.categories.remove(running.id, ADMIN, { moveTo: dest.id });
    assert.equal(moved.promotionTargets, 1);
    assert.equal(one('SELECT COUNT(*) AS n FROM products WHERE category_id = ?', running.id).n, 0);
    assert.equal(one('SELECT COUNT(*) AS n FROM promotion_targets WHERE promotion_id = ? AND category_id = ?', promo, dest.id).n, 1, 'ไม่ซ้ำ');
    assert.equal(one('SELECT COUNT(*) AS n FROM promotion_targets WHERE category_id = ?', running.id).n, 0);
  });

  test('หมวดหมู่: หมวดแม่ต้องไม่ใช่ตัวเอง · ลบหมวดแม่แล้วหมวดลูกไม่ค้าง', async () => {
    const { taxonomy } = setup();
    const parent = await taxonomy.categories.create({ name: 'Kids', slug: 'kids', isActive: true }, ADMIN);
    const child = await taxonomy.categories.create({ name: 'Kids Running', slug: 'kids-running', parentId: parent }, ADMIN);
    await rejects(taxonomy.categories.update(parent, { name: 'Kids', slug: 'kids', parentId: parent }, ADMIN), 422, 'VALIDATION_ERROR', 'parentId');
    await rejects(taxonomy.categories.create({ name: 'x', slug: 'x', parentId: 999 }, ADMIN), 404);
    await taxonomy.categories.remove(parent, ADMIN);
    assert.equal((await taxonomy.categories.list()).find((c) => c.id === child).parentId, null);
  });

  test('แบนเนอร์: ต้องมีรูป · แสดงในหน้าแรกตามช่วงเวลา · เปลี่ยนรูป (ลบไฟล์เก่า) · ลบ', async () => {
    const { taxonomy, catalog, removed } = setup();
    await rejects(taxonomy.banners.create({ title: 'x' }, null, ADMIN), 400, 'FILE_REQUIRED');
    const b = { title: 'Holiday Drop', subtitle: '[ตัวอย่าง]', ctaLabel: 'ดูสินค้า', linkUrl: '/shop?on_sale=1', placement: 'hero', sortOrder: 1, isActive: true, startsAt: null, endsAt: null };
    const id = await taxonomy.banners.create(b, { ...file(5), filePath: 'banner/2026/11/b1.webp' }, ADMIN);
    let list = await taxonomy.banners.list();
    assert.deepEqual([list[0].id, list[0].live, list[0].image.url], [id, true, '/uploads/banner/2026/11/b1.webp']);
    assert.deepEqual((await catalog.home()).banners.map((x) => [x.title, x.link]), [['Holiday Drop', '/shop?on_sale=1']]);

    await taxonomy.banners.update(id, { ...b, startsAt: '2026-12-01 00:00:00' }, { ...file(6), filePath: 'banner/2026/11/b2.webp' }, ADMIN);
    list = await taxonomy.banners.list();
    assert.deepEqual([list[0].live, list[0].startsAt, list[0].image.url], [false, '2026-12-01 00:00', '/uploads/banner/2026/11/b2.webp']);
    assert.deepEqual(removed, [['banner/2026/11/b1.webp', 'public']]);
    assert.equal((await catalog.home()).banners.length, 0, 'ยังไม่ถึงเวลาเริ่ม');

    await taxonomy.banners.remove(id, ADMIN);
    assert.deepEqual(await taxonomy.banners.list(), []);
    assert.deepEqual(removed.at(-1), ['banner/2026/11/b2.webp', 'public']);
  });
});
