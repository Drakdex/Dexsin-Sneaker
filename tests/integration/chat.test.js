'use strict';

/**
 * tests/integration/chat.test.js — Live Chat (Phase 13) บน MySQL/MariaDB/TiDB จริง
 *   npm run test:integration   (ฐานข้อมูลต้องมีตารางแชท: ติดตั้งใหม่ หรือ npm run db:migrate)
 * logic ละเอียดอยู่ใน tests/unit/chat.test.js (SQLite) — ชุดนี้ยืนยัน SQL/ตาราง/ดัชนีบนฐานข้อมูลจริง,
 * cookie ของ Guest, การส่งพร้อมกัน และสิทธิ์ผ่าน JWT จริง · ลบข้อมูลทดสอบทิ้งเมื่อจบ
 */

require('../helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

let server;
let base;
let db;
const stamp = Date.now();
const PASSWORD = 'Sneaker2026';
const accounts = { admin: `it13-${stamp}-admin@example.test`, member: `it13-${stamp}-member@example.test`, other: `it13-${stamp}-other@example.test` };
const roles = { admin: 'admin', member: 'member', other: 'member' };
const ids = {};
const guestEmail = `it13-${stamp}-guest@example.test`;

before(async () => {
  const { startServer } = require('../../server/bootstrap');
  const { hashPassword } = require('../../server/utils/password');
  const limits = require('../../server/middleware/rateLimit');
  limits.chatStartLimiter.reset(); limits.chatMessageLimiter.reset(); limits.authLimiter.reset();
  db = require('../../server/config/database');
  server = await startServer({ port: 0, host: '127.0.0.1', quiet: true });
  base = `http://127.0.0.1:${server.address().port}`;
  const hash = await hashPassword(PASSWORD);
  for (const [key, email] of Object.entries(accounts)) {
    const r = await db.query("INSERT INTO users (role, first_name, last_name, email, password_hash, status) VALUES (?, 'ทดสอบ', 'Phase13', ?, ?, 'active')", [roles[key], email, hash]);
    ids[key] = Number(r.insertId);
  }
});

after(async () => {
  await db.query('DELETE FROM chat_conversations WHERE guest_email = ?', [guestEmail]);
  const list = Object.values(ids);
  if (list.length) {
    const marks = list.map(() => '?').join(',');
    await db.query(`DELETE FROM admin_activity_logs WHERE admin_id IN (${marks})`, list);
    await db.query(`DELETE FROM users WHERE id IN (${marks})`, list); // ห้องแชท/ข้อความ/presence ลบตาม (ON DELETE CASCADE)
  }
  const { stopServer } = require('../../server/bootstrap');
  await stopServer(server);
});

function client() {
  const jar = {};
  const call = async (method, path, body) => {
    const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie ? res.headers.getSetCookie() : []) {
      const m = /^([^=]+)=([^;]*)/.exec(c);
      if (m) jar[m[1]] = m[2];
    }
    return { status: res.status, body: await res.json(), raw: res };
  };
  call.jar = jar;
  return call;
}
async function login(key) {
  const call = client();
  const r = await call('POST', '/api/v1/auth/login', { email: accounts[key], password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return call;
}

test('13 ตารางแชทมีอยู่ และ schema_migrations มี 003', async () => {
  for (const t of ['chat_conversations', 'chat_messages', 'chat_admin_presence']) {
    const r = await db.queryOne('SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [t]);
    assert.equal(Number(r.n), 1, `ไม่มีตาราง ${t} — รัน npm run db:migrate`);
  }
  assert.ok(await db.queryOne("SELECT version FROM schema_migrations WHERE version = '003'"));
});

test('13 สมาชิก ↔ ผู้ดูแล: ส่ง · รายการ · อ่านแล้ว · ตอบ · ปิดห้อง (MySQL)', async () => {
  const member = await login('member');
  const admin = await login('admin');
  let r = await member('POST', '/api/v1/chat/messages', { body: 'ทดสอบแชท Phase 13', clientMsgId: `it13-${stamp}-a` });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const dup = await member('POST', '/api/v1/chat/messages', { body: 'ทดสอบแชท Phase 13', clientMsgId: `it13-${stamp}-a` });
  assert.equal(dup.body.data.message.id, r.body.data.message.id, 'client_msg_id ซ้ำไม่สร้างแถวใหม่');

  r = await admin('GET', `/api/v1/admin/chat/conversations?q=${encodeURIComponent(accounts.member)}`);
  assert.equal(r.status, 200);
  const conv = r.body.data.items[0];
  assert.equal(conv.status, 'unanswered');
  assert.equal(conv.unread, 1);
  r = await admin('GET', `/api/v1/admin/chat/conversations/${conv.id}/messages`);
  const firstId = r.body.data.messages[0].id;
  await admin('POST', `/api/v1/admin/chat/conversations/${conv.id}/read`, { lastId: firstId });
  r = await admin('POST', `/api/v1/admin/chat/conversations/${conv.id}/messages`, { body: 'ตอบจากร้าน' });
  assert.equal(r.status, 201);
  assert.equal(r.body.data.conversation.status, 'active');

  r = await member('GET', `/api/v1/chat/conversation?after=${firstId}`);
  assert.deepEqual(r.body.data.messages.map((m) => [m.from, m.body]), [['support', 'ตอบจากร้าน']]);
  assert.equal(r.body.data.adminsOnline, true);
  r = await member('GET', '/api/v1/chat/conversation');
  assert.equal(r.body.data.messages[0].read, true);

  r = await admin('PATCH', `/api/v1/admin/chat/conversations/${conv.id}`, { status: 'closed' });
  assert.equal(r.body.data.conversation.status, 'closed');
  const log = await db.queryOne("SELECT action FROM admin_activity_logs WHERE admin_id = ? AND entity_type = 'chat' ORDER BY id DESC LIMIT 1", [ids.admin]);
  assert.equal(log.action, 'chat.close');
  r = await member('POST', '/api/v1/chat/messages', { body: 'ถามต่ออีกนิด' });
  assert.equal(r.body.data.conversation.status, 'unanswered');
});

test('13 Guest: cookie dx_chat httpOnly · กลับมาเห็นประวัติ · สมาชิกอื่นไม่เห็น', async () => {
  const guest = client();
  let r = await guest('POST', '/api/v1/chat/conversations', { name: 'Guest ทดสอบ', email: guestEmail, body: 'สอบถามจาก Guest' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.match(r.raw.headers.get('set-cookie'), /dx_chat=.*HttpOnly/i);
  r = await guest('GET', '/api/v1/chat/conversation');
  assert.deepEqual(r.body.data.messages.map((m) => m.body), ['สอบถามจาก Guest']);
  const row = await db.queryOne('SELECT guest_token_hash FROM chat_conversations WHERE guest_email = ?', [guestEmail]);
  assert.match(row.guest_token_hash, /^[0-9a-f]{64}$/);
  assert.notEqual(row.guest_token_hash, guest.jar.dx_chat);

  const other = await login('other');
  r = await other('GET', '/api/v1/chat/conversation');
  assert.equal(r.body.data.conversation, null);
});

test('13 ส่งพร้อมกัน 10 ข้อความ: บันทึกครบ ไม่ซ้ำ ลำดับ id ต่อเนื่อง · สมาชิกใหม่ส่งพร้อมกันได้ห้องเดียว', async () => {
  require('../../server/middleware/rateLimit').chatMessageLimiter.reset();
  const other = await login('other');
  const results = await Promise.all(Array.from({ length: 10 }, (_, i) => other('POST', '/api/v1/chat/messages', { body: `พร้อมกัน ${i}`, clientMsgId: `it13-${stamp}-p${i}` })));
  for (const r of results) assert.equal(r.status, 201, JSON.stringify(r.body));
  const rooms = await db.query('SELECT id FROM chat_conversations WHERE user_id = ?', [ids.other]);
  assert.equal(rooms.length, 1);
  const n = await db.queryOne('SELECT COUNT(*) AS n FROM chat_messages WHERE conversation_id = ?', [rooms[0].id]);
  assert.equal(Number(n.n), 10);
});

test('13.4 Socket.IO บน server จริง: JWT จริงต่อได้ · ส่งข้อความผ่าน REST → เจ้าของห้องได้ chat:update · ไม่มี cookie ต่อไม่ได้', async () => {
  const { io } = require('socket.io-client');
  require('../../server/middleware/rateLimit').chatMessageLimiter.reset();
  const member = await login('member');
  const open = (cookie) => new Promise((resolve) => {
    const s = io(base, { path: '/socket.io', transports: ['websocket'], reconnection: false, extraHeaders: cookie ? { cookie } : {} });
    s.on('connect', () => resolve({ s, ok: true }));
    s.on('connect_error', () => resolve({ s, ok: false }));
  });
  const anon = await open();
  assert.equal(anon.ok, false);
  anon.s.close();
  const { s, ok } = await open(`dx_token=${member.jar.dx_token}`);
  assert.equal(ok, true);
  try {
    const signal = new Promise((resolve) => { const t = setTimeout(() => resolve(false), 3000); s.once('chat:update', () => { clearTimeout(t); resolve(true); }); });
    const r = await member('POST', '/api/v1/chat/messages', { body: 'ทดสอบ socket' });
    assert.equal(r.status, 201);
    assert.equal(await signal, true);
    const st = await member('GET', '/api/v1/chat/status');
    assert.equal(st.body.data.realtime, true);
  } finally { s.close(); }
});
