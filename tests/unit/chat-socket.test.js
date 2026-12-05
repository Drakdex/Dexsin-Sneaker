'use strict';

/**
 * tests/unit/chat-socket.test.js — Socket.IO ของ Live Chat (Phase 13.4) บน SQLite + socket.io-client จริง
 * ไม่มี session = ถูกตัด · Origin เว็บอื่น = ถูกตัด · สัญญาณถึงเฉพาะเจ้าของห้อง + ผู้ดูแล · ไม่ส่งเนื้อหาข้อความ · ตรวจ session ซ้ำ
 */

const { hasModule } = require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { EventEmitter } = require('node:events');
const { createSqliteDb } = require('../helpers-sqlite');
const { createChatService } = require('../../server/services/chat.service');

const skip = hasModule('socket.io') && hasModule('socket.io-client') ? false : 'ต้องรัน npm install ก่อน';

async function setup() {
  const { attachChatSocket } = require('../../server/realtime/chat-socket');
  const { engine, db } = createSqliteDb({ demo: false });
  const chat = createChatService({ db });
  const id = (email) => engine.one('SELECT id FROM users WHERE email = ?', email).id;
  const users = { admin: id('admin@dexsin.local'), member: id('member@dexsin.local'), other: id('birthday@dexsin.local') };
  // session จำลอง: cookie dx_token=<user id> (resolveUser จริงทดสอบใน auth tests)
  const resolveUser = async (req) => {
    const u = engine.one("SELECT id, role FROM users WHERE id = ? AND status = 'active'", Number(req.cookies.dx_token) || 0);
    return { user: u ? { id: u.id, role: u.role } : null };
  };
  const events = new EventEmitter();
  const server = http.createServer();
  const rt = attachChatSocket(server, { chat, resolveUser, events });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const { io } = require('socket.io-client');
  const clients = [];
  const connect = (cookie, extra = {}) => new Promise((resolve) => {
    const s = io(url, { path: '/socket.io', transports: ['websocket'], reconnection: false, extraHeaders: { ...(cookie ? { cookie } : {}), ...extra } });
    clients.push(s);
    s.on('connect', () => resolve({ s, ok: true }));
    s.on('connect_error', (e) => resolve({ s, ok: false, error: e.message }));
  });
  const close = async () => { clients.forEach((c) => c.close()); await rt.close(); await new Promise((r) => server.close(r)); };
  return { engine, chat, users, events, connect, close, rt };
}
const got = (s, name, ms = 600) => new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), ms);
  s.once(name, (p) => { clearTimeout(t); resolve(p === undefined ? true : p); });
});

describe('Live Chat Socket.IO', { skip }, () => {
  test('ไม่มี session / cookie Guest ปลอม / Origin เว็บอื่น → เชื่อมต่อไม่ได้', async () => {
    const t = await setup();
    try {
      assert.equal((await t.connect()).ok, false);
      assert.equal((await t.connect('dx_chat=forged-token-forged-token-forged')).ok, false);
      const evil = await t.connect(`dx_token=${t.users.member}`, { origin: 'https://evil.example' });
      assert.equal(evil.ok, false);
      assert.equal((await t.connect(`dx_token=${t.users.member}`)).ok, true);
    } finally { await t.close(); }
  });

  test('ข้อความใหม่: เจ้าของห้อง + ผู้ดูแลได้สัญญาณ · สมาชิกอื่นไม่ได้ · สัญญาณไม่มีเนื้อหาข้อความ', async () => {
    const t = await setup();
    try {
      const conv = await t.chat.ensureForMember(t.users.member);
      const { s: owner } = await t.connect(`dx_token=${t.users.member}`);
      const { s: other } = await t.connect(`dx_token=${t.users.other}`);
      const { s: admin } = await t.connect(`dx_token=${t.users.admin}`);
      const waits = [got(owner, 'chat:update'), got(other, 'chat:update'), got(admin, 'inbox:update'), got(owner, 'inbox:update')];
      t.events.emit('message', { conversationId: conv.id, message: { body: 'ความลับ' } });
      const [o, x, a, leak] = await Promise.all(waits);
      assert.equal(o, true);
      assert.equal(x, null, 'สมาชิกอื่นต้องไม่ได้สัญญาณ');
      assert.deepEqual(a, { conversationId: conv.id });
      assert.equal(leak, null, 'ลูกค้าต้องไม่ได้ event ของผู้ดูแล');
    } finally { await t.close(); }
  });

  test('Guest ต่อด้วย cookie dx_chat ได้สัญญาณของห้องตัวเอง · อ่านแล้ว/ปิดห้องก็ส่งสัญญาณ', async () => {
    const t = await setup();
    try {
      const { conversation, token } = await t.chat.startGuest({ name: 'G', email: 'g@example.com', body: 'hi' });
      const { s: guest, ok } = await t.connect(`dx_chat=${token}`);
      assert.equal(ok, true);
      for (const name of ['read', 'status']) {
        const w = got(guest, 'chat:update');
        t.events.emit(name, { conversationId: conversation.id });
        assert.equal(await w, true, name);
      }
    } finally { await t.close(); }
  });

  test('client ส่ง event ใด ๆ มาไม่มีผล (ไม่มี handler) · realtime flag เปิด/ปิดตาม socket', async () => {
    const t = await setup();
    assert.equal(t.events.realtime, true);
    try {
      const { s } = await t.connect(`dx_token=${t.users.member}`);
      s.emit('admin:watch', { conversationId: 1 });
      s.emit('chat:send', { body: 'spam' });
      await new Promise((r) => setTimeout(r, 200));
      assert.equal(t.engine.one('SELECT COUNT(*) n FROM chat_messages').n, 0);
      assert.ok(s.connected);
    } finally { await t.close(); }
    assert.equal(t.events.realtime, false);
  });
});

test('parseCookies / sameOrigin', () => {
  const { parseCookies, sameOrigin } = require('../../server/realtime/chat-socket');
  assert.deepEqual(parseCookies('a=1; dx_chat=x%2By; bad=%E0'), { a: '1', dx_chat: 'x+y' });
  assert.equal(sameOrigin({ origin: 'http://localhost:3000', host: 'localhost:3000' }), true);
  assert.equal(sameOrigin({ origin: 'https://evil.example', host: 'localhost:3000' }), false);
  assert.equal(sameOrigin({ origin: 'null', host: 'localhost:3000' }), false);
  assert.equal(sameOrigin({ host: 'localhost:3000' }), true);
});
