'use strict';

const { mockReq, mockRes, runMiddleware } = require('../helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

const AppError = require('../../server/utils/AppError');
const asyncHandler = require('../../server/utils/asyncHandler');
const { ok, created, paginationMeta } = require('../../server/utils/response');
const { errorHandler, apiNotFound, normalizeError } = require('../../server/middleware/errorHandler');
const createOriginGuard = require('../../server/middleware/originGuard');
const { createRateLimiter } = require('../../server/middleware/rateLimit');
const validate = require('../../server/middleware/validate');
const requestContext = require('../../server/middleware/requestContext');
const { v } = require('../../server/utils/validator');

// ---------------------------------------------------------------- errorHandler
test('normalizeError maps known error types to safe HTTP errors', () => {
  const cases = [
    [{ type: 'entity.parse.failed' }, 400, 'INVALID_JSON'],
    [{ type: 'entity.too.large' }, 413, 'PAYLOAD_TOO_LARGE'],
    [{ name: 'MulterError', code: 'LIMIT_FILE_SIZE' }, 413, 'FILE_TOO_LARGE'],
    [{ name: 'MulterError', code: 'LIMIT_UNEXPECTED_FILE' }, 400, 'UPLOAD_INVALID'],
    [{ code: 'ER_DUP_ENTRY' }, 409, 'DUPLICATE_ENTRY'],
    [{ code: 'ER_NO_REFERENCED_ROW_2' }, 400, 'INVALID_REFERENCE'],
    [{ code: 'ER_ROW_IS_REFERENCED_2' }, 409, 'IN_USE'],
    [{ code: 'ER_CHECK_CONSTRAINT_VIOLATED' }, 400, 'CONSTRAINT_VIOLATION'],
    [{ code: 'ER_CONSTRAINT_FAILED' }, 400, 'CONSTRAINT_VIOLATION'],
    [{ code: 'ER_DATA_TOO_LONG' }, 400, 'DATA_TOO_LONG'],
    [{ code: 'ER_LOCK_DEADLOCK' }, 503, 'BUSY'],
    [{ code: 'ECONNREFUSED' }, 503, 'DB_UNAVAILABLE'],
    [{ code: 'ER_ACCESS_DENIED_ERROR' }, 503, 'DB_UNAVAILABLE'],
    [new Error('boom'), 500, 'INTERNAL_ERROR'],
  ];
  for (const [input, status, code] of cases) {
    const e = normalizeError(input);
    assert.equal(e.statusCode, status, JSON.stringify(input));
    assert.equal(e.code, code, JSON.stringify(input));
  }
  const appErr = AppError.conflict('x');
  assert.equal(normalizeError(appErr), appErr);
});

test('errorHandler: 500 hides internals, keeps requestId, never sends stack or SQL', () => {
  const res = mockRes();
  const req = { ...mockReq(), id: 'req-12345678' };
  const err = Object.assign(new Error("SELECT * FROM users WHERE x = 'secret'"), { sqlMessage: 'secret sql' });
  const originalError = console.error;
  console.error = () => {};
  try { errorHandler(err, req, res, () => {}); } finally { console.error = originalError; }
  assert.equal(res.statusCode, 500);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, 'INTERNAL_ERROR');
  assert.equal(res.body.error.requestId, 'req-12345678');
  assert.doesNotMatch(res.body.error.message, /SELECT|secret/);
  assert.equal(JSON.stringify(res.body).includes('stack'), false);
});

test('errorHandler: AppError with details → status + details (validation)', () => {
  const res = mockRes();
  errorHandler(AppError.validation([{ field: 'email', message: 'x' }]), mockReq(), res, () => {});
  assert.equal(res.statusCode, 422);
  assert.deepEqual(res.body.error.details, [{ field: 'email', message: 'x' }]);
});

test('errorHandler delegates to Express when headers were already sent', () => {
  const res = mockRes();
  res.headersSent = true;
  let forwarded = null;
  errorHandler(AppError.badRequest(), mockReq(), res, (e) => { forwarded = e; });
  assert.ok(forwarded instanceof AppError);
});

test('apiNotFound → 404 ROUTE_NOT_FOUND', async () => {
  const err = await runMiddleware(apiNotFound, mockReq({ path: '/api/v1/nope?x=1' }), mockRes());
  assert.equal(err.statusCode, 404);
  assert.equal(err.code, 'ROUTE_NOT_FOUND');
  assert.match(err.message, /\/api\/v1\/nope$/);
});

// ---------------------------------------------------------------- originGuard (CSRF)
test('originGuard allows safe methods and same-origin writes, rejects foreign origins', async () => {
  const guard = createOriginGuard(['http://localhost:3000']);
  const run = (opts) => runMiddleware(guard, mockReq(opts), mockRes());
  assert.equal(await run({ method: 'GET', headers: { origin: 'https://evil.example' } }), undefined);
  assert.equal(await run({ method: 'POST', headers: { origin: 'http://localhost:3000' } }), undefined);
  assert.equal(await run({ method: 'POST' }), undefined, 'non-browser client without Origin/Referer');
  assert.equal(await run({ method: 'DELETE', headers: { referer: 'http://localhost:3000/account' } }), undefined);
  for (const headers of [{ origin: 'https://evil.example' }, { origin: 'null' }, { referer: 'https://evil.example/x' }, { referer: 'not a url' }]) {
    const err = await run({ method: 'POST', headers });
    assert.equal(err && err.code, 'ORIGIN_REJECTED', JSON.stringify(headers));
    assert.equal(err.statusCode, 403);
  }
});

