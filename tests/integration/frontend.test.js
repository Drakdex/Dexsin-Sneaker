'use strict';

/**
 * tests/integration/frontend.test.js — Express เสิร์ฟหน้าเว็บ Phase 3 ได้จริง
 *   npm run test:integration
 */

require('../helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

let server;
let base;

before(async () => {
  const { startServer } = require('../../server/bootstrap');
  server = await startServer({ port: 0, host: '127.0.0.1', quiet: true });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  const { stopServer } = require('../../server/bootstrap');
  await stopServer(server);
});

test('/design-system → 200 HTML with strict CSP (no unsafe-inline scripts)', async () => {
  const res = await fetch(`${base}/design-system`);
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const csp = res.headers.get('content-security-policy');
  assert.match(csp, /script-src 'self'/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
  assert.match(csp, /style-src 'self' https:\/\/fonts\.googleapis\.com/);
  assert.match(html, /<title>Design System v2 — Dexsin Sneaker<\/title>/);
  const legacy = await fetch(`${base}/design-system-legacy`);
  assert.equal(legacy.status, 200);
  assert.match(await legacy.text(), /Phase 3/);
});

test('CSS, JS modules and brand images are served with correct types', async () => {
  const cases = [
    ['/assets/css/tokens.css', /text\/css/],
    ['/assets/css/components.css', /text\/css/],
    ['/assets/js/core/api.js', /javascript/],
    ['/assets/js/pages/design-system.js', /javascript/],
    ['/assets/images/brand/logo-light.webp', /image\/webp/],
    ['/assets/images/brand/favicon-32.png', /image\/png/],
  ];
  for (const [path, type] of cases) {
    const res = await fetch(`${base}${path}`);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get('content-type'), type, path);
    await res.arrayBuffer();
  }
});

test('unknown page → 404 with the designed 404.html; unknown API stays JSON', async () => {
  const page = await fetch(`${base}/no-such-page`, { headers: { Accept: 'text/html' } });
  assert.equal(page.status, 404);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(await page.text(), /ไม่พบหน้าที่คุณต้องการ/);

  const apiRes = await fetch(`${base}/api/v1/no-such-endpoint`, { headers: { Accept: 'text/html' } });
  assert.equal(apiRes.status, 404);
  assert.equal((await apiRes.json()).error.code, 'ROUTE_NOT_FOUND');
});

test('/ serves the cinematic intro and /home the temporary homepage', async () => {
  const intro = await fetch(`${base}/`);
  assert.equal(intro.status, 200);
  const introHtml = await intro.text();
  assert.match(introHtml, /ENTER EXPERIENCE/);
  assert.match(introHtml, /\/assets\/js\/pages\/intro\.js/);
  const home = await fetch(`${base}/home`);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /<title>Dexsin Sneaker — หน้าแรก<\/title>/);
  const mark = await fetch(`${base}/assets/images/brand/mark-shoe.png`);
  assert.equal(mark.status, 200, 'layered shoe mask image');
  await mark.arrayBuffer();
});

test('the health widget endpoint used by /design-system answers', async () => {
  const res = await fetch(`${base}/api/v1/health`);
  const body = await res.json();
  assert.ok([200, 503].includes(res.status));
  assert.ok(body.data && body.data.database);
});
