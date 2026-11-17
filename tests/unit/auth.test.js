'use strict';

/**
 * tests/unit/auth.test.js — JWT + auth middleware (ไม่ต้องใช้ฐานข้อมูล)
 * ต้องมี jsonwebtoken และ mysql2 (npm install) — ถ้ายังไม่ติดตั้งจะ skip พร้อมเหตุผล
 */

const { hasModule, mockReq, mockRes, runMiddleware } = require('../helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

const skip = hasModule('jsonwebtoken') && hasModule('mysql2') ? false : 'ต้องรัน npm install ก่อน (jsonwebtoken, mysql2)';

function load() {
  return {
    jwt: require('jsonwebtoken'),
    config: require('../../server/config/env'),
    token: require('../../server/utils/token'),
    auth: require('../../server/middleware/auth'),
  };
}

const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');

test('access token round-trip carries sub, role and token_version', { skip }, () => {
  const { token } = load();
  const t = token.signAccessToken({ id: 5, role: 'member', token_version: 2 });
  const p = token.verifyAccessToken(t);
  assert.deepEqual([p.sub, p.role, p.tv, p.iss, p.aud], ['5', 'member', 2, 'dexsin-sneaker', 'dexsin-web']);
  assert.ok(p.exp > p.iat);
});

test('rejects alg=none, foreign secret, wrong audience and expired tokens', { skip }, () => {
  const { jwt, config, token } = load();
  const now = Math.floor(Date.now() / 1000);
  const claims = { sub: '1', role: 'admin', tv: 0, iss: 'dexsin-sneaker', aud: 'dexsin-web', iat: now };
  const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.`;
  assert.throws(() => token.verifyAccessToken(none));
  assert.throws(() => token.verifyAccessToken(jwt.sign(claims, 'another-secret-another-secret-123456')));
  assert.throws(() => token.verifyAccessToken(jwt.sign({ ...claims, aud: 'other-app' }, config.auth.jwtSecret)));
  assert.throws(() => token.verifyAccessToken(jwt.sign({ ...claims, exp: now - 60 }, config.auth.jwtSecret)), { name: 'TokenExpiredError' });
  const valid = token.signAccessToken({ id: 1, role: 'member', token_version: 0 });
  const [h, , s] = valid.split('.');
  assert.throws(() => token.verifyAccessToken(`${h}.${b64({ ...claims, role: 'admin' })}.${s}`), 'tampered payload');
});

test('requireAuth: 401 without token / with invalid token, SESSION_EXPIRED when expired (no DB needed)', { skip }, async () => {
  const { jwt, config, auth } = load();
  const cookieName = config.auth.cookieName;

  let err = await runMiddleware(auth.requireAuth, mockReq(), mockRes());
  assert.deepEqual([err.statusCode, err.code], [401, 'AUTH_REQUIRED']);

  err = await runMiddleware(auth.requireAuth, mockReq({ cookies: { [cookieName]: 'not.a.jwt' } }), mockRes());
  assert.deepEqual([err.statusCode, err.code], [401, 'AUTH_REQUIRED']);

  err = await runMiddleware(auth.requireAuth, mockReq({ headers: { authorization: 'Bearer garbage' } }), mockRes());
  assert.equal(err.statusCode, 401);

  const expired = jwt.sign(
    { role: 'member', tv: 0, exp: Math.floor(Date.now() / 1000) - 5 },
    config.auth.jwtSecret,
    { subject: '2', issuer: 'dexsin-sneaker', audience: 'dexsin-web' },
  );
  err = await runMiddleware(auth.requireAuth, mockReq({ cookies: { [cookieName]: expired } }), mockRes());
  assert.deepEqual([err.statusCode, err.code], [401, 'SESSION_EXPIRED']);
});

test('optionalAuth sets req.user = null for guests and never blocks', { skip }, async () => {
  const { auth } = load();
  const req = mockReq();
  assert.equal(await runMiddleware(auth.optionalAuth, req, mockRes()), undefined);
  assert.equal(req.user, null);
});

test('requireRole / requireAdmin', { skip }, async () => {
  const { auth } = load();
  const guard = auth.requireRole('admin');
  const asUser = (user) => Object.assign(mockReq(), { user });
  assert.equal((await runMiddleware(guard, asUser(null), mockRes())).statusCode, 401);
  assert.deepEqual(
    (({ statusCode, code }) => [statusCode, code])(await runMiddleware(guard, asUser({ id: 2, role: 'member' }), mockRes())),
    [403, 'FORBIDDEN'],
  );
  assert.equal(await runMiddleware(guard, asUser({ id: 1, role: 'admin' }), mockRes()), undefined);
  assert.ok(Array.isArray(auth.requireAdmin) && auth.requireAdmin[0] === auth.requireAuth);
});

test('auth cookie is httpOnly + SameSite=Lax; logout clears with same options', { skip }, () => {
  const { config, token } = load();
  const opts = token.authCookieOptions();
  assert.deepEqual(
    [opts.httpOnly, opts.sameSite, opts.path, opts.maxAge, opts.secure],
    [true, 'lax', '/', config.auth.jwtMaxAgeMs, config.auth.cookieSecure],
  );
  const res = mockRes();
  let cleared = null;
  res.clearCookie = (name, o) => { cleared = { name, o }; };
  token.clearAuthCookie(res);
  assert.equal(cleared.name, config.auth.cookieName);
  assert.equal(cleared.o.httpOnly, true);
  assert.equal(cleared.o.maxAge, undefined);
});

test('random reset tokens are unique and only their SHA-256 is stored', { skip }, () => {
  const { token } = load();
  const a = token.generateRandomToken(); const b = token.generateRandomToken();
  assert.notEqual(a, b);
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.match(token.sha256(a), /^[0-9a-f]{64}$/);
  assert.equal(token.sha256(a), token.sha256(a));
});