// ---------------------------------------------------------------- rateLimit
test('rate limiter blocks after max requests and sets Retry-After', async () => {
  const limiter = createRateLimiter({ name: 't1', windowMs: 60_000, max: 2 });
  try {
    const req = mockReq({ ip: '10.0.0.1' });
    assert.equal(await runMiddleware(limiter, req, mockRes()), undefined);
    const res2 = mockRes();
    assert.equal(await runMiddleware(limiter, req, res2), undefined);
    assert.equal(res2.headers['ratelimit-remaining'], '0');
    const res3 = mockRes();
    const err = await runMiddleware(limiter, req, res3);
    assert.equal(err.statusCode, 429);
    assert.ok(Number(res3.headers['retry-after']) > 0);
    assert.equal(await runMiddleware(limiter, mockReq({ ip: '10.0.0.2' }), mockRes()), undefined, 'other IP unaffected');
    limiter.reset();
    assert.equal(await runMiddleware(limiter, req, mockRes()), undefined, 'reset clears counters');
  } finally { limiter.stop(); }
});

test('rate limiter with skipSuccessfulRequests only counts failures (login brute force)', async () => {
  const limiter = createRateLimiter({ name: 't2', windowMs: 60_000, max: 2, skipSuccessfulRequests: true });
  try {
    const req = mockReq({ ip: '10.0.0.3' });
    for (let i = 0; i < 5; i += 1) {
      const res = mockRes();
      assert.equal(await runMiddleware(limiter, req, res), undefined, `success #${i + 1}`);
      res.statusCode = 200; res.emit('finish');
    }
    for (let i = 0; i < 2; i += 1) {
      const res = mockRes();
      assert.equal(await runMiddleware(limiter, req, res), undefined);
      res.statusCode = 401; res.emit('finish');
    }
    const err = await runMiddleware(limiter, req, mockRes());
    assert.equal(err && err.statusCode, 429);
  } finally { limiter.stop(); }
});

// ---------------------------------------------------------------- validate
test('validate middleware puts cleaned values in req.valid and rejects bad input with 422', async () => {
  const mw = validate({
    params: { id: v.id().required() },
    query: { page: v.int().min(1).default(1) },
    body: { email: v.email().required() },
  });
  const req = mockReq({ params: { id: '7' }, query: {}, body: { email: 'X@Y.COM', role: 'admin' } });
  assert.equal(await runMiddleware(mw, req, mockRes()), undefined);
  assert.deepEqual(req.valid, { params: { id: 7 }, query: { page: 1 }, body: { email: 'x@y.com' } });

  const bad = await runMiddleware(mw, mockReq({ params: { id: 'abc' }, body: {} }), mockRes());
  assert.equal(bad.statusCode, 422);
  assert.deepEqual(bad.details.map((d) => `${d.location}.${d.field}`).sort(), ['body.email', 'params.id']);
});

// ---------------------------------------------------------------- requestContext
test('requestContext assigns a request id and only trusts well-formed incoming ids', async () => {
  const mw = requestContext({ logRequests: false });
  const req1 = mockReq(); const res1 = mockRes();
  await runMiddleware(mw, req1, res1);
  assert.match(req1.id, /^[0-9a-f-]{36}$/);
  assert.equal(res1.headers['x-request-id'], req1.id);

  const req2 = mockReq({ headers: { 'x-request-id': 'client-trace-0001' } });
  await runMiddleware(mw, req2, mockRes());
  assert.equal(req2.id, 'client-trace-0001');

  const req3 = mockReq({ headers: { 'x-request-id': '<script>alert(1)</script>' } });
  await runMiddleware(mw, req3, mockRes());
  assert.notEqual(req3.id, '<script>alert(1)</script>');
});

// ---------------------------------------------------------------- utils
test('asyncHandler forwards rejected promises to next()', async () => {
  const handler = asyncHandler(async () => { throw AppError.notFound(); });
  const err = await runMiddleware(handler, mockReq(), mockRes());
  assert.equal(err.statusCode, 404);
});

test('response helpers produce the standard envelope', () => {
  const r1 = mockRes(); ok(r1, { a: 1 }, { page: 1 });
  assert.deepEqual([r1.statusCode, r1.body], [200, { success: true, data: { a: 1 }, meta: { page: 1 } }]);
  const r2 = mockRes(); created(r2, { id: 9 });
  assert.deepEqual([r2.statusCode, r2.body], [201, { success: true, data: { id: 9 } }]);
  assert.deepEqual(paginationMeta({ page: 2, limit: 12, total: 25 }), { page: 2, limit: 12, total: 25, totalPages: 3 });
  assert.equal(paginationMeta({ page: 1, limit: 12, total: 0 }).totalPages, 1);
});
