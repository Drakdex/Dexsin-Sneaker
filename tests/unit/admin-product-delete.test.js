'use strict';

/**
 * tests/unit/admin-product-delete.test.js — Phase 8.7 ลบสินค้า / เก็บเข้าคลัง (5 ธ.ค. 2026)
 * ฐานข้อมูลจริงของโปรเจกต์บน node:sqlite (FK เปิดอยู่ — CASCADE / RESTRICT ทำงานเหมือน MySQL)
 * กติกา: เคยมีคำสั่งซื้อ / การจอง / สต็อกเคลื่อนไหวจากการขาย → เก็บเข้าคลัง (ประวัติคำสั่งซื้อไม่ถูกแตะ)
 *        ไม่เคย → ลบถาวรได้เมื่อพิมพ์ชื่อสินค้ายืนยัน · หน้าร้านไม่แสดงทั้งสองกรณี
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createSqliteDb } = require('../helpers-sqlite');
const { createAudit } = require('../../server/services/admin/audit');
const { createAdminProductsService } = require('../../server/services/admin/products.service');
const { createCatalogService } = require('../../server/services/catalog.service');
const { createCartService } = require('../../server/services/cart.service');
const { createSettings } = require('../../server/services/settings.service');

const ADMIN = { adminId: 1, ip: '127.0.0.1' };
const now = () => new Date('2026-11-16T03:00:00Z');
const file = (n) => ({ filePath: `product/2026/12/del-${n}.webp`, originalName: `d${n}.webp`, mimeType: 'image/webp', sizeBytes: 2048, width: 1200, height: 900, checksum: `d${n}` });

function setup({ demo = false } = {}) {
  const { engine, db } = createSqliteDb({ demo });
  const removed = [];
  const products = createAdminProductsService({ db, audit: createAudit({ now }), removeFile: async (p) => { removed.push(p); return true; }, now });
  const catalog = createCatalogService({ query: (sql, p) => db.query(sql, p), now });
  const cart = createCartService({ db, settings: createSettings(db) });
  const one = (sql, ...p) => ({ ...engine.one(sql, ...p) });
  const n = (sql, ...p) => Number(Object.values(engine.one(sql, ...p))[0]);
  const run = (sql, ...p) => engine.db.prepare(sql).run(...p);
  const actions = () => engine.db.prepare('SELECT action FROM admin_activity_logs ORDER BY id').all().map((r) => r.action);
  return { db, products, catalog, cart, one, n, run, actions, removed };
}
const rejects = (p, status, code, field) => assert.rejects(p, (e) => {
  assert.equal(e.statusCode, status, e.message);
  if (code) assert.equal(e.code, code);
  if (field) assert.ok((e.details || []).some((d) => d.field === field), JSON.stringify(e.details));
  return true;
});

/** สินค้าใหม่ที่เปิดขาย มีสี ไซซ์ สต็อก รูป อยู่ในตะกร้า รายการโปรด และเงื่อนไขโปรโมชั่น — แต่ยังไม่เคยขาย */
async function freshProduct(t, slug = 'del-test-runner') {
  let d = await t.products.create({
    name: 'Delete Test Runner', slug, brandId: 1, categoryId: 3, model: 'DTR', modelCode: 'DTR-01', material: 'Mesh', gender: 'unisex',
    shortDescription: '[ทดสอบ]', description: null, basePrice: 3000, salePrice: null, shippingDaysMin: 1, shippingDaysMax: 3,
    status: 'active', isFeatured: false, isBestSeller: false, isBookable: true, releasedAt: '2026-11-01',
  }, ADMIN);
  const id = d.product.id;
  d = await t.products.addColor(id, { name: 'Black', code: 'BLK', hex: '#111111', family: 'black', sortOrder: 1 }, ADMIN);
  const colorId = d.colors[0].id;
  const sizes = t.n('SELECT COUNT(*) FROM sizes') ? [1, 2].map((k) => Number(t.one('SELECT id FROM sizes ORDER BY id LIMIT 1 OFFSET ?', k).id)) : [];
  d = await t.products.addVariants(colorId, { sizeIds: sizes, initialStock: 3, lowStockThreshold: 1 }, ADMIN);
  await t.products.addImages(id, { colorId, altText: 'ข้าง' }, [file(`${id}a`), file(`${id}b`)], ADMIN);
  const variantId = Number(t.one('SELECT id FROM product_variants WHERE product_id = ? ORDER BY id LIMIT 1', id).id);
  t.run('INSERT INTO cart_items (user_id, variant_id, quantity) VALUES (2, ?, 1)', variantId);
  t.run('INSERT INTO wishlists (user_id, product_id) VALUES (2, ?)', id);
  const promoId = Number(t.one('SELECT id FROM promotions ORDER BY id LIMIT 1').id);
  t.run('INSERT INTO promotion_targets (promotion_id, product_id) VALUES (?, ?)', promoId, id);
  return { id, colorId, variantId, promoId };
}

