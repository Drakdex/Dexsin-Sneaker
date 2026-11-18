'use strict';

/**
 * tests/unit/file-store.test.js — ที่เก็บไฟล์อัปโหลด (ขั้น V2 ขึ้น Vercel)
 *   local: ดิสก์ (XAMPP) · blob: Vercel Blob store แบบ private (SDK ปลอม — ไม่เรียกเครือข่าย)
 *   /uploads/* จาก Blob: ส่งเฉพาะชั้น public · สลิป (private) เปิดไม่ได้ · traversal → 404 · ส่งต่อ Range
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createLocalStore, createBlobStore, checkRel } = require('../../server/services/file-store');
const { hasModule } = require('../helpers');

const read = async (stream) => { const chunks = []; for await (const c of stream) chunks.push(Buffer.from(c)); return Buffer.concat(chunks); };

/** SDK ปลอมของ @vercel/blob — เก็บใน Map · get() คืนรูปแบบเดียวกับ SDK จริง (statusCode, stream, headers, blob) */
function fakeBlobSdk() {
  const files = new Map();
  const calls = [];
  return {
    files, calls,
    async put(pathname, body, opts) {
      calls.push(['put', pathname, opts]);
      if (files.has(pathname) && !opts.allowOverwrite) throw new Error('This blob already exists');
      files.set(pathname, { body: Buffer.from(body), contentType: opts.contentType });
      return { pathname, url: `https://store.private.blob.vercel-storage.com/${pathname}` };
    },
    async del(pathname, opts) { calls.push(['del', pathname, opts]); files.delete(pathname); },
    async get(pathname, opts) {
      calls.push(['get', pathname, opts]);
      const f = files.get(pathname);
      if (!f) return null;
      const range = opts.headers && opts.headers.range;
      let body = f.body; let status = 200; const h = new Headers({ 'accept-ranges': 'bytes' });
      if (range) {
        const [, a, b] = /^bytes=(\d*)-(\d*)$/.exec(range);
        const start = Number(a || 0); const end = b ? Number(b) : f.body.length - 1;
        body = f.body.subarray(start, end + 1); status = 206;
        h.set('content-range', `bytes ${start}-${end}/${f.body.length}`); h.set('content-length', String(body.length));
      }
      return { statusCode: status, stream: new Blob([body]).stream(), headers: h, blob: { contentType: f.contentType, size: f.body.length, pathname } };
    },
  };
}

describe('file-store: ตรวจ path', () => {
  test('รับเฉพาะ path ที่ระบบสร้าง · ปฏิเสธ traversal / absolute / backslash / visibility แปลก', () => {
    assert.equal(checkRel('product/2026/11/0b1c-9f.webp', 'public'), 'product/2026/11/0b1c-9f.webp');
    for (const bad of ['../x.png', 'product/../../etc/passwd', '/etc/passwd', 'a\\b.png', 'product//x.png', 'product/./x.png', '', 'ก/x.png']) {
      assert.throws(() => checkRel(bad, 'public'), (e) => e.code === 'INVALID_FILE_PATH', bad);
    }
    assert.throws(() => checkRel('a/b.png', 'secret'), (e) => e.code === 'INVALID_VISIBILITY');
  });
});

describe('file-store: local (ดิสก์ — XAMPP)', () => {
  test('เขียน → เปิด → ลบ · ชื่อซ้ำ error · public/private แยกโฟลเดอร์', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-fs-'));
    const store = createLocalStore({ publicDir: path.join(root, 'uploads'), privateDir: path.join(root, 'private') });
    await store.write('product/2026/11/a.png', Buffer.from('PNGDATA'), { visibility: 'public' });
    await store.write('payment_slip/2026/11/s.png', Buffer.from('SLIP'), { visibility: 'private' });
    assert.ok(fs.existsSync(path.join(root, 'uploads/product/2026/11/a.png')));
    assert.ok(fs.existsSync(path.join(root, 'private/payment_slip/2026/11/s.png')));
    await assert.rejects(store.write('product/2026/11/a.png', Buffer.from('x')), (e) => e.code === 'EEXIST');
    const f = await store.open('product/2026/11/a.png', 'public');
    assert.deepEqual([f.contentType, f.size, (await read(f.stream)).toString()], ['image/png', 7, 'PNGDATA']);
    assert.equal(await store.open('payment_slip/2026/11/s.png', 'public'), null, 'สลิปไม่อยู่ชั้น public');
    assert.equal(await store.remove('product/2026/11/a.png'), true);
    assert.equal(await store.remove('product/2026/11/a.png'), false);
    assert.equal(await store.open('product/2026/11/a.png'), null);
  });
});

