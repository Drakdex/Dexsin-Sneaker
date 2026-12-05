'use strict';

/**
 * tests/integration/server.test.js — เปิด server จริง + MySQL จริง
 *
 *   npm run test:integration
 *
 * ต้องมี: npm install, ไฟล์ .env, MySQL/MariaDB เปิดอยู่, รัน npm run db:init (หรือ db:init:demo) แล้ว
 * server เปิดบนพอร์ตสุ่ม (ไม่ชนกับ npm start) และข้อมูลที่ test สร้างจะถูกลบ/rollback ทั้งหมด
 */

require('../helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

let server;
let base;
let db;
let config;

before(async () => {
  config = require('../../server/config/env');
  db = require('../../server/config/database');
  try {
    await db.ping();
  } catch (error) {
    throw new Error(`ต่อฐานข้อมูลไม่ได้ (${error.code || error.message}) — เปิด MySQL และรัน npm run db:init ก่อน`);
  }
  const { startServer } = require('../../server/bootstrap');
  server = await startServer({ port: 0, host: '127.0.0.1', quiet: true });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  const { stopServer } = require('../../server/bootstrap');
  await stopServer(server);
});

/** HTTP แบบดิบ (ไม่ normalize path) ใช้ทดสอบ path traversal */
function rawGet(path) {
  return new Promise((resolve, reject) => {
    const { port } = server.address();
    http.get({ host: '127.0.0.1', port, path }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    }).on('error', reject);
  });
}

// ---------------------------------------------------------------- health
test('GET /api/v1/health → 200, database connected, schema v002, Bangkok time zone', async () => {
  const res = await fetch(`${base}/api/v1/health`);
  const body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.equal(body.success, true);
  assert.equal(body.data.status, 'ok');
  assert.equal(body.data.database.connected, true);
  assert.equal(body.data.database.name, config.db.database);
  assert.equal(body.data.database.timeZone, config.db.timezone);
  assert.deepEqual([body.data.database.schema.ok, body.data.database.schema.current], [true, require('../../server/config/constants').REQUIRED_SCHEMA_VERSION]);
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

// ---------------------------------------------------------------- security headers / pipeline
test('security headers: CSP, nosniff, referrer policy, no X-Powered-By, request id, rate-limit headers', async () => {
  const res = await fetch(`${base}/api/v1/health`, { headers: { 'X-Request-Id': 'trace-integration-01' } });
  const csp = res.headers.get('content-security-policy');
  for (const directive of ["default-src 'self'", "script-src 'self'", "object-src 'none'", "frame-ancestors 'none'"]) {
    assert.ok(csp.includes(directive), directive);
  }
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('x-request-id'), 'trace-integration-01');
  assert.equal(res.headers.get('ratelimit-limit'), '300');
});

test('unknown API → 404 JSON ROUTE_NOT_FOUND', async () => {
  const res = await fetch(`${base}/api/v1/does-not-exist`);
  const body = await res.json();
  assert.equal(res.status, 404);
  assert.deepEqual([body.success, body.error.code], [false, 'ROUTE_NOT_FOUND']);
  assert.ok(body.error.requestId);
});

test('CSRF: write request from a foreign Origin → 403, from our own origin passes the guard', async () => {
  let res = await fetch(`${base}/api/v1/health`, { method: 'POST', headers: { Origin: 'https://evil.example' } });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error.code, 'ORIGIN_REJECTED');
  res = await fetch(`${base}/api/v1/health`, { method: 'POST', headers: { Origin: config.app.allowedOrigins[0] } });
  assert.equal(res.status, 404, 'passes origin guard, then no POST route');
});

test('malformed JSON → 400 INVALID_JSON, oversized body → 413', async () => {
  let res = await fetch(`${base}/api/v1/health`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad json' });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error.code, 'INVALID_JSON');
  res = await fetch(`${base}/api/v1/health`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ x: 'a'.repeat(150 * 1024) }),
  });
  assert.equal(res.status, 413);
  assert.equal((await res.json()).error.code, 'PAYLOAD_TOO_LARGE');
});

test('static: no path traversal, dotfiles and private storage are not served, 404 page for unknown pages', async () => {
  for (const p of ['/uploads/..%2f..%2fpackage.json', '/..%2fpackage.json', '/uploads/../package.json', '/.env', '/storage/private/.gitkeep', '/server/config/env.js']) {
    const r = await rawGet(p);
    assert.notEqual(r.status, 200, p);
    assert.equal(/"name": "dexsin-sneaker"|JWT_SECRET|DB_PASSWORD/.test(r.body), false, `leak via ${p}`);
  }
  const res = await fetch(`${base}/this-page-does-not-exist`);
  assert.equal(res.status, 404);
});

// ---------------------------------------------------------------- database layer
test('db session: strict sql_mode, ONLY_FULL_GROUP_BY, shop time zone, utf8mb4 Thai + emoji', async () => {
  const row = await db.queryOne('SELECT @@SESSION.sql_mode AS m, @@SESSION.time_zone AS tz, ? AS t', ['รองเท้าผ้าใบ 👟']);
  assert.match(row.m, /STRICT_TRANS_TABLES/);
  assert.match(row.m, /ONLY_FULL_GROUP_BY/);
  assert.equal(row.tz, config.db.timezone);
  assert.equal(row.t, 'รองเท้าผ้าใบ 👟');
});