describe('8.7 ลบสินค้าที่ไม่เคยขาย → ลบถาวร', () => {
  test('ผลกระทบ = delete · ต้องพิมพ์ชื่อตรง · ลบครบทุกตาราง + ไฟล์รูป · โปรโมชั่นยังอยู่ · หน้าร้านไม่เห็น', async () => {
    const t = setup();
    const { id, promoId } = await freshProduct(t);
    assert.ok(await t.catalog.getProduct('del-test-runner'), 'ก่อนลบต้องเห็นในหน้าร้าน');

    const info = await t.products.deletionImpact(id);
    assert.equal(info.action, 'delete');
    assert.deepEqual(
      [info.impact.orders, info.impact.bookings, info.impact.carts, info.impact.wishlists, info.impact.promotions, info.impact.stockOnHand, info.impact.variants, info.impact.images],
      [0, 0, 1, 1, 1, 6, 2, 2],
    );

    await rejects(t.products.remove(id, {}, ADMIN), 422, 'VALIDATION_ERROR', 'confirmName');
    await rejects(t.products.remove(id, { confirmName: 'delete test runner' }, ADMIN), 422, 'VALIDATION_ERROR', 'confirmName');
    assert.equal(t.n('SELECT COUNT(*) FROM products WHERE id = ?', id), 1, 'ยืนยันผิด = ไม่มีอะไรถูกลบ');

    const r = await t.products.remove(id, { confirmName: '  Delete Test Runner ' }, ADMIN);
    assert.equal(r.result, 'deleted');
    for (const [table, where] of [['products', 'id = ?'], ['product_colors', 'product_id = ?'], ['product_variants', 'product_id = ?'], ['product_images', 'product_id = ?'],
      ['wishlists', 'product_id = ?'], ['promotion_targets', 'product_id = ?']]) {
      assert.equal(t.n(`SELECT COUNT(*) FROM ${table} WHERE ${where}`, id), 0, `${table} ยังเหลือ`);
    }
    assert.equal(t.n("SELECT COUNT(*) FROM media_files WHERE file_path LIKE 'product/2026/12/del-%'"), 0);
    assert.equal(t.n('SELECT COUNT(*) FROM cart_items WHERE variant_id NOT IN (SELECT id FROM product_variants)'), 0);
    assert.equal(t.n('SELECT COUNT(*) FROM inventory WHERE variant_id NOT IN (SELECT id FROM product_variants)'), 0);
    assert.equal(t.n('SELECT COUNT(*) FROM promotions WHERE id = ?', promoId), 1, 'โปรโมชั่นต้องยังอยู่');
    assert.equal(t.removed.length, 2, 'ลบไฟล์รูปจริงหลัง commit');
    assert.equal(await t.catalog.getProduct('del-test-runner'), null);
    assert.ok(t.actions().includes('product.delete'));
    await rejects(t.products.remove(id, {}, ADMIN), 404, 'PRODUCT_NOT_FOUND');
  });

  test('รูปที่สินค้าอื่นใช้ร่วม (media เดียวกัน) ไม่ถูกลบไฟล์', async () => {
    const t = setup();
    const a = await freshProduct(t, 'del-a');
    const b = await freshProduct(t, 'del-b');
    const mediaId = Number(t.one('SELECT media_id FROM product_images WHERE product_id = ? ORDER BY id LIMIT 1', a.id).media_id);
    t.run('UPDATE product_images SET media_id = ? WHERE id = (SELECT id FROM product_images WHERE product_id = ? ORDER BY id LIMIT 1)', mediaId, b.id);
    t.removed.length = 0;
    await t.products.remove(a.id, { confirmName: 'Delete Test Runner' }, ADMIN);
    assert.equal(t.n('SELECT COUNT(*) FROM media_files WHERE id = ?', mediaId), 1);
    assert.equal(t.removed.length, 1, 'ลบเฉพาะไฟล์ที่ไม่มีใครใช้');
  });
});

