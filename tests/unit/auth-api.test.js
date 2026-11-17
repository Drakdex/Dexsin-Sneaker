'use strict';

/**
 * tests/unit/auth-api.test.js — validator + controller ของ API สมาชิก (ไม่ต้องมี Express/MySQL/jsonwebtoken)
 */

const { mockReq, mockRes, runMiddleware } = require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const validate = require('../../server/middleware/validate');
const V = require('../../server/validators/auth');
const { createAuthController, FORGOT_MESSAGE } = require('../../server/controllers/auth.controller');
const { createMailer } = require('../../server/services/mailer');

async function check(schema, body) {
  const req = mockReq({ body });
  const err = await runMiddleware(validate({ body: schema }), req, mockRes());
  return { err, value: req.valid && req.valid.body };
}

describe('validators', () => {
  test('สมัคร: แปลงอีเมลเป็นตัวเล็ก ตัดขีดเบอร์โทร ตัด field แปลกปลอม (role)', async () => {
    const { err, value } = await check(V.registerBody, {
      firstName: ' สมชาย ', lastName: 'ใจดี', email: 'SomChai@Example.COM', phone: '081-234-5678', password: 'Sneaker2026', acceptTerms: true, role: 'admin',
    });
    assert.equal(err, undefined);
    assert.deepEqual(value, { firstName: 'สมชาย', lastName: 'ใจดี', email: 'somchai@example.com', phone: '0812345678', password: 'Sneaker2026', acceptTerms: true });
  });

  test('สมัคร: ไม่ยอมรับเงื่อนไข / อีเมลผิด / รหัสสั้น / เบอร์ผิด → 422 ราย field', async () => {
    const base = { firstName: 'a', lastName: 'b', email: 'a@b.co', password: 'Sneaker2026', acceptTerms: true };
    for (const [patch, field] of [[{ acceptTerms: false }, 'acceptTerms'], [{ email: 'not-email' }, 'email'], [{ password: 'Ab1' }, 'password'], [{ phone: '12345' }, 'phone'], [{ firstName: '' }, 'firstName']]) {
      const { err } = await check(V.registerBody, { ...base, ...patch });
      assert.ok(err && err.details.some((d) => d.field === field), `${field}: ${JSON.stringify(err && err.details)}`);
    }
  });

  test('รีเซ็ต: token ต้องเป็น base64url, ที่อยู่: รหัสไปรษณีย์ 5 หลัก', async () => {
    assert.ok((await check(V.resetBody, { token: '../../etc/passwd/../../../../x', password: 'Sneaker2026' })).err);
    assert.equal((await check(V.resetBody, { token: 'a'.repeat(43), password: 'Sneaker2026' })).err, undefined);
    const addr = { recipientName: 'ผู้รับ', phone: '0811111111', line1: '1 ถนน', subdistrict: 'a', district: 'b', province: 'c', postalCode: '1011' };
    assert.ok((await check(V.addressBody, addr)).err.details.some((d) => d.field === 'postalCode'));
  });

  test('รหัสผ่านไม่ถูก trim (ช่องว่างเป็นส่วนหนึ่งของรหัส)', async () => {
    const { value } = await check(V.loginBody, { email: 'a@b.co', password: '  Pass 1234  ' });
    assert.equal(value.password, '  Pass 1234  ');
  });
});

