'use strict';

/**
 * tests/unit/chat.test.js — Live Chat (Phase 13.1): service บน SQLite + REST จริงผ่าน Express (ฝั่งลูกค้า + ผู้ดูแล)
 * ครอบคลุม: ห้องต่อคน · Guest token · ห้ามเห็นห้องคนอื่น · สถานะ unanswered/active/closed · อ่านแล้ว/ยังไม่อ่าน
 *          client_msg_id กันซ้ำ · validate · ค้นหา · ไม่เปิดเผยผู้ดูแล · ผู้ดูแลออนไลน์ · rate limit · event หลังบันทึก · ลบ Guest เก่า
 */

const { hasModule } = require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createSqliteDb } = require('../helpers-sqlite');
const { createChatService, sha256 } = require('../../server/services/chat.service');

const skipExpress = hasModule('express') && hasModule('jsonwebtoken') && hasModule('mysql2') && hasModule('cookie-parser') ? false : 'ต้องรัน npm install ก่อน';
const rejects = (p, status, code) => assert.rejects(p, (e) => { assert.equal(e.statusCode, status, e.message); if (code) assert.equal(e.code, code); return true; });

function setup({ at = '2026-12-05T03:00:00Z' } = {}) {
  const { engine, db } = createSqliteDb({ demo: false });
  const clock = { t: new Date(at) };
  const chat = createChatService({ db, now: () => clock.t });
  const id = (email) => engine.one('SELECT id FROM users WHERE email = ?', email).id;
  return { engine, db, chat, clock, admin: id('admin@dexsin.local'), member: id('member@dexsin.local'), member2: id('birthday@dexsin.local') };
}

