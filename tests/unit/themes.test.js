'use strict';

/**
 * tests/unit/themes.test.js — Phase 12.3 Theme Switching (5 ธ.ค. 2026)
 * Purple Night (เดิม) / Obsidian Luxe / Ivory Editorial · ตั้งที่ <html data-theme> ด้วย theme-boot.js ก่อนวาดหน้า
 * ตรวจแบบ static: รายชื่อธีมตรงกันทุกไฟล์ · token ครบ · contrast ตัวอักษร ≥ 4.5:1 (คำนวณจากค่าสีจริง)
 * · ทุกหน้าร้านโหลด theme-boot.js ใน <head> ก่อน CSS · หลังร้าน/Intro ไม่โหลด · ไม่มีแสงน้ำเงิน/ฟ้า
 * พฤติกรรมจริง (จำค่า, คีย์บอร์ด, axe ทุกหน้า × 3 ธีม × 4 ขนาดจอ) ทดสอบในเบราว์เซอร์ — ผลอยู่ใน docs/ROADMAP.md
 */

require('../helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PUBLIC = path.resolve(__dirname, '../../public');
const read = (f) => fs.readFileSync(path.join(PUBLIC, f), 'utf8');
const tokens = read('assets/css/editorial/tokens.css');
const boot = read('assets/js/core/theme-boot.js');
const themeJs = read('assets/js/core/theme.js');
const IDS = ['purple-night', 'obsidian-luxe', 'ivory-editorial'];
const STOREFRONT = ['404', 'about', 'account', 'cart', 'checkout', 'contact', 'forgot-password', 'home', 'login', 'order', 'product', 'register', 'reset-password', 'shop'];

/** ค่าตัวแปรของแต่ละธีม (ธีมอื่นสืบค่าที่ไม่ได้ตั้งจาก :root = purple-night) */
function themeVars(id) {
  const block = (re) => { const m = tokens.match(re); return m ? Object.fromEntries([...m[1].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((x) => [x[1], x[2].trim()])) : null; };
  const root = block(/^:root \{([\s\S]*?)\n\}/m);
  if (id === 'purple-night') return root;
  const own = block(new RegExp(`:root\\[data-theme="${id}"\\] \\{([\\s\\S]*?)\\n\\}`));
  assert.ok(own, `ไม่พบบล็อกธีม ${id} ใน tokens.css`);
  return { ...root, ...own };
}
function luminance(hex) {
  const [r, g, b] = hex.replace('#', '').match(/../g).map((x) => parseInt(x, 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

test('12.3 รายชื่อธีมตรงกัน: theme-boot.js · theme.js · tokens.css · สีของ meta theme-color', () => {
  for (const id of IDS) {
    assert.match(boot, new RegExp(`'${id}': '#[0-9A-F]{6}'`), `theme-boot ไม่มี ${id}`);
    assert.match(themeJs, new RegExp(`id: '${id}'`), `theme.js ไม่มี ${id}`);
    const color = themeVars(id)['--ed-theme-color'];
    assert.match(boot, new RegExp(`'${id}': '${color}'`), `theme-color ของ ${id} ไม่ตรง tokens (${color})`);
    assert.match(themeJs, new RegExp(`id: '${id}'[^}]*color: '${color}'`));
  }
  assert.match(boot, /localStorage\.getItem\('dx_theme'\)/);
  assert.match(themeJs, /THEME_KEY = 'dx_theme'/);
  assert.match(boot, /hasOwnProperty\.call\(THEMES, saved\)/, 'ต้องรับเฉพาะชื่อธีมที่รู้จัก');
  assert.doesNotMatch(boot, /\bimport\b|\bexport\b/, 'theme-boot ต้องเป็น classic script');
});

test('12.3 token ครบทุกธีม', () => {
  const need = ['--ed-carbon', '--ed-charcoal', '--ed-graphite', '--ed-ivory', '--ed-bone', '--ed-stone', '--ed-purple-ink', '--ed-line', '--ed-line-strong',
    '--ed-fg-rgb', '--ed-shadow-rgb', '--ed-scrim-rgb', '--ed-header-glass', '--ed-headline-grad', '--ed-headline-box', '--ed-headline-blend',
    '--ed-stage-grad', '--ed-outline', '--ed-light-blend', '--ed-toast-muted', '--ed-theme-color'];
  for (const id of IDS) { const v = themeVars(id); for (const k of need) assert.ok(v[k], `${id} ไม่มี ${k}`); }
  assert.ok(themeVars('ivory-editorial')['--ed-art-ink'] && themeVars('ivory-editorial')['--ed-art-paper'], 'ธีมพื้นอ่อนต้องตั้งสีภาพวาด');
});

test('12.3 contrast ตัวอักษร ≥ 4.5:1 บนพื้นหลักและพื้นรอง (WCAG AA)', () => {
  for (const id of IDS) {
    const v = themeVars(id);
    for (const fg of ['--ed-ivory', '--ed-bone', '--ed-stone', '--ed-purple-ink']) {
      for (const bg of ['--ed-carbon', '--ed-charcoal', '--ed-graphite']) {
        const r = contrast(v[fg], v[bg]);
        assert.ok(r >= 4.5, `${id}: ${fg} ${v[fg]} บน ${bg} ${v[bg]} = ${r.toFixed(2)}:1`);
      }
    }
    // ปุ่มหลัก .ed-btn = พื้น --ed-ivory ตัวอักษร --ed-carbon · toast = พื้น --ed-ivory ข้อความรอง --ed-toast-muted
    assert.ok(contrast(v['--ed-carbon'], v['--ed-ivory']) >= 4.5, `${id}: ปุ่มหลัก`);
    assert.ok(contrast(v['--ed-toast-muted'], v['--ed-ivory']) >= 4.5, `${id}: ข้อความรองใน toast`);
  }
});

test('12.3 ทุกธีมไม่มีแสงน้ำเงิน/ฟ้า (คำขอเจ้าของ)', () => {
  const themed = tokens.slice(tokens.indexOf('Phase 12.3 — ธีม'));
  assert.doesNotMatch(themed, /rgba\((59, 130, 246|34, 211, 238|51, 181, 229)/);
  assert.doesNotMatch(themed, /#(3B82F6|22D3EE|33B5E5)/i);
  assert.match(read('assets/css/editorial/editorial.css'), /-webkit-tap-highlight-color: rgba\(139, 92, 246/);
});

test('12.3 ทุกหน้าร้านโหลด theme-boot.js ใน <head> ก่อน CSS · หลังร้านและ Intro ไม่โหลด', () => {
  for (const n of STOREFRONT) {
    const html = read(`${n}.html`);
    const headEnd = html.indexOf('</head>');
    const at = html.indexOf('<script src="/assets/js/core/theme-boot.js"></script>');
    assert.ok(at > 0 && at < headEnd, `${n}.html ไม่มี theme-boot ใน <head>`);
    assert.ok(at < html.indexOf('<link rel="stylesheet"'), `${n}.html ต้องโหลด theme-boot ก่อน CSS`);
    assert.ok(html.indexOf('<meta name="theme-color"') < at, `${n}.html: meta theme-color ต้องมาก่อน (boot ปรับค่า)`);
  }
  for (const f of fs.readdirSync(path.join(PUBLIC, 'admin')).filter((x) => x.endsWith('.html'))) {
    assert.doesNotMatch(read(`admin/${f}`), /theme-boot/, `admin/${f} ต้องคงธีมการ์ดม่วงดำ`);
  }
  assert.doesNotMatch(read('index.html'), /theme-boot/);
  assert.match(fs.readFileSync(path.resolve(__dirname, '../../tools/page-shell.py'), 'utf8'), /theme-boot\.js/, 'แม่แบบหน้าใหม่ต้องมี theme-boot');
});

test('12.3 ปุ่มธีม: สร้างทุกหน้าร้าน · radio จริง · ไม่ใช้ innerHTML', () => {
  assert.match(read('assets/js/core/site.js'), /initThemeSwitcher\(\)/);
  assert.match(read('assets/js/pages/error.js'), /initThemeSwitcher\(\)/, 'หน้า 404 ไม่เรียก initSite');
  assert.match(themeJs, /type: 'radio', name: 'ed-theme'/);
  assert.match(themeJs, /'aria-expanded': 'false'/);
  assert.doesNotMatch(themeJs, /innerHTML/);
});

test('12.3 สีที่เคยเขียนตายตัวใช้ token แล้ว (จุดที่มองไม่เห็นบนพื้นอ่อน)', () => {
  const aura = read('assets/css/editorial/aura.css');
  const editorial = read('assets/css/editorial/editorial.css');
  assert.doesNotMatch(aura, /:is\(\.ed-poster, \.ed-display\) \{ color: #F7F3FF; \}/);
  assert.match(aura, /background-image: var\(--ed-headline-grad\)/);
  assert.match(aura, /mix-blend-mode: var\(--ed-headline-blend\)/);
  assert.doesNotMatch(aura, /rgba\(5, 5, 7, 0\.82\)/);
  assert.match(editorial, /\.ed-header\.is-solid \{ background: var\(--ed-header-glass\)/);
  assert.match(editorial, /img\[src\$="\/logo-light\.png"\] \{ filter: brightness\(0\)/);
  assert.match(read('assets/js/core/sneaker-art.js'), /'data-art': isOverlay \? 'ink' : 'paper ink'/);
});
