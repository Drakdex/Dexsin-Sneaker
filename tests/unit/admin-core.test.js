'use strict';

/**
 * tests/unit/admin-core.test.js — โครงแผงผู้ดูแล (Phase 8.1)
 *   inventory.restock / adjust · audit log · overview / activity บนฐานข้อมูลจริงของโปรเจกต์ (node:sqlite)
 *   ทุก route ใน createAdminRouter ต้องผ่าน auth (ไล่จาก router.stack อัตโนมัติ — route ที่เพิ่มภายหลังถูกตรวจด้วย)
 *   app จริง: /api/v1/admin/* ไม่มี token → 401
 */

const { hasModule } = require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createSqliteDb } = require('../helpers-sqlite');
const inventory = require('../../server/services/inventory');
const { createAudit } = require('../../server/services/admin/audit');
const { createOverviewService } = require('../../server/services/admin/overview.service');

const skipExpress = hasModule('express') && hasModule('jsonwebtoken') && hasModule('mysql2') ? false : 'ต้องรัน npm install ก่อน';
const now = () => new Date('2026-11-16T03:00:00Z'); // 10:00 เวลาร้าน

const stockOf = (engine, variantId) => ({ ...engine.one('SELECT quantity_on_hand AS onHand, quantity_reserved AS reserved FROM inventory WHERE variant_id = ?', variantId) });
const lastMove = (engine) => ({ ...engine.one('SELECT variant_id, movement_type, quantity_change, on_hand_after, reserved_after, reference_type, note, created_by FROM inventory_movements ORDER BY id DESC LIMIT 1') });
const rejects = (p, status, code) => assert.rejects(p, (e) => { assert.equal(e.statusCode, status, e.message); if (code) assert.equal(e.code, code); return true; });

describe('inventory.restock / adjust', () => {
  test('เติมสต็อก: on_hand + n · movement restock อ้างอิง admin', async () => {
    const { engine, db } = createSqliteDb({ demo: false });
    const before = stockOf(engine, 1);
    await db.withTransaction((tx) => inventory.restock(tx, 1, 5, { by: 1, note: 'รับของล็อต A' }));
    assert.equal(stockOf(engine, 1).onHand, before.onHand + 5);
    assert.deepEqual(lastMove(engine), {
      variant_id: 1, movement_type: 'restock', quantity_change: 5, on_hand_after: before.onHand + 5,
      reserved_after: before.reserved, reference_type: 'admin', note: 'รับของล็อต A', created_by: 1,
    });
    await rejects(db.withTransaction((tx) => inventory.restock(tx, 1, 0, { by: 1 })), 422);
    await rejects(db.withTransaction((tx) => inventory.restock(tx, 999999, 1, { by: 1 })), 404, 'INVENTORY_NOT_FOUND');
  });

  test('ปรับยอด: ตั้ง on_hand ใหม่ · ห้ามต่ำกว่า reserved · ยอดเท่าเดิม → 422 · บันทึกส่วนต่าง', async () => {
    const { engine, db } = createSqliteDb({ demo: false });
    engine.db.exec('UPDATE inventory SET quantity_on_hand = 6, quantity_reserved = 2 WHERE variant_id = 1');
    await rejects(db.withTransaction((tx) => inventory.adjust(tx, 1, 1, { by: 1, note: 'นับสต็อก' })), 409, 'STOCK_BELOW_RESERVED');
    await rejects(db.withTransaction((tx) => inventory.adjust(tx, 1, 6, { by: 1, note: 'นับสต็อก' })), 422);
    const out = await db.withTransaction((tx) => inventory.adjust(tx, 1, 2, { by: 1, note: 'ของเสีย 4 คู่' }));
    assert.deepEqual(out, { before: 6, after: 2, change: -4 });
    assert.deepEqual(stockOf(engine, 1), { onHand: 2, reserved: 2 });
    const m = lastMove(engine);
    assert.deepEqual([m.movement_type, m.quantity_change, m.on_hand_after, m.note], ['adjustment', -4, 2, 'ของเสีย 4 คู่']);
  });
});

describe('audit log', () => {
  test('บันทึก action/entity/details(JSON)/ip/เวลาร้าน · action ผิดรูปแบบ → throw', async () => {
    const { engine, db } = createSqliteDb({ demo: false });
    const audit = createAudit({ now });
    await db.withTransaction((tx) => audit.log(tx, { adminId: 1, action: 'payment.approve', entityType: 'order', entityId: 7, details: { orderNumber: 'DX261116AAAAA' }, ip: '127.0.0.1' }));
    const row = { ...engine.one('SELECT admin_id, action, entity_type, entity_id, details, ip_address, created_at FROM admin_activity_logs') };
    assert.deepEqual(row, { admin_id: 1, action: 'payment.approve', entity_type: 'order', entity_id: 7, details: '{"orderNumber":"DX261116AAAAA"}', ip_address: '127.0.0.1', created_at: '2026-11-16 10:00:00' });
    await assert.rejects(db.withTransaction((tx) => audit.log(tx, { adminId: 1, action: 'DROP TABLE', entityType: 'x' })));
  });
});

