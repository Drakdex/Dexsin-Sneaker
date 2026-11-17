'use strict';

/**
 * tests/unit/content.test.js — Contact & Inquiry (POST /contacts) + About Us (GET /pages/about)
 * validator · service บนฐานข้อมูลจริงของโปรเจกต์ (node:sqlite) · controller (user id จาก session)
 * นาฬิกาคงที่: 2026-11-16 10:00 (+07:00)
 */

const { mockReq, mockRes, runMiddleware } = require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createSqliteDb } = require('../helpers-sqlite');
const validate = require('../../server/middleware/validate');
const V = require('../../server/validators/content');
const { createContactService } = require('../../server/services/contact.service');
const { createPagesService, classify } = require('../../server/services/pages.service');
const { createContentController } = require('../../server/controllers/content.controller');

const now = () => new Date('2026-11-16T03:00:00Z');
const valid = { name: 'สมชาย ใจดี', email: 'Somchai@Example.com', subject: 'สอบถามไซซ์', message: 'มีไซซ์ EU 44 ของรุ่นนี้ไหมครับ' };

async function check(input) {
  const req = mockReq({ body: input });
  const err = await runMiddleware(validate({ body: V.contactBody }), req, mockRes());
  return { err, value: req.valid && req.valid.body };
}
const fields = (err) => (err && err.details ? err.details.map((d) => d.field) : []);

describe('validator: แบบฟอร์มติดต่อ', () => {
  test('ข้อมูลถูกต้อง → อีเมลตัวเล็ก · หัวข้อเริ่มต้น general · ตัด field แปลกปลอม (userId, status)', async () => {
    const { err, value } = await check({ ...valid, userId: 99, status: 'closed', phone: '081-234-5678' });
    assert.equal(err, undefined);
    assert.deepEqual(value, { ...valid, email: 'somchai@example.com', phone: '0812345678', topic: 'general' });
  });

  test('ช่องบังคับ/ความยาว/รูปแบบ ถูกปฏิเสธพร้อมชื่อช่อง', async () => {
    assert.deepEqual(fields((await check({})).err).sort(), ['email', 'message', 'name', 'subject']);
    for (const [patch, field] of [
      [{ email: 'not-an-email' }, 'email'],
      [{ phone: '12345' }, 'phone'],
      [{ topic: 'refund_now' }, 'topic'],
      [{ name: 'ก' }, 'name'],
      [{ message: 'สั้นไป' }, 'message'],
      [{ message: 'ก'.repeat(V.CONTACT_LIMITS.messageMax + 1) }, 'message'],
      [{ subject: 'x'.repeat(201) }, 'subject'],
    ]) {
      assert.ok(fields((await check({ ...valid, ...patch })).err).includes(field), field);
    }
  });

  test('ข้อความหลายบรรทัดคงบรรทัดไว้ · ตัดอักขระควบคุม', async () => {
    const { value } = await check({ ...valid, message: 'บรรทัดแรก\r\nบรรทัดสอง\u0007 ok' });
    assert.equal(value.message, 'บรรทัดแรก\nบรรทัดสอง ok');
  });
});

describe('contact.service', () => {
  test('บันทึกสถานะ new · เลขอ้างอิง CTyymmdd + 5 ตัว · Guest = user_id NULL · สมาชิก = id จาก session', async () => {
    const { engine, db } = createSqliteDb({ demo: false });
    const contacts = createContactService({ db, now });
    const guest = await contacts.submit({ ...valid, topic: 'product', ip: '203.0.113.9' });
    assert.match(guest.ticketNumber, /^CT261116[A-Z2-9]{5}$/);
    assert.equal(guest.createdAt, '2026-11-16T10:00:00+07:00');
    const member = await contacts.submit({ ...valid, userId: 2 });
    const rows = engine.db.prepare('SELECT ticket_number, user_id, topic, status, ip_address, created_at FROM contacts ORDER BY id').all();
    assert.deepEqual(rows.map((r) => ({ ...r })), [
      { ticket_number: guest.ticketNumber, user_id: null, topic: 'product', status: 'new', ip_address: '203.0.113.9', created_at: '2026-11-16 10:00:00' },
      { ticket_number: member.ticketNumber, user_id: 2, topic: 'general', status: 'new', ip_address: null, created_at: '2026-11-16 10:00:00' },
    ]);
  });

  test('เลขอ้างอิงซ้ำ → สุ่มใหม่ (ไม่ทับข้อความเดิม)', async () => {
    const calls = [];
    const db = {
      query: async (sql, params) => {
        calls.push(params[0]);
        if (calls.length === 1) throw Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' });
        return { insertId: 1, affectedRows: 1 };
      },
    };
    const out = await createContactService({ db, now }).submit(valid);
    assert.equal(calls.length, 2);
    assert.equal(out.ticketNumber, calls[1]);
  });
});