describe('auth.controller', () => {
  const issued = [];
  const tokens = {
    signAccessToken: (u) => `token-for-${u.id}-v${u.token_version}`,
    setAuthCookie: (res, t) => issued.push(t),
    clearAuthCookie: (res) => issued.push('cleared'),
  };
  const sent = [];
  const mailer = { configured: false, sendPasswordReset: async (m) => { sent.push(m); return { delivered: false, channel: 'console' }; } };
  const auth = {
    register: async (b) => ({ id: 7, role: 'member', first_name: b.firstName, last_name: b.lastName, email: b.email, token_version: 0, password_hash: 'x' }),
    login: async () => ({ id: 2, role: 'member', first_name: 'ก', last_name: 'ข', email: 'm@x.co', token_version: 3, password_hash: 'secret' }),
    requestPasswordReset: async ({ email }) => (email === 'has@x.co' ? { user: { email, first_name: 'ก' }, token: 'TOKEN123' } : null),
    changePassword: async () => ({ id: 2, role: 'member', first_name: 'ก', last_name: 'ข', email: 'm@x.co', token_version: 4 }),
  };
  const c = createAuthController({ auth, account: {}, mailer, tokens, appUrl: 'http://localhost:3000/', resetTtlMinutes: 30, isProduction: false });
  const withBody = (body, extra = {}) => Object.assign(mockReq(), { valid: { body } }, extra);

  test('register/login: ตั้ง cookie และไม่ส่ง password_hash / token_version กลับ', async () => {
    const res = mockRes();
    await c.register(withBody({ firstName: 'ก', lastName: 'ข', email: 'a@b.co' }), res);
    assert.equal(res.statusCode, 201);
    assert.deepEqual(res.body.data.user, { id: 7, role: 'member', firstName: 'ก', lastName: 'ข', email: 'a@b.co' });
    const res2 = mockRes();
    await c.login(withBody({}), res2);
    assert.equal(JSON.stringify(res2.body).includes('secret'), false);
    assert.deepEqual(issued.slice(-2), ['token-for-7-v0', 'token-for-2-v3']);
  });

  test('forgot-password: ข้อความเดียวกันทั้งอีเมลที่มี/ไม่มีบัญชี, ลิงก์ชี้ไปหน้า reset, แจ้งว่าอีเมลยังไม่เชื่อมต่อ', async () => {
    const a = mockRes();
    const b = mockRes();
    await c.forgotPassword(withBody({ email: 'has@x.co' }, { ip: '1.2.3.4' }), a);
    await c.forgotPassword(withBody({ email: 'none@x.co' }, { ip: '1.2.3.4' }), b);
    assert.deepEqual(a.body.data, { message: FORGOT_MESSAGE });
    assert.deepEqual(a.body, b.body);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].link, 'http://localhost:3000/reset-password?token=TOKEN123');
    assert.match(a.body.meta.devNotice, /console/);
    assert.equal(JSON.stringify(a.body).includes('TOKEN123'), false, 'token ต้องไม่อยู่ใน response');
  });

  test('change password: ออก cookie ใหม่ด้วย token_version ใหม่, logout ล้าง cookie, me → null เมื่อไม่ login', async () => {
    await c.changePassword(Object.assign(withBody({ currentPassword: 'a', newPassword: 'b' }), { user: { id: 2 } }), mockRes());
    assert.equal(issued.at(-1), 'token-for-2-v4');
    await c.logout(mockReq(), mockRes());
    assert.equal(issued.at(-1), 'cleared');
    const res = mockRes();
    await c.me(mockReq(), res);
    assert.deepEqual(res.body, { success: true, data: { user: null } });
  });

  test('mailer: production ไม่พิมพ์ลิงก์ลง log', async () => {
    const logs = [];
    const prod = createMailer({ isProduction: true, log: (m) => logs.push(m), warn: (m) => logs.push(m) });
    await prod.sendPasswordReset({ to: 'a@b.co', name: 'ก', link: 'http://x/reset-password?token=SECRET', expiresInMinutes: 30 });
    assert.equal(logs.join('').includes('SECRET'), false);
    const dev = createMailer({ isProduction: false, log: (m) => logs.push(m) });
    await dev.sendPasswordReset({ to: 'a@b.co', name: 'ก', link: 'http://x/reset-password?token=DEVTOKEN', expiresInMinutes: 30 });
    assert.ok(logs.join('').includes('DEVTOKEN'));
  });
});
