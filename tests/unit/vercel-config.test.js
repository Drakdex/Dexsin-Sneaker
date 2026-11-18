'use strict';

/**
 * tests/unit/vercel-config.test.js — ขั้น V3 ขึ้น Vercel
 *   vercel.json: header ความปลอดภัยตรงกับ helmet ของ server (หน้าใน public/ ส่งจาก CDN ไม่ผ่าน Express) · cleanUrls · cron
 *   index.js: Vercel ตรวจเจอ (import express + export app) · ไม่ listen เอง
 *   cron: ต้องมี Bearer CRON_SECRET ถูกต้อง — ไม่มี/ผิด → 401 · ถูก → รันงานประจำ
 *   env บน Vercel: APP_URL / origin ของ preview / trust proxy / ที่เก็บไฟล์ blob
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { hasModule } = require('../helpers');

const ROOT = path.resolve(__dirname, '../..');
const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));

describe('vercel.json', () => {
  test('header ความปลอดภัยตรงกับ helmet จริง (ถ้าล้ม: npm run vercel:config)', () => {
    const { readSecurityHeaders, buildConfig } = require('../../scripts/vercel-config');
    assert.deepEqual(vercel, buildConfig(readSecurityHeaders()));
  });
  test('ครอบทุกหน้า · CSP ไม่มี unsafe-inline/eval · ห้ามฝังใน iframe · HSTS · cleanUrls · cron วันละครั้ง', () => {
    const h = Object.fromEntries(vercel.headers[0].headers.map((x) => [x.key, x.value]));
    assert.equal(vercel.headers[0].source, '/(.*)');
    assert.match(h['content-security-policy'], /script-src 'self'/);
    assert.doesNotMatch(h['content-security-policy'], /unsafe-(inline|eval)/);
    assert.match(h['content-security-policy'], /frame-ancestors 'none'/);
    assert.match(h['strict-transport-security'], /max-age=\d{7,}/);
    assert.equal(h['x-content-type-options'], 'nosniff');
    assert.equal(vercel.cleanUrls, true);
    assert.deepEqual(vercel.crons, [{ path: '/api/v1/internal/cron/daily', schedule: '0 19 * * *' }]);
    assert.match(vercel.crons[0].schedule, /^\d+ \d+ \* \* \*$/, 'Hobby: ตั้งได้วันละครั้งเท่านั้น');
  });
  test('index.js: import express + export app (ไม่ listen) · .vercelignore ไม่ส่ง .env / uploads', () => {
    const src = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
    assert.match(src, /require\('express'\)/);
    assert.match(src, /module\.exports = require\('\.\/server\/app'\)/);
    assert.doesNotMatch(src, /\.listen\(/);
    const ignore = fs.readFileSync(path.join(ROOT, '.vercelignore'), 'utf8').split(/\r?\n/);
    for (const p of ['.env', '.env.*', 'uploads/', 'storage/']) assert.ok(ignore.includes(p), p);
  });
});

describe('cron: /api/v1/internal/cron/daily', { skip: !hasModule('express') }, () => {
  const express = require('express');
  const { createCronRouter, bearerMatches } = require('../../server/routes/cron.routes');
  const { errorHandler } = require('../../server/middleware/errorHandler');

  test('bearerMatches: ต้องตรงทั้งหมด · ไม่ได้ตั้ง secret = ปิด', () => {
    assert.equal(bearerMatches('Bearer s3cret', 's3cret'), true);
    assert.equal(bearerMatches('Bearer s3cre', 's3cret'), false);
    assert.equal(bearerMatches('s3cret', 's3cret'), false);
    assert.equal(bearerMatches(undefined, 's3cret'), false);
    assert.equal(bearerMatches('Bearer ', ''), false);
  });

  test('ไม่มี / ผิด → 401 (ไม่รันงาน) · ถูก → รันงานประจำแล้วตอบผล', async () => {
    let runs = 0;
    const app = express();
    app.use('/api/v1', createCronRouter({ secret: 'cron-secret-xyz', run: async () => { runs += 1; return { orders: 2, bookings: 1, members: 0, points: 0, errors: [] }; } }));
    app.use(errorHandler);
    const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
    const url = `http://127.0.0.1:${server.address().port}/api/v1/internal/cron/daily`;
    try {
      assert.equal((await fetch(url)).status, 401);
      assert.equal((await fetch(url, { headers: { Authorization: 'Bearer wrong' } })).status, 401);
      assert.equal(runs, 0);
      const r = await fetch(url, { headers: { Authorization: 'Bearer cron-secret-xyz' } });
      assert.equal(r.status, 200);
      const body = await r.json();
      assert.deepEqual([body.data.orders, body.data.bookings, runs], [2, 1, 1]);
    } finally { server.close(); }
  });
});

describe('originGuard sameHost (โดเมน *.vercel.app หลายชื่อ)', () => {
  const createOriginGuard = require('../../server/middleware/originGuard');
  const call = (guard, origin, host) => new Promise((resolve) => guard({ method: 'POST', get: (h) => ({ origin, host })[h] }, {}, (e) => resolve(e ? e.code : 'ok')));
  test('ตรงกับ Host ของคำขอ → ผ่าน · เว็บอื่น → ORIGIN_REJECTED · ปิด sameHost = แบบเดิม', async () => {
    const g = createOriginGuard(['https://a.vercel.app'], { sameHost: true });
    assert.equal(await call(g, 'https://dexsin-sneaker.vercel.app', 'dexsin-sneaker.vercel.app'), 'ok');
    assert.equal(await call(g, 'https://evil.example', 'dexsin-sneaker.vercel.app'), 'ORIGIN_REJECTED');
    assert.equal(await call(g, 'http://dexsin-sneaker.vercel.app', 'dexsin-sneaker.vercel.app'), 'ORIGIN_REJECTED', 'ต้องเป็น https');
    assert.equal(await call(createOriginGuard(['https://a.vercel.app']), 'https://b.vercel.app', 'b.vercel.app'), 'ORIGIN_REJECTED');
  });
});

describe('ค่าตั้งเมื่อรันบน Vercel', () => {
  const run = (extra) => {
    const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DX_ENV_FILE: 'none', JWT_SECRET: 'x'.repeat(48), ...extra };
    const r = spawnSync(process.execPath, ['-e',
      "const c=require('./server/config/env');process.stdout.write(JSON.stringify({url:c.app.url,origins:c.app.allowedOrigins,trust:c.app.trustProxy,storage:c.upload.storage,img:c.upload.maxFileSizeBytes,audio:c.upload.maxAudioBytes}))"],
    { cwd: ROOT, env, encoding: 'utf8' });
    if (r.status !== 0) return { error: r.stderr };
    return JSON.parse(r.stdout);
  };

  test('Vercel: APP_URL = โดเมน production · origin ของ preview ผ่าน · trust proxy · blob · ไฟล์ 4 MB', () => {
    const c = run({ VERCEL: '1', VERCEL_PROJECT_PRODUCTION_URL: 'dexsin.vercel.app', VERCEL_URL: 'dexsin-abc123.vercel.app', VERCEL_BRANCH_URL: 'dexsin-git-main.vercel.app', BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_x_y' });
    assert.equal(c.url, 'https://dexsin.vercel.app');
    for (const o of ['https://dexsin.vercel.app', 'https://dexsin-abc123.vercel.app', 'https://dexsin-git-main.vercel.app']) assert.ok(c.origins.includes(o), o);
    assert.deepEqual([c.trust, c.storage, c.img, c.audio], [true, 'blob', 4 * 1024 * 1024, 4 * 1024 * 1024]);
  });

  test('Vercel แต่ไม่มี token ของ Blob → หยุดพร้อมบอกวิธีแก้ (ไม่ปล่อยให้ไฟล์หายเงียบ ๆ)', () => {
    const c = run({ VERCEL: '1', VERCEL_PROJECT_PRODUCTION_URL: 'dexsin.vercel.app' });
    assert.match(c.error || '', /BLOB_READ_WRITE_TOKEN/);
  });

  test('บนเครื่อง (ไม่มี VERCEL): ค่าเดิมทุกอย่าง', () => {
    const c = run({});
    assert.deepEqual([c.url, c.trust, c.storage, c.img, c.audio], ['http://localhost:3000', false, 'local', 5 * 1024 * 1024, 15 * 1024 * 1024]);
  });
});
