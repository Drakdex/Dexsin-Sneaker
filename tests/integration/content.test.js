'use strict';

/**
 * tests/integration/content.test.js — POST /api/v1/contacts + GET /api/v1/pages/about บน MySQL จริง
 *   npm run test:integration   (ต้อง npm run db:init ก่อน)
 * logic ละเอียดทดสอบใน tests/unit/content.test.js (SQLite) — ชุดนี้ยืนยัน SQL บน MySQL/MariaDB,
 * ลำดับ middleware (validate → rate limit) และ CSRF origin guard · ลบข้อความทดสอบทิ้งเมื่อจบ
 */

require('../helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

let server;
let base;
const tickets = [];

before(async () => {
  const { startServer } = require('../../server/bootstrap');
  require('../../server/middleware/rateLimit').contactLimiter.reset();
  server = await startServer({ port: 0, host: '127.0.0.1', quiet: true });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  const db = require('../../server/config/database');
  if (tickets.length) await db.query(`DELETE FROM contacts WHERE ticket_number IN (${tickets.map(() => '?').join(',')})`, tickets);
  const { stopServer } = require('../../server/bootstrap');
  await stopServer(server);
});

const post = async (body, headers = {}) => {
  const res = await fetch(`${base}/api/v1/contacts`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
const valid = { name: 'ทดสอบ อินทิเกรชัน', email: 'integration@example.com', topic: 'product', subject: 'ทดสอบระบบติดต่อ', message: 'ข้อความทดสอบจาก integration test' };

test('POST /contacts: บันทึกลง MySQL สถานะ new (Guest = user_id NULL) · 422 ไม่นับโควตา · ครบ 5 ครั้ง → 429', async () => {
  const db = require('../../server/config/database');
  const bad = await post({ email: 'x' });
  assert.equal(bad.status, 422);
  for (let i = 0; i < 5; i += 1) {
    const r = await post({ ...valid, subject: `${valid.subject} ${i}` });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.match(r.body.data.contact.ticketNumber, /^CT\d{6}[A-Z2-9]{5}$/);
    tickets.push(r.body.data.contact.ticketNumber);
  }
  const row = await db.queryOne('SELECT user_id, topic, status, email FROM contacts WHERE ticket_number = ?', [tickets[0]]);
  assert.deepEqual({ ...row }, { user_id: null, topic: 'product', status: 'new', email: 'integration@example.com' });
  assert.equal((await post(valid)).status, 429);
});

test('POST /contacts จากเว็บอื่น → 403 ORIGIN_REJECTED', async () => {
  const r = await post(valid, { origin: 'https://evil.example' });
  assert.equal(r.status, 403);
  assert.equal(r.body.error.code, 'ORIGIN_REJECTED');
});

test('GET /pages/about: เนื้อหาจาก seed พร้อมสถานะ (ไม่แสดง placeholder เหมือนข้อมูลจริง)', async () => {
  const res = await fetch(`${base}/api/v1/pages/about`);
  const { data } = await res.json();
  assert.equal(res.status, 200);
  const history = data.sections.find((s) => s.key === 'history');
  assert.equal(history.state, 'missing');
  assert.equal(history.body, null);
  assert.ok(data.sections.some((s) => s.state === 'draft'));
  assert.ok(Array.isArray(data.team));
});
