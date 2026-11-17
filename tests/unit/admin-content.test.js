'use strict';

/**
 * tests/unit/admin-content.test.js — ตั้งค่าร้าน + เนื้อหา About (Phase 8.6)
 * ฐานข้อมูลจริงของโปรเจกต์บน node:sqlite · ตรวจว่าค่าที่ตั้ง "มีผลจริง" กับหน้าร้าน/checkout/หน้า About
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createSqliteDb } = require('../helpers-sqlite');
const { createSettings } = require('../../server/services/settings.service');
const { createCartService } = require('../../server/services/cart.service');
const { createCheckoutService } = require('../../server/services/checkout.service');
const { createCatalogService } = require('../../server/services/catalog.service');
const { createPagesService } = require('../../server/services/pages.service');
const { createAudit } = require('../../server/services/admin/audit');
const { createAdminStoreSettingsService } = require('../../server/services/admin/store-settings.service');
const { createAdminAboutService } = require('../../server/services/admin/about-content.service');

const ADMIN = { adminId: 1, ip: '127.0.0.1' };
const now = () => new Date('2026-11-16T03:00:00Z');

function setup() {
  const { engine, db } = createSqliteDb({ demo: false });
  const removed = [];
  const audit = createAudit({ now });
  const settingsFn = createSettings(db);
  const checkout = createCheckoutService({ db, settings: settingsFn, cart: createCartService({ db, settings: settingsFn }), now });
  const catalog = createCatalogService({ query: (sql, p) => db.query(sql, p), now });
  const pages = createPagesService({ db });
  const settings = createAdminStoreSettingsService({ db, audit, now });
  const about = createAdminAboutService({ db, audit, removeFile: async (p) => { removed.push(p); }, now });
  const logs = () => engine.db.prepare('SELECT action, details FROM admin_activity_logs ORDER BY id').all();
  return { engine, db, checkout, catalog, pages, settings, about, removed, logs };
}
const rejects = (p, status, field) => assert.rejects(p, (e) => {
  assert.equal(e.statusCode, status, e.message);
  if (field) assert.ok((e.details || []).some((d) => d.field === field), JSON.stringify(e.details));
  return true;
});
const item = (list, key) => list.items.find((i) => i.key === key);

describe('ตั้งค่าร้าน', () => {
  test('รายการ: บอกว่าค่าไหนยังเป็น placeholder · สถานะการชำระเงิน', async () => {
    const { settings } = setup();
    const l = await settings.list();
    assert.equal(item(l, 'store.address').placeholder, true);
    assert.equal(item(l, 'store.name').placeholder, false);
    assert.deepEqual(l.status, { demoMode: true, realPaymentReady: false, contactPlaceholders: ['store.address', 'store.phone', 'store.email'] });
  });

  test('ตรวจค่าราย key · key ที่ไม่อยู่ใน whitelist ถูกปฏิเสธ · ค่าที่ต้องมีห้ามว่าง', async () => {
    const { settings } = setup();
    await rejects(settings.update({ values: { 'store.phone': '12345' } }, ADMIN), 422, 'store.phone');
    await rejects(settings.update({ values: { 'store.email': 'not-mail' } }, ADMIN), 422, 'store.email');
    await rejects(settings.update({ values: { 'store.map_embed_url': 'https://evil.example/maps' } }, ADMIN), 422, 'store.map_embed_url');
    await rejects(settings.update({ values: { 'social.facebook': 'http://facebook.com/x' } }, ADMIN), 422, 'social.facebook');
    await rejects(settings.update({ values: { 'jwt.secret': 'x' } }, ADMIN), 422, 'jwt.secret');
    await rejects(settings.update({ values: { 'store.name': '' } }, ADMIN), 422, 'store.name');
    await rejects(settings.update({ values: { 'shipping.flat_fee': '' } }, ADMIN), 422, 'shipping.flat_fee');
    await rejects(settings.update({ values: { 'order.max_qty_per_item': 11 } }, ADMIN), 422, 'order.max_qty_per_item');
    await rejects(settings.update({ values: { 'store.business_hours': { mon: ['20:00', '11:00'] } } }, ADMIN), 422, 'store.business_hours');
    await rejects(settings.update({ values: { 'shipping.flat_fee': 500, 'shipping.free_threshold': 100 } }, ADMIN), 422, 'shipping.free_threshold');
    await rejects(settings.update({ values: {} }, ADMIN), 422, 'values');
  });

  test('ข้อมูลติดต่อจริง → หน้าร้าน (settings/public) แสดงค่าใหม่ · เวลาทำการ (วันหยุด) · ค่าที่ไม่เปลี่ยนไม่ถูกบันทึกซ้ำ', async () => {
    const { settings, catalog, logs } = setup();
    const l = await settings.update({
      values: {
        'store.address': '99 ถนนสุขุมวิท กรุงเทพฯ 10110', 'store.phone': '02-123-4567', 'store.email': 'Hello@Dexsin.example',
        'store.line_id': '@dexsin', 'social.instagram': 'https://instagram.com/dexsin',
        'store.map_embed_url': 'https://www.google.com/maps/embed?pb=!1m18',
        'store.business_hours': { mon: ['11:00', '20:00'], tue: ['11:00', '20:00'], wed: null, thu: ['11:00', '20:00'], fri: ['11:00', '21:00'], sat: ['10:00', '21:00'], sun: ['10:00', '20:00'] },
        'shipping.flat_fee': 50,
      },
    }, ADMIN);
    assert.deepEqual(l.status.contactPlaceholders, []);
    assert.equal(item(l, 'store.address').updatedBy, 'Dexsin Admin');
    const pub = await catalog.publicSettings();
    assert.deepEqual([pub['store.phone'], pub['store.email'], pub['shipping.flat_fee'], pub['store.business_hours'].wed], ['021234567', 'hello@dexsin.example', 50, undefined]);
    assert.equal(logs().length, 1);
    await settings.update({ values: { 'store.line_id': '@dexsin' } }, ADMIN); // ไม่เปลี่ยน
    assert.equal(logs().length, 1);
    await settings.update({ values: { 'store.line_id': null } }, ADMIN); // ล้างค่า
    assert.equal((await catalog.publicSettings())['store.line_id'], null);
  });

  test('ปิดโหมดชำระเงินจำลอง: ต้องยืนยัน · ต้องมีบัญชีจริง/PromptPay · ปิดแล้ว checkout ไม่มีบัตรจำลอง', async () => {
    const { settings, checkout } = setup();
    await rejects(settings.update({ values: { 'payment.demo_mode': false } }, ADMIN), 422, 'payment.demo_mode');
    await rejects(settings.update({ values: { 'payment.demo_mode': false }, confirmDisableDemo: true }, ADMIN), 422, 'payment.demo_mode'); // ยังเป็นบัญชีตัวอย่าง
    await rejects(settings.update({ values: { 'payment.bank_accounts': [{ bank: 'กสิกรไทย', account_name: 'ร้าน', account_no: 'abc' }] } }, ADMIN), 422, 'payment.bank_accounts');
    await rejects(settings.update({ values: { 'payment.promptpay_id': '12345' } }, ADMIN), 422, 'payment.promptpay_id');
    const l = await settings.update({
      values: { 'payment.bank_accounts': [{ bank: 'กสิกรไทย', account_name: 'บจก. เด็กซิน สนีกเกอร์', account_no: '123-4-56789-0' }], 'payment.demo_mode': false },
      confirmDisableDemo: true,
    }, ADMIN);
    assert.deepEqual([l.status.demoMode, l.status.realPaymentReady], [false, true]);
    const opts = await checkout.paymentOptions();
    assert.deepEqual(opts.map((o) => o.method), ['bank_transfer']);
    assert.equal(opts[0].accounts[0].bank, 'กสิกรไทย');
    assert.equal(opts[0].demoMode, false);
  });
});

describe('เนื้อหา About', () => {
  test('แก้ข้อความ (ลบป้าย [ร่าง]/[รอข้อมูลจริง]) → หน้า About แสดงเป็นข้อมูลจริง · เพิ่มภาพบรรยากาศ · ลบ (ลบไฟล์)', async () => {
    const { about, pages, removed } = setup();
    let s = await about.sections();
    const history = s.find((x) => x.key === 'history');
    assert.equal(history.state, 'missing');
    s = await about.saveSection(history.id, { sectionKey: 'history', title: 'ประวัติร้าน', body: 'เปิดร้านแรกปี 2024 ที่สยาม', sortOrder: 1, isActive: true }, ADMIN);
    assert.equal(s.find((x) => x.id === history.id).state, 'ready');
    let pub = await pages.about();
    assert.deepEqual(pub.sections.find((x) => x.key === 'history'), { id: history.id, key: 'history', title: 'ประวัติร้าน', state: 'ready', body: 'เปิดร้านแรกปี 2024 ที่สยาม', note: null, image: null });

    s = await about.saveSection(null, { sectionKey: 'gallery', title: 'หน้าร้านสาขาสยาม', body: null, sortOrder: 10 }, ADMIN);
    const g = s.find((x) => x.key === 'gallery');
    s = await about.setSectionImage(g.id, { filePath: 'gallery/2026/11/a.webp', originalName: 'a.webp', mimeType: 'image/webp', sizeBytes: 10 }, ADMIN);
    s = await about.setSectionImage(g.id, { filePath: 'gallery/2026/11/b.webp', originalName: 'b.webp', mimeType: 'image/webp', sizeBytes: 10 }, ADMIN);
    assert.deepEqual(removed, ['gallery/2026/11/a.webp']);
    pub = await pages.about();
    assert.equal(pub.sections.find((x) => x.key === 'gallery').image.url, '/uploads/gallery/2026/11/b.webp');
    await about.removeSection(g.id, ADMIN);
    assert.deepEqual(removed, ['gallery/2026/11/a.webp', 'gallery/2026/11/b.webp']);
    await rejects(about.saveSection(9999, { sectionKey: 'history' }, ADMIN), 404);
  });

  test('ทีมงาน: เพิ่ม · รูป · ซ่อน · ลบ → หน้า About ตามจริง', async () => {
    const { about, pages, removed } = setup();
    let t = await about.saveMember(null, { name: 'คุณเอ', roleTitle: 'ผู้จัดการร้าน', bio: null, sortOrder: 1, isActive: true }, ADMIN);
    const id = t[0].id;
    t = await about.setMemberPhoto(id, { filePath: 'team/2026/11/a.webp', originalName: 'a.webp', mimeType: 'image/webp', sizeBytes: 10 }, ADMIN);
    assert.equal(t[0].photo.url, '/uploads/team/2026/11/a.webp');
    assert.deepEqual((await pages.about()).team.map((m) => [m.name, m.photo.url]), [['คุณเอ', '/uploads/team/2026/11/a.webp']]);
    await about.saveMember(id, { name: 'คุณเอ', roleTitle: 'ผู้จัดการร้าน', isActive: false }, ADMIN);
    assert.deepEqual((await pages.about()).team, []);
    await about.removeMember(id, ADMIN);
    assert.deepEqual(removed, ['team/2026/11/a.webp']);
    assert.deepEqual(await about.team(), []);
  });
});
