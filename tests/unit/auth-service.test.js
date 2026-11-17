'use strict';

/**
 * tests/unit/auth-service.test.js — ระบบสมาชิก (Phase 6) บนฐานข้อมูลจริงของโปรเจกต์ (SQLite)
 * ใช้ password.js จริง (scrypt) · บัญชีทดสอบจาก seed.sql: member@dexsin.local / Member@2026
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const password = require('../../server/utils/password');
const { createSqliteDb } = require('../helpers-sqlite');
const { createAuthService, toDbDateTime } = require('../../server/services/auth.service');
const { createAccountService } = require('../../server/services/account.service');

// ส่วนของ utils/token.js ที่ service ใช้ (ไฟล์จริง require jsonwebtoken ซึ่งอาจยังไม่ได้ติดตั้ง)
const token = {
  generateRandomToken: (n = 32) => crypto.randomBytes(n).toString('base64url'),
  sha256: (v) => crypto.createHash('sha256').update(String(v)).digest('hex'),
};

function setup({ at = '2026-11-16T03:00:00Z' } = {}) {
  const clock = { now: new Date(at) };
  const { engine, db } = createSqliteDb();
  const now = () => clock.now;
  return {
    engine,
    clock,
    auth: createAuthService({ db, password, token, now, resetTtlMinutes: 30 }),
    account: createAccountService({ db, now }),
  };
}

const rejectsWith = (promise, status, code, field) => assert.rejects(promise, (e) => {
  assert.equal(e.statusCode, status, e.message);
  if (code) assert.equal(e.code, code);
  if (field) assert.ok(e.details.some((d) => d.field === field), JSON.stringify(e.details));
  return true;
});

describe('สมัครสมาชิก / เข้าสู่ระบบ', () => {
  test('สมัคร → hash scrypt, เปิดบัญชีคะแนน 0, role member', async () => {
    const { auth, engine } = setup();
    const u = await auth.register({ firstName: 'สมชาย', lastName: 'ใจดี', email: 'somchai@example.com', phone: '0812345678', password: 'Sneaker2026' });
    const row = engine.one('SELECT * FROM users WHERE id = ?', u.id);
    assert.equal(row.role, 'member');
    assert.match(row.password_hash, /^scrypt\$/);
    assert.notEqual(row.password_hash.includes('Sneaker2026'), true);
    assert.deepEqual({ ...engine.one('SELECT points_balance, lifetime_earned FROM loyalty_accounts WHERE user_id = ?', u.id) }, { points_balance: 0, lifetime_earned: 0 });
  });

  test('อีเมลซ้ำ → 409 EMAIL_TAKEN, รหัสผ่านอ่อน → 422', async () => {
    const { auth } = setup();
    await rejectsWith(auth.register({ firstName: 'a', lastName: 'b', email: 'member@dexsin.local', password: 'Sneaker2026' }), 409, 'EMAIL_TAKEN');
    await rejectsWith(auth.register({ firstName: 'a', lastName: 'b', email: 'new@example.com', password: 'onlyletters' }), 422, 'VALIDATION_ERROR', 'password');
  });

  test('login: ถูก → ได้ผู้ใช้ + บันทึกเวลา, ผิด/ไม่มีอีเมล → ข้อความเดียวกัน, ถูกระงับ → 403', async () => {
    const { auth, engine } = setup();
    const u = await auth.login({ email: 'member@dexsin.local', password: 'Member@2026' });
    assert.equal(u.role, 'member');
    assert.equal(engine.one('SELECT last_login_at FROM users WHERE id = ?', u.id).last_login_at, '2026-11-16 10:00:00');
    await rejectsWith(auth.login({ email: 'member@dexsin.local', password: 'wrong-pass1' }), 401, 'INVALID_CREDENTIALS');
    await rejectsWith(auth.login({ email: 'nobody@example.com', password: 'Member@2026' }), 401, 'INVALID_CREDENTIALS');
    engine.changes("UPDATE users SET status = 'suspended' WHERE email = 'member@dexsin.local'");
    await rejectsWith(auth.login({ email: 'member@dexsin.local', password: 'Member@2026' }), 403, 'ACCOUNT_SUSPENDED');
  });
});

describe('ลืมรหัสผ่าน / ตั้งรหัสใหม่', () => {
  test('token ใช้ได้ครั้งเดียว, เก็บเฉพาะ hash, ลิงก์ใหม่ทำให้ลิงก์เก่าใช้ไม่ได้, เซสชันเดิมหลุด', async () => {
    const { auth, engine } = setup();
    const first = await auth.requestPasswordReset({ email: 'member@dexsin.local', ip: '127.0.0.1' });
    const second = await auth.requestPasswordReset({ email: 'member@dexsin.local' });
    const rows = engine.q('SELECT token_hash, used_at FROM password_resets ORDER BY id');
    assert.equal(rows.length, 2);
    assert.ok(rows.every((r) => /^[0-9a-f]{64}$/.test(r.token_hash) && r.token_hash !== second.token));
    assert.notEqual(rows[0].used_at, null, 'ลิงก์เก่าถูกยกเลิก');
    await rejectsWith(auth.resetPassword({ token: first.token, password: 'NewPass2026' }), 400, 'RESET_TOKEN_INVALID');
    const tvBefore = engine.one("SELECT token_version FROM users WHERE email = 'member@dexsin.local'").token_version;
    const user = await auth.resetPassword({ token: second.token, password: 'NewPass2026' });
    assert.equal(user.token_version, tvBefore + 1);
    await rejectsWith(auth.resetPassword({ token: second.token, password: 'Another2026' }), 400, 'RESET_TOKEN_INVALID');
    await auth.login({ email: 'member@dexsin.local', password: 'NewPass2026' });
    await rejectsWith(auth.login({ email: 'member@dexsin.local', password: 'Member@2026' }), 401);
  });

  test('ลิงก์หมดอายุหลัง 30 นาที, อีเมลที่ไม่มีบัญชี → null (ไม่สร้างแถว)', async () => {
    const { auth, engine, clock } = setup();
    assert.equal(await auth.requestPasswordReset({ email: 'ghost@example.com' }), null);
    assert.equal(engine.one('SELECT COUNT(*) n FROM password_resets').n, 0);
    const { token: t } = await auth.requestPasswordReset({ email: 'member@dexsin.local' });
    clock.now = new Date(clock.now.getTime() + 31 * 60000);
    await rejectsWith(auth.resetPassword({ token: t, password: 'NewPass2026' }), 400, 'RESET_TOKEN_INVALID');
  });

  test('เปลี่ยนรหัสผ่าน: ต้องใส่รหัสเดิมถูก, ห้ามซ้ำเดิม, token_version เพิ่ม', async () => {
    const { auth } = setup();
    const id = (await auth.login({ email: 'member@dexsin.local', password: 'Member@2026' })).id;
    await rejectsWith(auth.changePassword({ userId: id, currentPassword: 'nope1234', newPassword: 'Fresh2026x' }), 422, 'VALIDATION_ERROR', 'currentPassword');
    await rejectsWith(auth.changePassword({ userId: id, currentPassword: 'Member@2026', newPassword: 'Member@2026' }), 422, 'VALIDATION_ERROR', 'newPassword');
    const u = await auth.changePassword({ userId: id, currentPassword: 'Member@2026', newPassword: 'Fresh2026x' });
    assert.equal(u.token_version, 1);
  });
});

describe('บัญชีสมาชิก', () => {
  test('โปรไฟล์ + วันเกิดตั้งได้ครั้งเดียว + วันที่ไม่จริง/อนาคต ถูกปฏิเสธ', async () => {
    const { auth, account } = setup();
    const u = await auth.register({ firstName: 'ก', lastName: 'ข', email: 'bday@example.com', password: 'Sneaker2026' });
    await rejectsWith(account.updateProfile(u.id, { firstName: 'ก', lastName: 'ข', birthDate: '2026-02-30' }), 422, null, 'birthDate');
    await rejectsWith(account.updateProfile(u.id, { firstName: 'ก', lastName: 'ข', birthDate: '2027-01-01' }), 422, null, 'birthDate');
    const p = await account.updateProfile(u.id, { firstName: 'กานต์', lastName: 'ขจร', phone: '0899999999', birthDate: '1999-05-20' });
    assert.deepEqual([p.firstName, p.phone, p.birthDate, p.birthDateLocked, p.memberSince], ['กานต์', '0899999999', '1999-05-20', true, '2026-11-16']);
    await rejectsWith(account.updateProfile(u.id, { firstName: 'ก', lastName: 'ข', birthDate: '1999-05-21' }), 422, null, 'birthDate');
    const same = await account.updateProfile(u.id, { firstName: 'ใหม่', lastName: 'ข', birthDate: '1999-05-20' });
    assert.equal(same.firstName, 'ใหม่', 'ส่งวันเกิดเดิมกลับมาได้');
  });

  test('ที่อยู่: อันแรกเป็นหลักอัตโนมัติ, ตั้งหลักได้ทีละ 1, ลบหลัก → ย้ายหลัก, แก้ของคนอื่นไม่ได้, จำกัด 10', async () => {
    const { auth, account } = setup();
    const u = await auth.register({ firstName: 'ก', lastName: 'ข', email: 'addr@example.com', password: 'Sneaker2026' });
    const a = { recipientName: 'ผู้รับ', phone: '0811111111', line1: '1 ถนนสุขุมวิท', subdistrict: 'คลองเตย', district: 'คลองเตย', province: 'กรุงเทพมหานคร', postalCode: '10110' };
    let list = await account.createAddress(u.id, a);
    assert.equal(list[0].isDefault, true);
    list = await account.createAddress(u.id, { ...a, label: 'ที่ทำงาน', isDefault: true });
    assert.deepEqual(list.map((x) => x.isDefault), [true, false]);
    assert.equal(list[0].label, 'ที่ทำงาน');
    const [work, home] = list;
    list = await account.setDefaultAddress(u.id, home.id);
    assert.equal(list.find((x) => x.isDefault).id, home.id);
    list = await account.updateAddress(u.id, work.id, { ...a, line1: '99 อาคารใหม่' });
    assert.equal(list.find((x) => x.id === work.id).line1, '99 อาคารใหม่');
    list = await account.deleteAddress(u.id, home.id);
    assert.deepEqual(list.map((x) => [x.id, x.isDefault]), [[work.id, true]]);
    // ผู้ใช้อื่น (member id 2) แก้/ลบ ที่อยู่นี้ไม่ได้
    await rejectsWith(account.deleteAddress(2, work.id), 404, 'ADDRESS_NOT_FOUND');
    await rejectsWith(account.updateAddress(2, work.id, a), 404, 'ADDRESS_NOT_FOUND');
    for (let i = 0; i < 9; i += 1) await account.createAddress(u.id, a);
    await rejectsWith(account.createAddress(u.id, a), 409, 'ADDRESS_LIMIT');
    assert.equal((await account.listAddresses(u.id)).filter((x) => x.isDefault).length, 1);
  });

  test('คะแนนสะสม: ยอดคงเหลือ + ประวัติจาก point_transactions ของตัวเองเท่านั้น', async () => {
    const { account, engine } = setup();
    const l = await account.loyalty(2);
    const acc = engine.one('SELECT points_balance FROM loyalty_accounts WHERE user_id = 2');
    assert.equal(l.balance, acc.points_balance);
    assert.equal(l.history.length, engine.one('SELECT COUNT(*) n FROM point_transactions WHERE user_id = 2').n);
    assert.ok(l.history.every((h) => /\+07:00$/.test(h.createdAt)));
    const fresh = await account.loyalty(999);
    assert.deepEqual(fresh, { balance: 0, lifetimeEarned: 0, lifetimeRedeemed: 0, expiringSoon: null, history: [] });
  });
});

test('toDbDateTime: เวลาไทย', () => {
  assert.equal(toDbDateTime(new Date('2026-11-15T18:30:00Z')), '2026-11-16 01:30:00');
});
