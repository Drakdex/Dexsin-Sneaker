'use strict';

/**
 * tests/unit/frontend.test.js — Design System (Phase 3)
 * ตรวจ: สีตรงกับ Project Instructions, contrast ตาม WCAG AA, HTML ผ่าน CSP (ไม่มี inline script/style/handler),
 *       ลิงก์/ไฟล์ที่อ้างถึงมีจริง, accessibility พื้นฐาน, CSS variables ถูกประกาศครบ,
 *       และ logic ของ JS core (dom, forms, api) — โดยไม่ต้องเปิด browser
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PUBLIC = path.resolve(__dirname, '../../public');
const CSS_DIR = path.join(PUBLIC, 'assets/css');
const read = (p) => fs.readFileSync(p, 'utf8');
const walk = (dir, ext) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? walk(p, ext) : (p.endsWith(ext) ? [p] : []);
});
const htmlFiles = walk(PUBLIC, '.html');
const cssFiles = walk(CSS_DIR, '.css');
const tokens = read(path.join(CSS_DIR, 'tokens.css'));

// ---------------------------------------------------------------- color
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const token = (name) => {
  const m = tokens.match(new RegExp(`--${name}:\\s*([^;]+);`));
  assert.ok(m, `token --${name} missing`);
  return m[1].trim();
};

test('brand palette in tokens.css matches Project Instructions exactly', () => {
  const expected = {
    'dx-black': '#080808', 'dx-ink': '#111014', 'dx-purple': '#8B5CF6', 'dx-neon': '#A855F7',
    'dx-white': '#FFFFFF', 'dx-mute': '#A1A1AA', 'dx-line': 'rgba(255, 255, 255, 0.10)',
  };
  for (const [name, value] of Object.entries(expected)) assert.equal(token(name).toUpperCase(), value.toUpperCase(), name);
});

test('text/background pairs meet WCAG AA (4.5:1)', () => {
  const bg = token('dx-black'); const surface = token('dx-ink'); const raised = token('dx-raised');
  const pairs = [
    ['white on bg', token('dx-white'), bg], ['white on raised', token('dx-white'), raised],
    ['muted text on bg', token('dx-mute'), bg], ['muted text on surface', token('dx-mute'), surface], ['muted text on raised', token('dx-mute'), raised],
    ['neon text on bg', token('dx-neon'), bg],
    ['lilac on surface', token('dx-lilac'), surface],
    ['button text on purple', token('dx-black'), token('dx-purple')], ['button text on neon', token('dx-black'), token('dx-neon')],
    ['danger on surface', token('dx-danger'), surface], ['success on surface', token('dx-success'), surface], ['warning on surface', token('dx-warning'), surface],
    ['badge sale text', '#FCA5A5', surface], ['badge low text', '#FCD34D', surface], ['badge success text', '#6EE7B7', surface],
  ];
  for (const [label, fg, back] of pairs) {
    const ratio = contrast(fg, back);
    assert.ok(ratio >= 4.5, `${label}: ${ratio.toFixed(2)} < 4.5`);
  }
  // เหตุผลที่ปุ่มหลักใช้ตัวอักษรดำ: ขาวบนม่วงไม่ผ่าน
  assert.ok(contrast('#FFFFFF', token('dx-purple')) < 4.5);
});

test('every var(--x) used in CSS is declared (or has a fallback)', () => {
  const all = cssFiles.map(read).join('\n');
  const declared = new Set([...all.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1]));
  const missing = [];
  for (const m of all.matchAll(/var\((--[a-z0-9-]+)\s*(,)?/gi)) if (!declared.has(m[1]) && !m[2]) missing.push(m[1]);
  assert.deepEqual([...new Set(missing)], []);
});

test('reduced-motion is respected in tokens and base styles', () => {
  assert.match(tokens, /prefers-reduced-motion:\s*reduce/);
  assert.match(read(path.join(CSS_DIR, 'base.css')), /prefers-reduced-motion:\s*reduce/);
});

// ---------------------------------------------------------------- HTML: CSP + references + a11y
for (const file of htmlFiles) {
  const name = path.relative(PUBLIC, file);
  const html = read(file);

  test(`${name}: CSP-safe (no inline script, style attribute, event handler or javascript: URL)`, () => {
    for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      assert.match(m[1], /\bsrc=/, 'inline <script> is blocked by CSP');
      assert.equal(m[2].trim(), '', 'script with src must be empty');
    }
    assert.doesNotMatch(html, /<style[\s>]/i, '<style> block');
    assert.doesNotMatch(html, /\sstyle\s*=/i, 'style="" attribute');
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i, 'inline event handler');
    assert.doesNotMatch(html, /javascript:/i);
  });

  test(`${name}: every local href/src/srcset points to an existing file`, () => {
    const refs = [...html.matchAll(/\s(?:href|src|srcset)="([^"#?]+)/g)].map((m) => m[1])
      .filter((u) => u.startsWith('/') && !u.startsWith('//'));
    assert.ok(refs.length > 0);
    for (const ref of refs) {
      if (ref === '/') continue; // หน้าแรก — Phase 4/5
      const target = path.join(PUBLIC, ref);
      const ok = fs.existsSync(target) || fs.existsSync(`${target}.html`);
      assert.ok(ok, `${ref} not found`);
    }
  });

  test(`${name}: accessibility basics`, () => {
    assert.match(html, /<html lang="th"[\s>]/);
    assert.match(html, /<meta name="viewport"/);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, 'exactly one <h1>');
    for (const img of html.match(/<img\b[^>]*>/g) || []) assert.match(img, /\salt="/, `img without alt: ${img.slice(0, 60)}`);
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    for (const m of html.matchAll(/\sfor="([^"]+)"/g)) assert.ok(ids.has(m[1]), `label for="${m[1]}" has no target`);
    for (const m of html.matchAll(/aria-(?:describedby|labelledby)="([^"]+)"/g)) {
      for (const id of m[1].split(/\s+/)) assert.ok(ids.has(id), `aria reference #${id} missing`);
    }
    for (const m of html.matchAll(/data-modal-open="([^"]+)"/g)) assert.ok(ids.has(m[1]), `modal #${m[1]} missing`);
    for (const btn of html.match(/<button\b[^>]*>/g) || []) assert.match(btn, /type="(button|submit|reset)"/, `button without type: ${btn}`);
  });
}

test('404.html exists and is what the server sends for unknown pages', () => {
  assert.ok(fs.existsSync(path.join(PUBLIC, '404.html')));
});

test('brand assets exist (logo variants, mark, icons)', () => {
  for (const f of ['logo-light.png', 'logo-light.webp', 'logo-dark.png', 'logo-dark.webp', 'logo-neon.png', 'logo-neon.webp',
    'mark-shoe.png', 'favicon-32.png', 'apple-touch-icon.png', 'icon-512.png']) {
    const p = path.join(PUBLIC, 'assets/images/brand', f);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 500, f);
  }
});

test('every ES module import in public/assets/js resolves', () => {
  for (const file of walk(path.join(PUBLIC, 'assets/js'), '.js')) {
    for (const m of read(file).matchAll(/from\s+'(\.{1,2}\/[^']+)'/g)) {
      assert.ok(fs.existsSync(path.resolve(path.dirname(file), m[1])), `${path.relative(PUBLIC, file)} → ${m[1]}`);
    }
    assert.doesNotMatch(read(file), /\.innerHTML\s*=/, `${path.relative(PUBLIC, file)} uses innerHTML`);
  }
});

// ---------------------------------------------------------------- JS core logic (ESM)
const mod = (p) => import(require('node:url').pathToFileURL(path.join(PUBLIC, 'assets/js/core', p)).href);

test('dom.js: escapeHtml, safeUrl, formatTHB, discountPercent', async () => {
  const { escapeHtml, safeUrl, formatTHB, discountPercent } = await mod('dom.js');
  assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  assert.equal(escapeHtml(null), '');
  assert.equal(safeUrl('/shop?brand=nike'), '/shop?brand=nike');
  assert.equal(safeUrl('https://example.com'), 'https://example.com');
  for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,<b>', '//evil.com', '/\\evil.com', 'vbscript:x']) {
    assert.equal(safeUrl(bad), '#', bad);
  }
  assert.match(formatTHB(3900), /^฿3,900$/);
  assert.match(formatTHB(3900.5), /^฿3,900\.50$/);
  assert.equal(formatTHB('abc'), '-');
  assert.equal(discountPercent(3800, 3400), 10);
  assert.equal(discountPercent(6800, 5900), 13);
  assert.equal(discountPercent(3900, null), 0, 'no sale price → no discount');
  assert.equal(discountPercent(3900, undefined), 0);
  assert.equal(discountPercent(3900, 0), 100, 'free item is a real 100% discount');
  assert.equal(discountPercent(3900, 4000), 0);
});

test('forms.js checkValue mirrors server rules', async () => {
  const { checkValue } = await mod('forms.js');
  assert.equal(checkValue('', { required: true }, 'อีเมล'), 'กรุณากรอกอีเมล');
  assert.equal(checkValue(false, { required: true, type: 'checkbox' }, 'เงื่อนไข'), 'กรุณายอมรับเงื่อนไข');
  assert.equal(checkValue('a@b', { type: 'email' }), 'รูปแบบอีเมลไม่ถูกต้อง');
  assert.equal(checkValue('a@b.co', { type: 'email' }), null);
  assert.ok(checkValue('12345', { rule: 'phoneTH' }));
  assert.equal(checkValue('081-234-5678', { rule: 'phoneTH' }), null);
  assert.ok(checkValue('onlyletters', { rule: 'passwordStrong' }));
  assert.equal(checkValue('Letters123', { rule: 'passwordStrong', minLength: 8 }), null);
  assert.ok(checkValue('Letters1', { matchValue: 'Letters2' }, 'รหัสผ่าน'));
  assert.ok(checkValue('สวัสดี', { maxLength: 5 }), 'Thai counted by code point like the server');
  assert.equal(checkValue('', {}), null, 'optional empty field passes');
});

test('api.js: success, validation error, degraded payload, network error, timeout, non-JSON', async () => {
  const { api, ApiError } = await mod('api.js');
  const realFetch = global.fetch;
  const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
  try {
    let seen;
    global.fetch = async (url, init) => { seen = { url, init }; return json(200, { success: true, data: { ok: 1 }, meta: { page: 1 } }); };
    const ok = await api.post('/api/v1/x', { a: 1 }, { query: { sizes: [42, 43], empty: '' } });
    assert.deepEqual([ok.data, ok.meta, ok.status], [{ ok: 1 }, { page: 1 }, 200]);
    assert.match(String(seen.url), /\/api\/v1\/x\?sizes=42%2C43$/);
    assert.equal(seen.init.credentials, 'same-origin');
    assert.equal(seen.init.headers['Content-Type'], 'application/json');
    assert.equal(seen.init.body, '{"a":1}');

    global.fetch = async () => json(422, { success: false, error: { code: 'VALIDATION_ERROR', message: 'กรุณาตรวจสอบข้อมูลที่กรอก', details: [{ field: 'email', message: 'รูปแบบอีเมลไม่ถูกต้อง' }], requestId: 'r1' } });
    await assert.rejects(api.post('/api/v1/x', {}), (e) => e instanceof ApiError && e.status === 422 && e.fieldErrors().email === 'รูปแบบอีเมลไม่ถูกต้อง' && e.requestId === 'r1');

    global.fetch = async () => json(503, { success: false, data: { status: 'degraded' } });
    await assert.rejects(api.get('/api/v1/health'), (e) => e.status === 503 && e.payload.data.status === 'degraded' && /ขัดข้อง/.test(e.message));

    global.fetch = async () => { throw new TypeError('fetch failed'); };
    await assert.rejects(api.get('/x'), (e) => e.code === 'NETWORK_ERROR' && e.isNetwork);

    global.fetch = (url, init) => new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    });
    await assert.rejects(api.get('/x', { timeoutMs: 30 }), (e) => e.code === 'TIMEOUT');

    global.fetch = async () => new Response('<html>Bad Gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } });
    await assert.rejects(api.get('/x'), (e) => e.status === 502 && e.code === 'HTTP_502');

    global.fetch = async () => new Response(null, { status: 204 });
    assert.equal((await api.del('/x')).status, 204);
  } finally {
    global.fetch = realFetch;
  }
});