describe('pages.service (About Us)', () => {
  test('แยกสถานะเนื้อหา: รอข้อมูลจริง / ร่าง / พร้อมใช้', () => {
    assert.deepEqual(classify('[รอข้อมูลจริงจากเจ้าของร้าน: ปีที่ก่อตั้ง]'), { state: 'missing', body: null, note: 'รอข้อมูลจริงจากเจ้าของร้าน: ปีที่ก่อตั้ง' });
    assert.deepEqual(classify('[ร่าง] Dexsin คือร้าน'), { state: 'draft', body: 'Dexsin คือร้าน', note: null });
    assert.deepEqual(classify('[ตัวอย่าง] ข้อความ'), { state: 'draft', body: 'ข้อความ', note: null });
    assert.deepEqual(classify('ก่อตั้งปี 2020'), { state: 'ready', body: 'ก่อตั้งปี 2020', note: null });
    assert.equal(classify(null).state, 'missing');
  });

  test('อ่านจาก seed: 6 ส่วนเรียงตาม sort_order · ไม่มีทีมงาน (ยังไม่มีข้อมูลจริง) · ซ่อนส่วนที่ปิดใช้งาน', async () => {
    const { engine, db } = createSqliteDb({ demo: false });
    const pages = createPagesService({ db });
    let about = await pages.about();
    assert.deepEqual(about.sections.map((s) => [s.key, s.state]), [
      ['history', 'missing'], ['origin', 'missing'], ['concept', 'draft'],
      ['highlight', 'draft'], ['highlight', 'draft'], ['highlight', 'draft'],
    ]);
    assert.deepEqual(about.team, []);
    engine.db.exec("UPDATE page_sections SET is_active = 0 WHERE section_key = 'origin'");
    engine.db.exec("INSERT INTO team_members (name, role_title, sort_order) VALUES ('ทดสอบ', 'ผู้จัดการร้าน', 1)");
    about = await pages.about();
    assert.equal(about.sections.some((s) => s.key === 'origin'), false);
    assert.deepEqual(about.team, [{ id: 1, name: 'ทดสอบ', role: 'ผู้จัดการร้าน', bio: null, photo: null }]);
  });
});

describe('content.controller', () => {
  const seen = [];
  const c = createContentController({
    contacts: { submit: async (input) => { seen.push(input); return { ticketNumber: 'CT261116AAAAA' }; } },
    pages: { about: async () => ({ sections: [], team: [] }) },
  });

  test('POST /contacts: user id มาจาก session เท่านั้น · Guest = null · ตอบ 201', async () => {
    const req = mockReq({ ip: '198.51.100.7' });
    req.valid = { body: { ...valid, userId: 99 } };
    req.user = { id: 2 };
    const res = mockRes();
    await c.submitContact(req, res);
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.data.contact.ticketNumber, 'CT261116AAAAA');
    assert.equal(seen[0].userId, 2);
    assert.equal(seen[0].ip, '198.51.100.7');

    const guest = mockReq();
    guest.valid = { body: valid };
    await c.submitContact(guest, mockRes());
    assert.equal(seen[1].userId, null);
  });

  test('GET /pages/about', async () => {
    const res = mockRes();
    await c.about(mockReq(), res);
    assert.deepEqual(res.body, { success: true, data: { sections: [], team: [] } });
  });
});
