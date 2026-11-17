'use strict';

/**
 * tests/helpers.js — ตัวช่วยสำหรับ unit / integration tests
 * ตั้งค่า env ขั้นต่ำก่อนโหลด server/config/env.js (ค่าใน .env จริงมีลำดับความสำคัญสูงกว่า ถ้ามี)
 */

process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.LOG_REQUESTS = 'false';
if (!process.env.JWT_SECRET) process.env.JWT_SECRET = 'unit-test-jwt-key-0123456789abcdefghijklmnopqrstuv';

function hasModule(name) {
  try {
    require.resolve(name);
    return true;
  } catch {
    return false;
  }
}

function mockReq({
  method = 'GET', path = '/api/v1/test', headers = {}, cookies = {}, body, query = {}, params = {}, ip = '127.0.0.1',
} = {}) {
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    method, path, originalUrl: path, url: path, headers: lower, cookies, body, query, params, ip,
    get: (name) => lower[name.toLowerCase()],
    accepts: () => false,
  };
}

function mockRes() {
  const listeners = {};
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    headersSent: false,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; this.headersSent = true; return this; },
    send(body) { this.body = body; this.headersSent = true; return this; },
    end() { this.headersSent = true; return this; },
    type() { return this; },
    set(key, value) { this.headers[key.toLowerCase()] = value; return this; },
    get(key) { return this.headers[key.toLowerCase()]; },
    on(event, fn) { (listeners[event] ||= []).push(fn); return this; },
    emit(event) { (listeners[event] || []).forEach((fn) => fn()); },
  };
}

/** รัน middleware แล้วคืนค่าที่ถูกส่งให้ next() (undefined = ผ่าน) */
function runMiddleware(middleware, req, res) {
  return new Promise((resolve, reject) => {
    try {
      const out = middleware(req, res, (err) => resolve(err));
      if (out && typeof out.then === 'function') out.catch(reject);
    } catch (error) {
      reject(error);
    }
  });
}

module.exports = { hasModule, mockReq, mockRes, runMiddleware };