describe('8.7 สินค้าที่มีประวัติ → เก็บเข้าคลัง (ห้ามลบประวัติคำสั่งซื้อ)', () => {
  test('มีคำสั่งซื้อ: archive · order_items / orders ไม่เปลี่ยน · หน้าร้านไม่แสดง · ตะกร้า = unavailable · นำกลับเป็น draft', async () => {
    const t = setup({ demo: true });
    const pid = Number(t.one('SELECT product_id FROM order_items ORDER BY id LIMIT 1').product_id);
    const slug = t.one('SELECT slug FROM products WHERE id = ?', pid).slug;
    const before = { items: t.n('SELECT COUNT(*) FROM order_items'), orders: t.n('SELECT COUNT(*) FROM orders'), mine: t.n('SELECT COUNT(*) FROM order_items WHERE product_id = ?', pid) };
    const variantId = Number(t.one("SELECT pv.id FROM product_variants pv JOIN products p ON p.id = pv.product_id WHERE p.id = ? AND pv.is_active = 1 ORDER BY pv.id LIMIT 1", pid).id);
    t.run('DELETE FROM cart_items WHERE user_id = 3');
    await t.cart.add(3, { variantId, quantity: 1 });
    assert.ok(await t.catalog.getProduct(slug));

    const info = await t.products.deletionImpact(pid);
    assert.equal(info.action, 'archive');
    assert.ok(info.impact.orders > 0);
    const r = await t.products.remove(pid, {}, ADMIN); // ไม่ต้องพิมพ์ชื่อ (ไม่ได้ลบอะไรจริง)
    assert.equal(r.result, 'archived');
    assert.equal(t.one('SELECT status FROM products WHERE id = ?', pid).status, 'archived');
    assert.deepEqual({ items: t.n('SELECT COUNT(*) FROM order_items'), orders: t.n('SELECT COUNT(*) FROM orders'), mine: t.n('SELECT COUNT(*) FROM order_items WHERE product_id = ?', pid) }, before);
    assert.ok(t.n('SELECT COUNT(*) FROM product_variants WHERE product_id = ?', pid) > 0, 'SKU / สต็อกยังอยู่');

    assert.equal(await t.catalog.getProduct(slug), null, 'ลิงก์ตรง = ไม่พบ');
    const list = await t.catalog.listProducts({ limit: 48 });
    assert.ok(!list.items.some((p) => p.id === pid), '/shop ต้องไม่แสดง');
    const lines = await t.cart.lines(3);
    assert.equal(lines.find((l) => l.variantId === variantId).status, 'unavailable', 'ตะกร้าสั่งซื้อไม่ได้');
    await rejects(t.cart.add(3, { variantId, quantity: 1 }), 409);

    // ลบซ้ำ = คงอยู่ในคลัง ไม่ error · นำกลับ = ฉบับร่าง (ยังไม่แสดงหน้าร้าน)
    assert.equal((await t.products.remove(pid, {}, ADMIN)).result, 'archived');
    const back = await t.products.restore(pid, ADMIN);
    assert.equal(back.product.status, 'draft');
    assert.equal(await t.catalog.getProduct(slug), null);
    await rejects(t.products.restore(pid, ADMIN), 409, 'PRODUCT_NOT_ARCHIVED');
    assert.deepEqual(t.actions().filter((a) => a.startsWith('product.')), ['product.archive', 'product.archive', 'product.restore']);
  });

  test('มีแค่การจอง (ยังไม่มีคำสั่งซื้อ) → archive · การจองที่เปิดอยู่นับใน openBookings', async () => {
    const t = setup();
    const { id, variantId } = await freshProduct(t, 'del-booked');
    t.run("INSERT INTO bookings (booking_number, user_id, variant_id, quantity, unit_price, pickup_date, pickup_time, status) VALUES ('BK2612050001', 2, ?, 1, 3000, '2026-12-10', '13:00:00', 'confirmed')", variantId);
    const info = await t.products.deletionImpact(id);
    assert.deepEqual([info.action, info.impact.bookings, info.impact.openBookings], ['archive', 1, 1]);
    assert.equal((await t.products.remove(id, { confirmName: 'Delete Test Runner' }, ADMIN)).result, 'archived', 'พิมพ์ชื่อมาก็ไม่ลบจริง');
    assert.equal(t.n('SELECT COUNT(*) FROM bookings WHERE variant_id = ?', variantId), 1);
  });

  test('สต็อกเคลื่อนไหวจากการขาย/จอง (ไม่มีแถวคำสั่งซื้อแล้ว) → archive เพื่อเก็บประวัติ', async () => {
    const t = setup();
    const { id, variantId } = await freshProduct(t, 'del-moved');
    t.run("INSERT INTO inventory_movements (variant_id, movement_type, quantity_change, on_hand_after, reserved_after, reference_type, reference_id, created_at) VALUES (?, 'sale', -1, 2, 0, 'system', NULL, '2026-11-16 10:00:00')", variantId);
    assert.equal((await t.products.deletionImpact(id)).action, 'archive');
  });

  test('มีคำสั่งซื้อเข้ามาระหว่างลบ → FK ปฏิเสธ แปลงเป็น 409 PRODUCT_IN_USE (ไม่มีข้อมูลหาย)', async () => {
    const t = setup();
    const { id } = await freshProduct(t, 'del-race');
    // จำลอง: ตรวจผลกระทบตอนยังไม่มีคำสั่งซื้อ แล้วมี order_items เข้ามาก่อนคำสั่ง DELETE
    const realQuery = t.db.withTransaction;
    t.db.withTransaction = (work) => realQuery.call(t.db, async (tx) => work({
      ...tx,
      query: async (sql, p) => {
        if (/^DELETE FROM products/.test(sql)) throw Object.assign(new Error('FOREIGN KEY constraint failed'), { code: 'SQLITE_CONSTRAINT_FOREIGNKEY' });
        return tx.query(sql, p);
      },
    }));
    await rejects(t.products.remove(id, { confirmName: 'Delete Test Runner' }, ADMIN), 409, 'PRODUCT_IN_USE');
    t.db.withTransaction = realQuery;
    assert.equal(t.n('SELECT COUNT(*) FROM products WHERE id = ?', id), 1);
    assert.equal(t.n('SELECT COUNT(*) FROM promotion_targets WHERE product_id = ?', id), 1, 'rollback ทั้ง transaction');
  });
});