describe('overview / activity', () => {
  test('ตัวเลขตรงกับข้อมูลจริง (seed + demo) และนับสต็อกเฉพาะสินค้าที่เปิดขาย', async () => {
    const { engine, db } = createSqliteDb({ demo: true });
    const svc = createOverviewService({ db, now });
    const n = (sql, ...p) => Number(engine.one(sql, ...p).n);
    const o = await svc.overview();
    assert.equal(o.date, '2026-11-16');
    assert.equal(o.orders.slipsPending, n("SELECT COUNT(*) AS n FROM orders WHERE status = 'pending_payment' AND payment_status = 'pending_review'"));
    assert.equal(o.orders.toProcess, n("SELECT COUNT(*) AS n FROM orders WHERE status = 'paid'"));
    assert.equal(o.bookings.pending, n("SELECT COUNT(*) AS n FROM bookings WHERE status = 'pending'"));
    assert.equal(o.contacts.new, n("SELECT COUNT(*) AS n FROM contacts WHERE status = 'new'"));

    // ทำให้ SKU หนึ่งหมด → นับเพิ่ม · ปิดขายสินค้านั้น → ไม่นับ
    const before = o.stock.outOfStock;
    engine.db.exec('UPDATE inventory SET quantity_on_hand = 0, quantity_reserved = 0 WHERE variant_id = 1');
    const o2 = await svc.overview();
    assert.equal(o2.stock.outOfStock, before + 1);
    assert.ok(o2.lowStockItems.length <= 8 && o2.lowStockItems.every((s) => s.available <= s.threshold));
    assert.deepEqual(o2.lowStockItems.map((s) => s.available), [...o2.lowStockItems.map((s) => s.available)].sort((a, b) => a - b));
    const productId = Number(engine.one('SELECT product_id AS n FROM product_variants WHERE id = 1').n);
    engine.db.exec(`UPDATE products SET status = 'archived' WHERE id = ${productId}`);
    const o3 = await svc.overview();
    assert.ok(o3.stock.outOfStock < o2.stock.outOfStock);
    assert.ok(!o3.lowStockItems.some((s) => s.productId === productId));
  });

  test('activity: ใหม่สุดก่อน · แบ่งหน้า · ชื่อผู้ดูแล · details เป็น object', async () => {
    const { db } = createSqliteDb({ demo: false });
    const audit = createAudit({ now });
    for (let i = 1; i <= 3; i += 1) {
      await db.withTransaction((tx) => audit.log(tx, { adminId: 1, action: 'order.status', entityType: 'order', entityId: i, details: { from: 'paid', to: 'processing' } }));
    }
    const svc = createOverviewService({ db, now });
    const p1 = await svc.activity({ page: 1, limit: 2 });
    assert.deepEqual(p1.items.map((x) => x.entityId), [3, 2]);
    assert.deepEqual(p1.meta, { page: 1, limit: 2, total: 3 });
    assert.equal(p1.items[0].admin.email, 'admin@dexsin.local');
    assert.deepEqual(p1.items[0].details, { from: 'paid', to: 'processing' });
    assert.equal(p1.items[0].at, '2026-11-16T10:00:00+07:00');
    assert.deepEqual((await svc.activity({ page: 2, limit: 2 })).items.map((x) => x.entityId), [1]);
  });
});

describe('การป้องกันสิทธิ์', () => {
  test('ทุก route ใน createAdminRouter: ไม่ได้เข้าสู่ระบบ → 401 · สมาชิก → 403 · admin → ผ่าน', { skip: skipExpress }, async () => {
    const express = require('express');
    const { requireRole } = require('../../server/middleware/auth');
    const { errorHandler } = require('../../server/middleware/errorHandler');
    const { createAdminRouter } = require('../../server/routes/admin');
    const { db } = createSqliteDb({ demo: false });
    const identify = (req, res, next) => {
      const role = req.get('x-test-role');
      req.user = role ? { id: role === 'admin' ? 1 : 2, role } : null;
      next();
    };
    const router = createAdminRouter({ db, auth: [identify, requireRole('admin')] });
    const app = express();
    app.use(express.json());
    app.use('/api/v1/admin', router);
    app.use(errorHandler);
    const routes = router.stack.filter((l) => l.route).flatMap((l) => Object.keys(l.route.methods)
      .map((m) => [m.toUpperCase(), l.route.path.replace(/:[^/]+/g, '1')]));
    assert.ok(routes.length >= 2, 'ต้องพบ route');
    const server = app.listen(0);
    try {
      const base = `http://127.0.0.1:${server.address().port}/api/v1/admin`;
      for (const [method, path] of routes) {
        const call = (role) => fetch(`${base}${path}`, { method, headers: role ? { 'x-test-role': role, 'content-type': 'application/json' } : {}, body: method === 'GET' ? undefined : '{}' });
        assert.equal((await call()).status, 401, `${method} ${path} (guest)`);
        assert.equal((await call('member')).status, 403, `${method} ${path} (member)`);
        assert.ok(![401, 403].includes((await call('admin')).status), `${method} ${path} (admin)`);
      }
    } finally { server.close(); }
  });

  test('app จริง: /api/v1/admin/* ใช้ requireAdmin (ไม่มี token → 401 ไม่ต้องต่อฐานข้อมูล)', { skip: skipExpress }, async () => {
    const app = require('../../server/app');
    const server = app.listen(0);
    try {
      const base = `http://127.0.0.1:${server.address().port}`;
      for (const path of ['/api/v1/admin/overview', '/api/v1/admin/activity', '/api/v1/admin/does-not-exist']) {
        const res = await fetch(`${base}${path}`);
        assert.equal(res.status, 401, path);
        assert.equal(res.headers.get('cache-control'), 'no-store');
      }
    } finally { server.close(); }
  });

  test('createAdminRouter ไม่มี auth → throw (กันลืมใส่ requireAdmin)', { skip: skipExpress }, () => {
    const { createAdminRouter } = require('../../server/routes/admin');
    assert.throws(() => createAdminRouter({ db: {} }), /auth/);
  });
});