describe('chat.service', () => {
  test('สมาชิก 1 คน = 1 ห้อง · สร้างซ้ำพร้อมกันได้ห้องเดียว', async () => {
    const { engine, chat, member } = setup();
    const [a, b] = await Promise.all([chat.ensureForMember(member), chat.ensureForMember(member)]);
    assert.equal(a.id, b.id);
    assert.equal(engine.one('SELECT COUNT(*) n FROM chat_conversations').n, 1);
  });

  test('Guest: เก็บเฉพาะ hash ของ token · token ผิด/สั้น → ไม่พบห้อง', async () => {
    const { engine, chat } = setup();
    const { conversation, token } = await chat.startGuest({ name: 'ก้อง', email: 'kong@example.com', body: 'สวัสดีครับ' });
    const row = engine.one('SELECT guest_token_hash FROM chat_conversations WHERE id = ?', conversation.id);
    assert.equal(row.guest_token_hash, sha256(token));
    assert.ok(!JSON.stringify(engine.q('SELECT * FROM chat_conversations')).includes(token));
    assert.equal((await chat.byGuestToken(token)).id, conversation.id);
    assert.equal(await chat.byGuestToken(`${token}x`), null);
    assert.equal(await chat.byGuestToken('short'), null);
    assert.equal(await chat.byGuestToken(undefined), null);
  });

  test('สถานะ unanswered → active → closed → ลูกค้าพิมพ์ใหม่ = unanswered · ผู้ส่งอ่านถึงข้อความตัวเองแล้ว', async () => {
    const { chat, member, admin } = setup();
    const c = await chat.ensureForMember(member);
    const m1 = await chat.send(c.id, { senderType: 'customer', body: 'มีไซซ์ 42 ไหม' });
    assert.equal((await chat.byId(c.id)).status, 'unanswered');
    assert.equal(Number((await chat.byId(c.id)).customer_last_read_id), m1.row.id);
    await chat.send(c.id, { senderType: 'admin', senderId: admin, body: 'มีครับ' });
    assert.equal((await chat.byId(c.id)).status, 'active');
    await chat.send(c.id, { senderType: 'customer', body: 'ขอบคุณครับ' });
    assert.equal((await chat.byId(c.id)).status, 'active', 'ลูกค้าพิมพ์ระหว่างคุย ยัง active');
    await chat.setStatus(c.id, 'closed', { adminId: admin });
    const closed = await chat.byId(c.id);
    assert.equal(closed.status, 'closed');
    assert.equal(closed.closed_by, admin);
    await chat.send(c.id, { senderType: 'customer', body: 'ถามเพิ่มครับ' });
    const reopened = await chat.byId(c.id);
    assert.deepEqual([reopened.status, reopened.closed_by, reopened.closed_at], ['unanswered', null, null]);
  });

  test('ยังไม่อ่าน / อ่านแล้ว: นับเฉพาะข้อความของอีกฝ่าย · markRead ไม่ถอยหลังและไม่เกินข้อความล่าสุด', async () => {
    const { chat, member, admin } = setup();
    const c = await chat.ensureForMember(member);
    await chat.send(c.id, { senderType: 'customer', body: 'a' });
    await chat.send(c.id, { senderType: 'customer', body: 'b' });
    assert.equal(await chat.unread(await chat.byId(c.id), 'admin'), 2);
    assert.equal(await chat.unread(await chat.byId(c.id), 'customer'), 0);
    const reply = await chat.send(c.id, { senderType: 'admin', senderId: admin, body: 'c' });
    let conv = await chat.byId(c.id);
    assert.equal(await chat.unread(conv, 'admin'), 0, 'ตอบแล้ว = อ่านแล้ว');
    assert.equal(await chat.unread(conv, 'customer'), 1);
    assert.equal(chat.forAdmin(conv)(reply.row).read, false);
    conv = await chat.markRead(c.id, 'customer', 999999);
    assert.equal(Number(conv.customer_last_read_id), reply.row.id, 'ไม่เกินข้อความล่าสุด');
    assert.equal(chat.forAdmin(conv)(reply.row).read, true);
    conv = await chat.markRead(c.id, 'customer', 1);
    assert.equal(Number(conv.customer_last_read_id), reply.row.id, 'ไม่ถอยหลัง');
  });

  test('client_msg_id ซ้ำ → คืนข้อความเดิม ไม่เพิ่มแถว (ส่งซ้ำตอนเน็ตหลุด)', async () => {
    const { engine, chat, member } = setup();
    const c = await chat.ensureForMember(member);
    const a = await chat.send(c.id, { senderType: 'customer', body: 'hello', clientMsgId: 'abc12345-0001' });
    const b = await chat.send(c.id, { senderType: 'customer', body: 'hello', clientMsgId: 'abc12345-0001' });
    assert.equal(b.duplicate, true);
    assert.equal(b.row.id, a.row.id);
    assert.equal(engine.one('SELECT COUNT(*) n FROM chat_messages').n, 1);
  });

  test('ข้อความว่าง/ยาวเกิน → 422 · ข้อความ HTML เก็บตามตัวอักษร (หน้าเว็บแสดงด้วย textContent)', async () => {
    const { chat, member } = setup();
    const c = await chat.ensureForMember(member);
    await rejects(chat.send(c.id, { senderType: 'customer', body: '   ' }), 422);
    await rejects(chat.send(c.id, { senderType: 'customer', body: 'x'.repeat(1001) }), 422);
    const xss = '<img src=x onerror=alert(1)>';
    const { row } = await chat.send(c.id, { senderType: 'customer', body: xss });
    assert.equal(row.body, xss);
    await rejects(chat.send(999999, { senderType: 'customer', body: 'x' }), 404, 'CHAT_NOT_FOUND');
  });

  test('ประวัติ: ล่าสุด 50 · before = เก่ากว่า · after = ใหม่กว่า (เรียงเก่า → ใหม่)', async () => {
    const { chat, member } = setup();
    const c = await chat.ensureForMember(member);
    for (let i = 1; i <= 60; i += 1) await chat.send(c.id, { senderType: 'customer', body: `m${i}` });
    const latest = await chat.messages(c.id);
    assert.equal(latest.rows.length, 50);
    assert.equal(latest.hasMore, true);
    assert.deepEqual([latest.rows[0].body, latest.rows[49].body], ['m11', 'm60']);
    const older = await chat.messages(c.id, { before: latest.rows[0].id });
    assert.deepEqual(older.rows.map((r) => r.body), Array.from({ length: 10 }, (_, i) => `m${i + 1}`));
    assert.equal(older.hasMore, false);
    const newer = await chat.messages(c.id, { after: latest.rows[47].id });
    assert.deepEqual(newer.rows.map((r) => r.body), ['m59', 'm60']);
  });

  test('มุมมองลูกค้าไม่มีชื่อ/รหัสผู้ดูแล · มุมมองผู้ดูแลมีชื่อผู้ตอบ', async () => {
    const { chat, member, admin } = setup();
    const c = await chat.ensureForMember(member);
    const { row } = await chat.send(c.id, { senderType: 'admin', senderId: admin, body: 'สวัสดีครับ' });
    const conv = await chat.byId(c.id);
    const mine = chat.forCustomer(conv)(row);
    assert.deepEqual(Object.keys(mine).sort(), ['body', 'createdAt', 'from', 'id']);
    assert.equal(mine.from, 'support');
    const names = await chat.adminNames([row]);
    assert.ok(chat.forAdmin(conv, names)(row).adminName);
  });

  test('ผู้ดูแลออนไลน์ = เปิดหน้า Live Chat ภายใน 60 วินาที · ผู้ดูแลที่ถูกระงับไม่นับ', async () => {
    const { engine, chat, clock, admin } = setup();
    assert.equal(await chat.adminsOnline(), false);
    await chat.touchPresence(admin);
    await chat.touchPresence(admin);
    assert.equal(engine.one('SELECT COUNT(*) n FROM chat_admin_presence').n, 1);
    assert.equal(await chat.adminsOnline(), true);
    clock.t = new Date(clock.t.getTime() + 61_000);
    assert.equal(await chat.adminsOnline(), false);
    await chat.touchPresence(admin);
    engine.db.exec(`UPDATE users SET status = 'suspended' WHERE id = ${admin}`);
    assert.equal(await chat.adminsOnline(), false);
  });

  test('รายการผู้ดูแล: ไม่แสดงห้องที่ยังไม่มีข้อความ · เรียงรอตอบก่อน · กรองสถานะ · ค้นชื่อ/อีเมล/ข้อความ · อักขระพิเศษไม่พัง', async () => {
    const { chat, clock, member, member2, admin } = setup();
    await chat.ensureForMember(member2); // ห้องว่าง
    const g = await chat.startGuest({ name: 'Guest A', email: 'ga@example.com', body: 'ถามเรื่องส่งของ' });
    clock.t = new Date(clock.t.getTime() + 1000);
    const m = await chat.ensureForMember(member);
    await chat.send(m.id, { senderType: 'customer', body: 'สนใจ Jordan 1 100%' });
    await chat.send(m.id, { senderType: 'admin', senderId: admin, body: 'ได้ครับ' });
    const all = await chat.list({});
    assert.deepEqual(all.items.map((i) => i.id), [Number(g.conversation.id), Number(m.id)], 'unanswered ก่อน active');
    assert.equal(all.items[0].customer.type, 'guest');
    assert.equal(all.items[1].customer.type, 'member');
    assert.equal(all.items[1].lastMessage.from, 'admin');
    assert.deepEqual(all.counts, { unanswered: 1, active: 1, closed: 0 });
    assert.equal(all.unread, 1);
    assert.equal((await chat.list({ status: 'active' })).items.length, 1);
    assert.equal((await chat.list({ q: 'ga@example' })).items.length, 1);
    assert.equal((await chat.list({ q: 'Jordan' })).items.length, 1);
    assert.equal((await chat.list({ q: '100%' })).items.length, 1);
    assert.equal((await chat.list({ q: "'; DROP TABLE users; --" })).items.length, 0);
    await rejects(chat.getForAdmin((await chat.byUser(member2)).id), 404);
  });

  test('ปิด/เปิดห้อง บันทึก admin_activity_logs · ลบห้อง Guest ที่เงียบเกิน 90 วัน (สมาชิกไม่ถูกลบ)', async () => {
    const { engine, db, clock, member, admin } = setup();
    const { createAudit } = require('../../server/services/admin/audit');
    const chat = createChatService({ db, audit: createAudit({ now: () => clock.t }), now: () => clock.t });
    const m = await chat.ensureForMember(member);
    await chat.send(m.id, { senderType: 'customer', body: 'hi' });
    await chat.setStatus(m.id, 'closed', { adminId: admin });
    await chat.setStatus(m.id, 'active', { adminId: admin });
    assert.deepEqual(engine.q("SELECT action FROM admin_activity_logs WHERE entity_type = 'chat' ORDER BY id").map((r) => r.action), ['chat.close', 'chat.reopen']);
    await chat.startGuest({ name: 'Old', email: 'old@example.com', body: 'x' });
    clock.t = new Date(clock.t.getTime() + 89 * 86_400_000);
    assert.equal(await chat.purgeGuests(), 0);
    clock.t = new Date(clock.t.getTime() + 2 * 86_400_000);
    assert.equal(await chat.purgeGuests(), 1);
    assert.equal(engine.one('SELECT COUNT(*) n FROM chat_messages WHERE conversation_id NOT IN (SELECT id FROM chat_conversations)').n, 0, 'ข้อความถูกลบตาม');
    assert.ok(await chat.byUser(member));
  });
});

