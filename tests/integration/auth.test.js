'use strict';

/**
 * tests/integration/auth.test.js — ระบบสมาชิก (Phase 6) บน Express + MySQL จริง
 *   npm run test:integration
 * สร้างผู้ใช้ทดสอบอีเมล it-<เวลา>@example.test แล้วลบทิ้งเมื่อจบ (ข้อมูล seed ไม่ถูกแก้)
 */

require('../helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

let server;
let base;
const email = `it-${Date.now()}@example.test`;

before(async () => {
  const { startServer } = require('../../server/bootstrap');
  server = await startServer({ port: 0, host: '127.0.0.1', quiet: true });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  const db = require('../../server/config/database');
  await db.query("DELETE FROM users WHERE email LIKE 'it-%@example.test'");
  const { stopServer } = require('../../server/bootstrap');
  await stopServer(server);
});

/** fetch ที่จำ cookie เหมือน browser (ไม่ส่ง Origin = client ที่ไม่ใช่ browser ซึ่ง originGuard อนุญาต) */
function client() {
  let cookie = '';
  return async (method, path, body) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) {
      const m = /dx_token=([^;]*)/.exec(set);
      cookie = m && m[1] ? `dx_token=${m[1]}` : '';
    }
    return { status: res.status, body: res.status === 204 ? null : await res.json(), setCookie: set };
  };
}

test('สมัคร → cookie httpOnly → /auth/me → /account → ออกจากระบบ', async () => {
  const call = client();
  const reg = await call('POST', '/api/v1/auth/register', { firstName: 'ทดสอบ', lastName: 'ระบบ', email, password: 'Sneaker2026', acceptTerms: true });
  assert.equal(reg.status, 201, JSON.stringify(reg.body));
  assert.match(reg.setCookie, /HttpOnly/i);
  assert.match(reg.setCookie, /SameSite=Lax/i);
  assert.equal(JSON.stringify(reg.body).includes('password'), false);
  assert.equal((await call('GET', '/api/v1/auth/me')).body.data.user.email, email);
  const acc = await call('GET', '/api/v1/account');
  assert.equal(acc.status, 200);
  assert.equal(acc.body.data.points, 0);
  assert.equal((await call('POST', '/api/v1/auth/logout', {})).status, 200);
  assert.equal((await call('GET', '/api/v1/auth/me')).body.data.user, null);
  assert.equal((await call('GET', '/api/v1/account')).status, 401);
});

test('สมัครซ้ำ 409, ข้อมูลผิด 422, login ผิด 401 ข้อความเดียวกัน', async () => {
  const call = client();
  assert.equal((await call('POST', '/api/v1/auth/register', { firstName: 'a', lastName: 'b', email, password: 'Sneaker2026', acceptTerms: true })).status, 409);
  const bad = await call('POST', '/api/v1/auth/register', { firstName: '', lastName: 'b', email: 'x', password: 'short', acceptTerms: false });
  assert.equal(bad.status, 422);
  const wrong = await call('POST', '/api/v1/auth/login', { email, password: 'Wrong2026x' });
  const ghost = await call('POST', '/api/v1/auth/login', { email: 'ghost@example.test', password: 'Wrong2026x' });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.error.message, ghost.body.error.message);
});

test('บัญชี: โปรไฟล์/วันเกิดล็อก, ที่อยู่ CRUD, เปลี่ยนรหัสผ่าน → cookie เดิมใช้ไม่ได้', async () => {
  const call = client();
  assert.equal((await call('POST', '/api/v1/auth/login', { email, password: 'Sneaker2026' })).status, 200);
  const p = await call('PATCH', '/api/v1/account/profile', { firstName: 'ทดสอบ', lastName: 'แก้ไข', phone: '081-111-2222', birthDate: '1995-02-28' });
  assert.equal(p.status, 200, JSON.stringify(p.body));
  assert.deepEqual([p.body.data.phone, p.body.data.birthDate, p.body.data.birthDateLocked], ['0811112222', '1995-02-28', true]);
  assert.equal((await call('PATCH', '/api/v1/account/profile', { firstName: 'ก', lastName: 'ข', birthDate: '1995-03-01' })).status, 422);
  const addr = { recipientName: 'ผู้รับ', phone: '0811111111', line1: '1 ถนนสุขุมวิท', subdistrict: 'คลองเตย', district: 'คลองเตย', province: 'กรุงเทพมหานคร', postalCode: '10110' };
  const created = await call('POST', '/api/v1/account/addresses', addr);
  assert.equal(created.status, 201);
  const id = created.body.data[0].id;
  assert.equal(created.body.data[0].isDefault, true);
  assert.equal((await call('PUT', `/api/v1/account/addresses/${id}`, { ...addr, line1: '2 ถนนใหม่' })).body.data[0].line1, '2 ถนนใหม่');
  assert.equal((await call('DELETE', `/api/v1/account/addresses/${id}`)).body.data.length, 0);
  // เปลี่ยนรหัสผ่าน: cookie ใหม่ใช้ได้, cookie เก่า (token_version เดิม) ใช้ไม่ได้
  const stale = client();
  await stale('POST', '/api/v1/auth/login', { email, password: 'Sneaker2026' });
  assert.equal((await call('PUT', '/api/v1/account/password', { currentPassword: 'Sneaker2026', newPassword: 'Fresh2026x' })).status, 200);
  assert.equal((await call('GET', '/api/v1/account')).status, 200);
  assert.equal((await stale('GET', '/api/v1/account')).status, 401);
});

test('ลืมรหัสผ่าน: ตอบเหมือนกันทุกอีเมล, ลิงก์ใช้ได้ครั้งเดียว', async () => {
  const call = client();
  const a = await call('POST', '/api/v1/auth/forgot-password', { email });
  const b = await call('POST', '/api/v1/auth/forgot-password', { email: 'ghost@example.test' });
  assert.equal(a.status, 200);
  assert.deepEqual(a.body.data, b.body.data);
  // ดึง token ผ่าน service โดยตรง (ลิงก์จริงถูกพิมพ์ใน console ของ server)
  const db = require('../../server/config/database');
  const { createAuthService } = require('../../server/services/auth.service');
  const auth = createAuthService({ db, password: require('../../server/utils/password'), token: require('../../server/utils/token'), timezone: require('../../server/config/env').db.timezone });
  const { token } = await auth.requestPasswordReset({ email });
  assert.equal((await call('POST', '/api/v1/auth/reset-password', { token, password: 'Reset2026x' })).status, 200);
  assert.equal((await call('POST', '/api/v1/auth/reset-password', { token, password: 'Reset2026y' })).status, 400);
  assert.equal((await client()('POST', '/api/v1/auth/login', { email, password: 'Reset2026x' })).status, 200);
});

test('หน้าสมาชิกเสิร์ฟได้: /login /register /forgot-password /reset-password /account', async () => {
  for (const path of ['/login', '/register', '/forgot-password', '/reset-password', '/account']) {
    const res = await fetch(`${base}${path}`);
    assert.equal(res.status, 200, path);
    assert.match(await res.text(), /editorial\/store\.css/, path);
  }
});