test('SQL injection: placeholders treat input as data; stacked queries are impossible', async () => {
  const evil = "x' OR '1'='1'; DROP TABLE users; --";
  const row = await db.queryOne('SELECT ? AS v', [evil]);
  assert.equal(row.v, evil);
  const users = await db.query('SELECT id FROM users WHERE email = ?', [evil]);
  assert.equal(users.length, 0);
  // MySQL/MariaDB: ER_PARSE_ERROR · TiDB: "client has multi-statement capability disabled" — ปฏิเสธทั้งคู่
  await assert.rejects(db.query('SELECT 1; SELECT 2'), (e) => e.code === 'ER_PARSE_ERROR' || /multi-statement/i.test(e.message));
  // คำสั่งซ้อนที่เป็นอันตรายต้องไม่ถูกรันเลย (ไม่ใช่แค่ error หลังรันคำสั่งแรกไปแล้ว)
  const marker = `itest-stack-${Date.now()}`;
  await assert.rejects(db.query(`SELECT 1; UPDATE store_settings SET description = '${marker}' WHERE setting_key = 'store.name'`));
  assert.equal((await db.queryOne('SELECT COUNT(*) AS n FROM store_settings WHERE description = ?', [marker])).n, 0, 'คำสั่งที่สองไม่ถูกรัน');
  assert.ok((await db.queryOne('SELECT COUNT(*) AS n FROM users')).n > 0, 'users table intact');
});

test('DECIMAL columns come back as numbers', async () => {
  const row = await db.queryOne('SELECT base_price FROM products ORDER BY id LIMIT 1');
  assert.equal(typeof row.base_price, 'number');
});

test('withTransaction commits on success and rolls back on error', async () => {
  const marker = `itest.${Date.now()}`;
  await db.withTransaction(async (tx) => {
    await tx.query("INSERT INTO admin_activity_logs (action, entity_type) VALUES (?, 'test')", [`${marker}.commit`]);
  });
  await assert.rejects(db.withTransaction(async (tx) => {
    await tx.query("INSERT INTO admin_activity_logs (action, entity_type) VALUES (?, 'test')", [`${marker}.rollback`]);
    throw new Error('force rollback');
  }), /force rollback/);
  const rows = await db.query('SELECT action FROM admin_activity_logs WHERE action LIKE ?', [`${marker}%`]);
  assert.deepEqual(rows.map((r) => r.action), [`${marker}.commit`]);
  await db.query('DELETE FROM admin_activity_logs WHERE action LIKE ?', [`${marker}%`]);
});

test('strict mode rejects invalid data inside a transaction (nothing persisted)', async () => {
  await assert.rejects(db.withTransaction(async (tx) => {
    await tx.query("INSERT INTO users (role, first_name, last_name, email, password_hash) VALUES ('root', 'a', 'b', 'strict@test.local', 'x')");
  }));
  assert.equal((await db.queryOne("SELECT COUNT(*) AS n FROM users WHERE email = 'strict@test.local'")).n, 0);
});

test('failed transactions release their connections (no pool leak)', async () => {
  const attempts = config.db.connectionLimit * 3;
  for (let i = 0; i < attempts; i += 1) {
    await assert.rejects(db.withTransaction(async () => { throw new Error('fail'); }));
  }
  assert.equal((await db.queryOne('SELECT 1 AS ok')).ok, 1);
});

// ---------------------------------------------------------------- auth against real users
test('auth: valid token for seed admin resolves; revoked token_version and member-on-admin are rejected', async () => {
  const { signAccessToken } = require('../../server/utils/token');
  const auth = require('../../server/middleware/auth');
  const admin = await db.queryOne("SELECT id, role, token_version FROM users WHERE role = 'admin' AND status = 'active' ORDER BY id LIMIT 1");
  const member = await db.queryOne("SELECT id, role, token_version FROM users WHERE role = 'member' AND status = 'active' ORDER BY id LIMIT 1");
  assert.ok(admin && member, 'ต้องมีบัญชี admin และ member จาก seed');
  const cookie = (t) => ({ cookies: { [config.auth.cookieName]: t }, get: () => undefined });

  const ok = await auth.resolveUser(cookie(signAccessToken(admin)));
  assert.deepEqual([ok.user.id, ok.user.role], [admin.id, 'admin']);
  assert.equal(ok.user.passwordHash, undefined, 'password hash never loaded into req.user');

  const revoked = await auth.resolveUser(cookie(signAccessToken({ ...admin, token_version: admin.token_version + 1 })));
  assert.deepEqual([revoked.user, revoked.reason], [null, 'TOKEN_REVOKED']);

  const req = { ...cookie(signAccessToken(member)), method: 'GET', originalUrl: '/api/v1/admin' };
  const errs = [];
  await new Promise((resolve) => auth.requireAdmin[0](req, {}, (e) => { errs.push(e); resolve(); }));
  assert.equal(errs[0], undefined, 'member is authenticated');
  await new Promise((resolve) => auth.requireAdmin[1](req, {}, (e) => { errs.push(e); resolve(); }));
  assert.equal(errs[1].statusCode, 403);
});
