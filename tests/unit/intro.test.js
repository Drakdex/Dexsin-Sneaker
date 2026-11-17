'use strict';

/**
 * tests/unit/intro.test.js — Cinematic Intro (Phase 4)
 * ตรวจ logic (ข้ามอัตโนมัติ, ลำดับเวลา, ความคืบหน้า, จำนวน particle) และโครงหน้า index.html
 * ตามลำดับ 8 ขั้นใน Project Instructions
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const PUBLIC = path.resolve(__dirname, '../../public');
const logic = () => import(pathToFileURL(path.join(PUBLIC, 'assets/js/pages/intro-logic.js')).href);
const html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(PUBLIC, 'assets/css/pages/intro.css'), 'utf8');
const DAY = 86_400_000;

test('intro plays on every new visit (new browser session); same tab does not replay; ?intro=1 forces replay', async () => {
  const { shouldAutoSkip } = await logic();
  const now = 1_800_000_000_000;
  assert.equal(shouldAutoSkip({ now, seenAt: null, search: '' }), false, 'new session plays');
  assert.equal(shouldAutoSkip({ now, seenAt: String(now - 60_000), search: '' }), true, 'seen earlier in this tab → skip');
  assert.equal(shouldAutoSkip({ now, seenAt: String(now - DAY), search: '?intro=1' }), false, 'forced replay');
  assert.equal(shouldAutoSkip({ now, seenAt: null, search: '?intro=0' }), true);
  assert.equal(shouldAutoSkip({ now, seenAt: null, search: '', reducedData: true }), true, 'save-data mode skips');
  assert.equal(shouldAutoSkip({ now, seenAt: 'garbage', search: '' }), false);
  assert.equal(shouldAutoSkip({ now, seenAt: String(now + DAY), search: '' }), false, 'clock skew ignored');
  // seen flag must live in sessionStorage (not localStorage = skip for days)
  const js = fs.readFileSync(path.join(PUBLIC, 'assets/js/pages/intro.js'), 'utf8');
  assert.match(js, /store\.set\('sessionStorage', SEEN_KEY/);
  assert.match(js, /store\.get\('sessionStorage', SEEN_KEY\)/);
});

test('timeline follows the required order and shows ENTER within 5 seconds', async () => {
  const { TIMELINE, LEAVE_MS, SKIP_MS, LOADER_MAX_MS } = await logic();
  assert.deepEqual(TIMELINE.map((s) => s.step), ['logo', 'welcome', 'shoe', 'ready']);
  for (let i = 1; i < TIMELINE.length; i += 1) assert.ok(TIMELINE[i].at > TIMELINE[i - 1].at);
  assert.ok(TIMELINE.at(-1).at <= 5000, 'ไม่ให้ผู้ใช้รอนาน');
  assert.ok(LEAVE_MS <= 1200 && SKIP_MS <= 500);
  assert.ok(LOADER_MAX_MS <= 4000, 'เน็ตช้าก็ไม่รอเกิน 4 วินาที');
});

test('loader progress and particle budget', async () => {
  const { progressPercent, particleCount } = await logic();
  assert.deepEqual([0, 1, 2, 3].map((d) => progressPercent(d, 3)), [0, 33, 67, 100]);
  assert.equal(progressPercent(5, 3), 100);
  assert.equal(progressPercent(0, 0), 100);
  assert.equal(particleCount(1440, 900), 144);
  assert.equal(particleCount(3840, 2160), 150, 'capped on 4K');
  assert.equal(particleCount(390, 844, { coarsePointer: true }), 37);
  assert.equal(particleCount(1024, 1366, { coarsePointer: true }), 70, 'capped on tablets');
  assert.equal(particleCount(200, 200), 24, 'minimum');
});

test('index.html contains every step of the cinematic sequence', () => {
  assert.match(html, /<body class="intro is-loading">/, '1. black screen + loading state');
  assert.match(html, /data-loader[^>]*role="status"/, 'loading state is announced');
  assert.match(html, /class="intro-logo"[\s\S]*logo-light/, '2. logo');
  assert.match(html, /WELCOME<\/span> <span>TO<\/span> <span>THE<\/span> <span>FUTURE<\/span> <span>OF<\/span> <span>SNEAKERS/, '3. welcome text');
  assert.match(html, /data-shoe>/, '4–5. shoe stage');
  assert.match(html, /data-particles/, '6. particles');
  assert.match(html, /data-shoe-reflect/, '6. reflection');
  assert.match(html, /href="\/home" data-enter>ENTER EXPERIENCE<\/a>/, '7. ENTER EXPERIENCE (real link, works without JS)');
  assert.match(html, /class="intro-veil"/, '8. cinematic transition layer');
  assert.match(html, /href="\/home" data-skip>ข้ามอินโทร<\/a>/, 'Skip Intro');
  assert.match(html, /<noscript><link rel="stylesheet" href="\/assets\/css\/pages\/intro-noscript\.css"><\/noscript>/);
  assert.ok(fs.existsSync(path.join(PUBLIC, 'home.html')), 'ENTER destination exists');
});

test('intro.css: 3D perspective, 360° spin (SVG mark), reduced-motion fallback, short-screen layout', () => {
  assert.match(css, /perspective:\s*1100px/);
  assert.match(css, /transform-style:\s*preserve-3d/);
  assert.match(css, /@keyframes intro-spin \{ from \{ transform: rotateY\(-360deg\); \} to \{ transform: rotateY\(0deg\); \} \}/);
  assert.match(css, /mask:\s*url\("\/assets\/images\/brand\/mark-shoe\.svg"\)/, 'layered visual from the vector brand mark (คมทุกขนาด)');
  const svg = fs.readFileSync(path.join(PUBLIC, 'assets/images/brand/mark-shoe.svg'), 'utf8');
  assert.match(svg, /viewBox="0 0 277 255"/, 'สัดส่วนเดียวกับ mark-shoe.png เดิม');
  assert.doesNotMatch(svg, /<script|on\w+=/i, 'SVG ไม่มีสคริปต์');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /@media \(max-height: 560px\)/);
});

test('intro.enabled: Admin ปิด Intro → ข้าม, ?intro=1 ยังดูได้, โหลดค่าตั้งไม่ได้ → เล่นตามปกติ', async () => {
  const { introDisabledBySetting } = await import('../../public/assets/js/pages/intro-logic.js');
  assert.equal(introDisabledBySetting({ 'intro.enabled': false }, ''), true);
  assert.equal(introDisabledBySetting({ 'intro.enabled': false }, '?intro=1'), false);
  assert.equal(introDisabledBySetting({ 'intro.enabled': true }, ''), false);
  assert.equal(introDisabledBySetting(null, ''), false);
  assert.equal(introDisabledBySetting({}, ''), false);
});