describe('REST /chat และ /admin/chat (Express จริง)', { skip: skipExpress }, () => {
  async function server() {
    const express = require('express');
    const ctx = setup();
    const events = new EventEmitter();
    const seen = [];
    for (const name of ['message', 'read', 'status']) events.on(name, (p) => seen.push([name, p]));
    const users = Object.fromEntries(ctx.engine.q('SELECT id, role, first_name FROM users').map((u) => [u.id, { id: u.id, role: u.role, firstName: u.first_name }]));
    const who = (req) => users[Number(req.get('x-user'))] || null;
    const { createChatRouter } = require('../../server/routes/chat.routes');
    const { createAdminRouter } = require('../../server/routes/admin');
    const { errorHandler } = require('../../server/middleware/errorHandler');
    const { chatStartLimiter, chatMessageLimiter } = require('../../server/middleware/rateLimit');
    chatStartLimiter.reset(); chatMessageLimiter.reset();
    const AppError = require('../../server/utils/AppError');
    const app = express();
    app.set('trust proxy', false);
    app.use(express.json({ limit: '16kb' }));
    app.use(require('cookie-parser')());
    app.use('/api/v1', createChatRouter({ chat: createChatService({ db: ctx.db, now: () => ctx.clock.t }), events, auth: (req, res, next) => { req.user = who(req); next(); } }));
    app.use('/api/v1/admin', createAdminRouter({
      db: ctx.db, chatEvents: events,
      auth: (req, res, next) => { const u = who(req); if (!u) return next(AppError.unauthorized()); if (u.role !== 'admin') return next(AppError.forbidden()); req.user = u; return next(); },
    }));
    app.use(errorHandler);
    const s = app.listen(0);
    const base = `http://127.0.0.1:${s.address().port}/api/v1`;
    const call = async (method, path, { user, cookie, body } = {}) => {
      const res = await fetch(base + path, {
        method,
        headers: { 'content-type': 'application/json', ...(user ? { 'x-user': String(user) } : {}), ...(cookie ? { cookie } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const json = await res.json().catch(() => null);
      return { status: res.status, json, data: json && json.data, setCookie: res.headers.get('set-cookie') };
    };
    return { ...ctx, call, seen, close: () => new Promise((r) => s.close(r)) };
  }

  test('สมาชิก: ส่งครั้งแรกสร้างห้อง → ผู้ดูแลเห็น/ตอบ → ลูกค้าเห็นคำตอบ + อ่านแล้ว · event ส่งหลังบันทึก', async () => {
    const t = await server();
    try {
      let r = await t.call('GET', '/chat/conversation', { user: t.member });
      assert.equal(r.status, 200);
      assert.equal(r.data.conversation, null);
      r = await t.call('POST', '/chat/messages', { user: t.member, body: { body: 'มี Samba ไซซ์ 41 ไหมครับ', clientMsgId: 'aaaaaaaa-0001' } });
      assert.equal(r.status, 201);
      assert.equal(r.data.message.from, 'me');
      assert.equal(r.data.message.read, false);
      assert.equal(t.seen.at(-1)[0], 'message');

      r = await t.call('GET', '/admin/chat/summary', { user: t.admin });
      assert.deepEqual(r.data, { counts: { unanswered: 1, active: 0, closed: 0 }, unread: 1 });
      const list = (await t.call('GET', '/admin/chat/conversations?status=unanswered', { user: t.admin })).data;
      const convId = list.items[0].id;
      assert.equal(list.items[0].unread, 1);
      const msgs = (await t.call('GET', `/admin/chat/conversations/${convId}/messages`, { user: t.admin })).data;
      assert.equal(msgs.messages[0].body, 'มี Samba ไซซ์ 41 ไหมครับ');
      r = await t.call('POST', `/admin/chat/conversations/${convId}/read`, { user: t.admin, body: { lastId: msgs.messages[0].id } });
      assert.equal(r.data.conversation.unread, 0);
      assert.deepEqual(t.seen.at(-1), ['read', { conversationId: convId, side: 'admin', lastId: msgs.messages[0].id }]);
      r = await t.call('POST', `/admin/chat/conversations/${convId}/messages`, { user: t.admin, body: { body: 'มีครับ' } });
      assert.equal(r.status, 201);
      assert.equal(r.data.conversation.status, 'active');

      r = await t.call('GET', `/chat/conversation?after=${msgs.messages[0].id}`, { user: t.member });
      assert.deepEqual(r.data.messages.map((m) => [m.from, m.body]), [['support', 'มีครับ']]);
      assert.equal(r.data.conversation.unread, 1);
      assert.equal(r.data.adminsOnline, true, 'ผู้ดูแลเพิ่งเปิดหน้า Live Chat');
      assert.ok(!JSON.stringify(r.json).includes('admin@dexsin.local'));
      r = await t.call('POST', '/chat/read', { user: t.member, body: { lastId: r.data.messages[0].id } });
      assert.equal(r.data.unread, 0);
      r = await t.call('GET', '/chat/conversation', { user: t.member });
      assert.equal(r.data.messages[0].read, true, 'ผู้ดูแลอ่านแล้ว');
    } finally { await t.close(); }
  });

  test('Guest: เริ่มแชทได้ cookie httpOnly · กลับมาด้วย cookie เดิมเห็นประวัติ · ไม่มี cookie ส่งไม่ได้ · เริ่มซ้ำ → 409', async () => {
    const t = await server();
    try {
      let r = await t.call('POST', '/chat/messages', { body: { body: 'hi' } });
      assert.equal(r.status, 401);
      assert.equal(r.json.error.code, 'CHAT_GUEST_REQUIRED');
      r = await t.call('POST', '/chat/conversations', { body: { name: 'ก', email: 'x', body: '' } });
      assert.equal(r.status, 422);
      r = await t.call('POST', '/chat/conversations', { body: { name: 'นัท', email: 'nut@example.com', body: 'สอบถามครับ' } });
      assert.equal(r.status, 201);
      assert.match(r.setCookie, /^dx_chat=[^;]{20,};.*HttpOnly/i);
      assert.match(r.setCookie, /SameSite=Lax/i);
      const cookie = r.setCookie.split(';')[0];
      r = await t.call('POST', '/chat/messages', { cookie, body: { body: 'ข้อความที่สอง' } });
      assert.equal(r.status, 201);
      r = await t.call('GET', '/chat/conversation', { cookie });
      assert.deepEqual(r.data.messages.map((m) => m.body), ['สอบถามครับ', 'ข้อความที่สอง']);
      r = await t.call('GET', '/chat/status', { cookie });
      assert.deepEqual([r.data.hasConversation, r.data.unread], [true, 0]);
      r = await t.call('POST', '/chat/conversations', { cookie, body: { name: 'นัท', email: 'nut@example.com', body: 'อีกครั้ง' } });
      assert.equal(r.status, 409);
      r = await t.call('POST', '/chat/conversations', { user: t.member, body: { name: 'นัท', email: 'nut@example.com', body: 'x' } });
      assert.equal(r.status, 400);
    } finally { await t.close(); }
  });

  test('ความเป็นส่วนตัว: ลูกค้า A ไม่เห็นห้อง B · cookie ปลอมไม่เห็นห้องใด · ไม่มีทางระบุ id ห้องจากฝั่งลูกค้า', async () => {
    const t = await server();
    try {
      await t.call('POST', '/chat/messages', { user: t.member, body: { body: 'ความลับของ A' } });
      const g = await t.call('POST', '/chat/conversations', { body: { name: 'Guest', email: 'g@example.com', body: 'ความลับของ Guest' } });
      for (const opts of [{ user: t.member2 }, { cookie: 'dx_chat=forged-token-forged-token-forged' }, {}]) {
        const r = await t.call('GET', '/chat/conversation?after=0', opts);
        assert.equal(r.status, 200);
        assert.equal(r.data.conversation, null);
        assert.ok(!JSON.stringify(r.json).includes('ความลับ'));
        assert.equal((await t.call('POST', '/chat/read', { ...opts, body: { lastId: 1 } })).status, 404);
      }
      // สมาชิกที่มี cookie Guest ของคนอื่นติดมา → ใช้ห้องของสมาชิกเท่านั้น
      const r = await t.call('GET', '/chat/conversation', { user: t.member2, cookie: g.setCookie.split(';')[0] });
      assert.equal(r.data.conversation, null);
    } finally { await t.close(); }
  });

  test('สิทธิ์: สมาชิก/ไม่ล็อกอินเรียก /admin/chat → 403/401 · ผู้ดูแลใช้แชทฝั่งลูกค้าไม่ได้ · ห้องที่ไม่มี → 404 · validate', async () => {
    const t = await server();
    try {
      for (const [m, p] of [['GET', '/admin/chat/summary'], ['GET', '/admin/chat/conversations'], ['GET', '/admin/chat/conversations/1/messages'], ['POST', '/admin/chat/conversations/1/messages'], ['POST', '/admin/chat/conversations/1/read'], ['PATCH', '/admin/chat/conversations/1']]) {
        assert.equal((await t.call(m, p, { user: t.member, body: m === 'GET' ? undefined : {} })).status, 403, `${m} ${p}`);
        assert.equal((await t.call(m, p, { body: m === 'GET' ? undefined : {} })).status, 401, `${m} ${p}`);
      }
      assert.equal((await t.call('POST', '/chat/messages', { user: t.admin, body: { body: 'x' } })).status, 403);
      assert.equal((await t.call('GET', '/chat/status', { user: t.admin })).data.staff, true);
      assert.equal((await t.call('GET', '/admin/chat/conversations/999/messages', { user: t.admin })).status, 404);
      assert.equal((await t.call('POST', '/chat/messages', { user: t.member, body: { body: 'x'.repeat(1001) } })).status, 422);
      assert.equal((await t.call('POST', '/chat/messages', { user: t.member, body: { body: 'ok', clientMsgId: '<script>' } })).status, 422);
      assert.equal((await t.call('GET', '/admin/chat/conversations?status=bogus', { user: t.admin })).status, 422);
    } finally { await t.close(); }
  });

  test('ปิดห้อง → ลูกค้าเห็นสถานะ closed · ลูกค้าพิมพ์ใหม่ → unanswered · event status', async () => {
    const t = await server();
    try {
      await t.call('POST', '/chat/messages', { user: t.member, body: { body: 'hi' } });
      const id = (await t.call('GET', '/admin/chat/conversations', { user: t.admin })).data.items[0].id;
      let r = await t.call('PATCH', `/admin/chat/conversations/${id}`, { user: t.admin, body: { status: 'closed' } });
      assert.equal(r.data.conversation.status, 'closed');
      assert.deepEqual(t.seen.at(-1), ['status', { conversationId: id, status: 'closed' }]);
      assert.equal((await t.call('GET', '/chat/conversation', { user: t.member })).data.conversation.status, 'closed');
      r = await t.call('POST', '/chat/messages', { user: t.member, body: { body: 'ถามต่อ' } });
      assert.equal(r.data.conversation.status, 'unanswered');
    } finally { await t.close(); }
  });

  test('rate limit: ส่งเกิน 12 ข้อความ/นาที → 429 · เริ่มแชท Guest เกิน 3 ครั้ง/ชม./IP → 429', async () => {
    const t = await server();
    try {
      for (let i = 0; i < 12; i += 1) assert.equal((await t.call('POST', '/chat/messages', { user: t.member, body: { body: `m${i}` } })).status, 201);
      assert.equal((await t.call('POST', '/chat/messages', { user: t.member, body: { body: 'spam' } })).status, 429);
      for (let i = 0; i < 3; i += 1) assert.equal((await t.call('POST', '/chat/conversations', { body: { name: 'Guest', email: `g${i}@example.com`, body: 'x' } })).status, 201);
      assert.equal((await t.call('POST', '/chat/conversations', { body: { name: 'Guest', email: 'g9@example.com', body: 'x' } })).status, 429);
    } finally { await t.close(); }
  });
});

describe('13.2 widget ฝั่งลูกค้า (ไฟล์หน้าเว็บ)', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const read = (p) => fs.readFileSync(path.join(__dirname, '../../public/assets', p), 'utf8');
  test('ไม่มี innerHTML/insertAdjacentHTML/eval · แสดงข้อความด้วย h() · โหลดจาก initSite · ไม่แสดงหน้า checkout/ผู้ดูแล', () => {
    const js = read('js/core/chat-widget.js');
    assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|outerHTML|eval\(|new Function/);
    assert.ok(js.includes("location.pathname.startsWith('/checkout')"));
    assert.match(js, /role === 'admin'/);
    assert.match(js, /maxlength: String\(MAX\)/);
    assert.match(read('js/core/site.js'), /initChatWidget\(\)\.catch/);
  });
  test('CSS ใช้ token ธีม · ไม่มีสีน้ำเงิน/ฟ้า', () => {
    const css = read('css/editorial/chat-widget.css');
    assert.match(css, /var\(--ed-charcoal\)/);
    assert.doesNotMatch(css, /--ed-blue|--ed-cyan|#3B82F6|#22D3EE/i);
  });
});
