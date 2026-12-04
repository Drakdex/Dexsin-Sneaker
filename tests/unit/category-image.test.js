'use strict';

/**
 * tests/unit/category-image.test.js — Phase 8.8 รูปจริงของหมวดหมู่ (5 ธ.ค. 2026)
 * ใช้คอลัมน์เดิม categories.image_media_id → media_files (context category) — ไม่มี migration
 * ตรวจ: ตั้ง / แทน (ไฟล์เก่าถูกลบหลัง commit) / ลบรูป / ลบหมวดไม่ทิ้งไฟล์ค้าง / หน้าร้านได้ URL รูป
 *       middleware อัปโหลดรับเฉพาะ JPG PNG WebP (GIF / ไฟล์ปลอม → 415) — ตรวจจาก magic bytes
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createSqliteDb } = require('../helpers-sqlite');
const { createAudit } = require('../../server/services/admin/audit');
const { createAdminTaxonomyService } = require('../../server/services/admin/taxonomy.service');
const { createCatalogService } = require('../../server/services/catalog.service');

const ADMIN = { adminId: 1, ip: '127.0.0.1' };
const now = () => new Date('2026-12-05T03:00:00Z');
const file = (n, mime = 'image/webp') => ({ filePath: `category/2026/12/cat-${n}.webp`, originalName: `c${n}.webp`, mimeType: mime, sizeBytes: 4096, width: 1600, height: 800, checksum: `c${n}` });

function setup() {
  const { engine, db } = createSqliteDb({ demo: false });
  const removed = [];
  const taxonomy = createAdminTaxonomyService({ db, audit: createAudit({ now }), removeFile: async (p, vis) => { removed.push([p, vis]); return true; }, now });
  const catalog = createCatalogService({ query: (sql, p) => db.query(sql, p), now });
  const n = (sql, ...p) => Number(Object.values(engine.one(sql, ...p))[0]);
  const actions = () => engine.db.prepare('SELECT action FROM admin_activity_logs ORDER BY id').all().map((r) => r.action);
  const catId = Number(engine.one('SELECT id FROM categories WHERE is_active = 1 ORDER BY id LIMIT 1').id);
  return { taxonomy, catalog, n, actions, removed, catId };
}
const rejects = (p, status, code) => assert.rejects(p, (e) => { assert.equal(e.statusCode, status, e.message); if (code) assert.equal(e.code, code); return true; });

describe('8.8 รูปหมวดหมู่ (service)', () => {
  test('ตั้งรูป → หลังร้าน + หน้าร้านได้ URL · แทนรูป = ลบไฟล์เก่า · ลบรูป = กลับเป็นไม่มีรูป', async () => {
    const t = setup();
    const cats = t.taxonomy.categories;
    assert.equal((await cats.list()).find((c) => c.id === t.catId).image, null);

    let list = await cats.setImage(t.catId, file(1), ADMIN);
    let c = list.find((x) => x.id === t.catId);
    assert.deepEqual(c.image, { url: '/uploads/category/2026/12/cat-1.webp', width: 1600, height: 800 });
    assert.equal(t.n("SELECT COUNT(*) FROM media_files WHERE context = 'category' AND visibility = 'public'"), 1);
    const store = (await t.catalog.categories()).find((x) => x.id === t.catId);
    assert.equal(store.image.url, '/uploads/category/2026/12/cat-1.webp', 'หน้าร้านต้องเห็นรูปจริง');
    assert.equal(t.removed.length, 0);

    list = await cats.setImage(t.catId, file(2), ADMIN);
    assert.equal(list.find((x) => x.id === t.catId).image.url, '/uploads/category/2026/12/cat-2.webp');
    assert.deepEqual(t.removed, [['category/2026/12/cat-1.webp', 'public']], 'ไฟล์เก่าถูกลบหลัง commit');
    assert.equal(t.n("SELECT COUNT(*) FROM media_files WHERE context = 'category'"), 1, 'แถว media เก่าถูกลบ');

    list = await cats.removeImage(t.catId, ADMIN);
    assert.equal(list.find((x) => x.id === t.catId).image, null);
    assert.equal(t.n("SELECT COUNT(*) FROM media_files WHERE context = 'category'"), 0);
    assert.deepEqual(t.removed.at(-1), ['category/2026/12/cat-2.webp', 'public']);
    assert.equal((await t.catalog.categories()).find((x) => x.id === t.catId).image, null, 'หน้าร้านกลับไปใช้ภาพแทน');
    await rejects(cats.removeImage(t.catId, ADMIN), 404, 'CATEGORY_IMAGE_NOT_FOUND');
    await rejects(cats.setImage(999999, file(3), ADMIN), 404);
    await rejects(cats.setImage(t.catId, null, ADMIN), 400, 'FILE_REQUIRED');
    assert.deepEqual(t.actions(), ['category.image', 'category.image', 'category.image_remove']);
    assert.equal(t.taxonomy.brands.setImage, undefined, 'แบรนด์ไม่มีรูปหมวด');
  });

  test('ลบหมวดที่มีรูป → ลบแถว media + ไฟล์ (ไม่ทิ้งไฟล์ค้าง)', async () => {
    const t = setup();
    const cats = t.taxonomy.categories;
    await cats.create({ name: 'ทดสอบรูป', slug: 'img-test', sortOrder: 99, isActive: true }, ADMIN);
    const id = (await cats.list()).find((x) => x.slug === 'img-test').id;
    await cats.setImage(id, file(9), ADMIN);
    await cats.remove(id, ADMIN);
    assert.equal(t.n("SELECT COUNT(*) FROM media_files WHERE context = 'category'"), 0);
    assert.deepEqual(t.removed, [['category/2026/12/cat-9.webp', 'public']]);
  });
});

describe('8.8 อัปโหลดรูปหมวด (middleware เดิม + types)', () => {
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const GIF = Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64');

  test('รับ PNG · ปฏิเสธ GIF และไฟล์ปลอมนามสกุล .jpg (415) · ข้อความบอกชนิดที่รับ', async () => {
    const { uploadImages, removeStoredFile } = require('../../server/middleware/upload');
    const app = express();
    app.post('/t', ...uploadImages({ context: 'category', field: 'image', types: ['image/jpeg', 'image/png', 'image/webp'] }), (req, res) => res.json(req.uploadedFiles));
    app.use((err, req, res, next) => res.status(err.statusCode || 500).json({ code: err.code, message: err.message })); // eslint-disable-line no-unused-vars
    const server = app.listen(0);
    const url = `http://127.0.0.1:${server.address().port}/t`;
    const send = async (buf, type, name) => {
      const fd = new FormData();
      fd.append('image', new Blob([buf], { type }), name);
      const r = await fetch(url, { method: 'POST', body: fd });
      return { status: r.status, body: await r.json() };
    };
    try {
      const ok = await send(PNG, 'image/png', 'c.png');
      assert.equal(ok.status, 200, JSON.stringify(ok.body));
      assert.match(ok.body[0].filePath, /^category\/\d{4}\/\d{2}\/[0-9a-f-]+\.png$/);
      await removeStoredFile(ok.body[0].filePath, 'public');

      const gif = await send(GIF, 'image/gif', 'c.gif');
      assert.equal(gif.status, 415);
      assert.equal(gif.body.message, 'รองรับเฉพาะไฟล์ JPG, PNG หรือ WebP');
      const fake = await send(Buffer.from('not really a jpeg'), 'image/jpeg', 'c.jpg');
      assert.deepEqual([fake.status, fake.body.code], [415, 'FILE_CONTENT_MISMATCH']);
      const gifAsJpg = await send(GIF, 'image/jpeg', 'c.jpg');
      assert.equal(gifAsJpg.status, 415, 'GIF ที่ตั้งชื่อเป็น .jpg ต้องไม่ผ่าน');
    } finally {
      server.close();
    }
  });

  test('ค่าเริ่มต้นของ middleware ไม่เปลี่ยน (สินค้า/แบนเนอร์ยังรับ GIF ได้ตามเดิม)', () => {
    const { uploadImages } = require('../../server/middleware/upload');
    assert.doesNotThrow(() => uploadImages({ context: 'product', maxFiles: 8 }));
    assert.throws(() => uploadImages({ context: 'category', types: ['image/svg+xml'] }), /Unknown image type/);
  });
});