describe('file-store: Vercel Blob (store แบบ private)', () => {
  test('key = <visibility>/<path> · access private · ไม่สุ่มชื่อซ้ำ/ไม่เขียนทับ · ใช้ token ที่ตั้ง', async () => {
    const sdk = fakeBlobSdk();
    const store = createBlobStore({ token: 'vercel_blob_rw_test', sdk });
    await store.write('product/2026/11/a.webp', Buffer.from('IMG'), { visibility: 'public', contentType: 'image/webp' });
    const [, key, opts] = sdk.calls[0];
    assert.equal(key, 'public/product/2026/11/a.webp');
    assert.deepEqual([opts.access, opts.addRandomSuffix, opts.allowOverwrite, opts.token, opts.contentType], ['private', false, false, 'vercel_blob_rw_test', 'image/webp']);
    await assert.rejects(store.write('product/2026/11/a.webp', Buffer.from('X'), { visibility: 'public' }));
    await store.write('payment_slip/2026/11/s.png', Buffer.from('SLIP'), { visibility: 'private' });
    assert.ok(sdk.files.has('private/payment_slip/2026/11/s.png'));

    const f = await store.open('product/2026/11/a.webp', 'public');
    assert.deepEqual([f.status, f.contentType, f.size, (await read(f.stream)).toString()], [200, 'image/webp', 3, 'IMG']);
    assert.equal(await store.open('payment_slip/2026/11/s.png', 'public'), null, 'สลิปเปิดจากชั้น public ไม่ได้');
    assert.equal((await read((await store.open('payment_slip/2026/11/s.png', 'private')).stream)).toString(), 'SLIP');

    await store.remove('product/2026/11/a.webp', 'public');
    assert.equal(await store.open('product/2026/11/a.webp', 'public'), null);
    await assert.rejects(store.open('../private/payment_slip/2026/11/s.png', 'public'), (e) => e.code === 'INVALID_FILE_PATH');
  });

  test('Range: SDK จริงคืน statusCode 200 + content-range → ถือเป็น 206 (พบกับ Blob store จริง)', async () => {
    const sdk = fakeBlobSdk();
    const realGet = sdk.get;
    sdk.get = async (p, o) => { const r = await realGet(p, o); if (r && r.statusCode === 206) r.statusCode = 200; return r; };
    const store = createBlobStore({ token: 't', sdk });
    await store.write('page/2026/11/m.mp3', Buffer.from('0123456789'), { visibility: 'public', contentType: 'audio/mpeg' });
    const f = await store.open('page/2026/11/m.mp3', 'public', { range: 'bytes=2-5' });
    assert.deepEqual([f.status, f.headers['content-range'], (await read(f.stream)).toString()], [206, 'bytes 2-5/10', '2345']);
    const full = await store.open('page/2026/11/m.mp3', 'public');
    assert.equal(full.status, 200);
  });

  test('Range (เพลง Intro บน Safari) → 206 + Content-Range', async () => {
    const sdk = fakeBlobSdk();
    const store = createBlobStore({ token: 't', sdk });
    await store.write('page/2026/11/m.mp3', Buffer.from('0123456789'), { visibility: 'public', contentType: 'audio/mpeg' });
    const f = await store.open('page/2026/11/m.mp3', 'public', { range: 'bytes=2-5' });
    assert.deepEqual([f.status, f.headers['content-range'], (await read(f.stream)).toString()], [206, 'bytes 2-5/10', '2345']);
  });

  test('ไม่มี token → error ชัดเจน', () => {
    assert.throws(() => createBlobStore({ token: '' }), (e) => e.code === 'BLOB_TOKEN_MISSING');
  });

  test('SDK จริงมีฟังก์ชันที่ใช้ (put / del / get)', () => {
    const b = require('@vercel/blob');
    for (const fn of ['put', 'del', 'get']) assert.equal(typeof b[fn], 'function', fn);
  });
});

describe('/uploads/* จาก Blob (serve-uploads)', { skip: !hasModule('express') }, () => {
  const express = require('express');
  const serveUploads = require('../../server/middleware/serve-uploads');
  async function app(store) {
    const a = express();
    a.use('/uploads', serveUploads({ store, headers: { 'X-Content-Type-Options': 'nosniff' }, maxAgeSeconds: 600 }));
    a.use((req, res) => res.status(404).send('not found'));
    const server = await new Promise((r) => { const s = a.listen(0, '127.0.0.1', () => r(s)); });
    return { base: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
  }

  test('ส่งรูป public พร้อม header · สลิป private / traversal / ไม่มีไฟล์ → 404 · Range → 206', async () => {
    const sdk = fakeBlobSdk();
    const store = createBlobStore({ token: 't', sdk });
    await store.write('product/2026/11/a.png', Buffer.from('PNGDATA'), { visibility: 'public', contentType: 'image/png' });
    await store.write('payment_slip/2026/11/s.png', Buffer.from('SLIP'), { visibility: 'private' });
    await store.write('page/2026/11/m.mp3', Buffer.from('0123456789'), { visibility: 'public', contentType: 'audio/mpeg' });
    const { base, close } = await app(store);
    try {
      let r = await fetch(`${base}/uploads/product/2026/11/a.png`);
      assert.equal(r.status, 200);
      assert.deepEqual([r.headers.get('content-type'), r.headers.get('x-content-type-options'), r.headers.get('cache-control'), await r.text()],
        ['image/png', 'nosniff', 'public, max-age=600, s-maxage=600', 'PNGDATA']);
      for (const p of ['payment_slip/2026/11/s.png', '..%2Fprivate%2Fpayment_slip%2F2026%2F11%2Fs.png', 'product/2026/11/none.png', '%2e%2e/x.png']) {
        r = await fetch(`${base}/uploads/${p}`);
        assert.equal(r.status, 404, p);
      }
      r = await fetch(`${base}/uploads/page/2026/11/m.mp3`, { headers: { Range: 'bytes=0-3' } });
      assert.deepEqual([r.status, r.headers.get('content-range'), await r.text()], [206, 'bytes 0-3/10', '0123']);
      r = await fetch(`${base}/uploads/product/2026/11/a.png`, { method: 'HEAD' });
      assert.deepEqual([r.status, r.headers.get('content-length')], [200, '7']);
    } finally { close(); }
  });
});
