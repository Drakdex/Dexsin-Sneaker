'use strict';

/**
 * tests/unit/viewer3d.test.js — Phase 12.4 ดูสินค้าแบบ 2D / 3D (5 ธ.ค. 2026)
 * เจ้าของเลือก: ไม่ต้องมีไฟล์ .glb → โหมด 3D สร้างรองเท้าจากโค้ด (three.js) ตามประเภท + สีที่เลือก
 * ต้องติดป้าย "โมเดล 3D ตัวอย่าง · ไม่ใช่รูปทรงจริงของรุ่นนี้" เสมอ (CLAUDE.md ข้อ 4) · โหลดเมื่อกดเท่านั้น · CSP เดิม
 * พฤติกรรมจริง (หมุน 360°, ซูม, รีเซ็ต, สัมผัส, ไม่มี WebGL, axe 3 ธีม) ทดสอบในเบราว์เซอร์ — ผลอยู่ใน docs/ROADMAP.md
 */

require('../helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const PUBLIC = path.join(ROOT, 'public');
const read = (f) => fs.readFileSync(path.join(PUBLIC, f), 'utf8');
const viewer = read('assets/js/core/viewer3d.js');
const productJs = read('assets/js/pages/product.js');
const productHtml = read('product.html');

test('12.4 three.js อยู่ในโปรเจกต์ (ไม่ใช้ CDN) พร้อมไฟล์สัญญาอนุญาต', () => {
  const lib = path.join(PUBLIC, 'assets/vendor/three/three.module.min.js');
  assert.ok(fs.existsSync(lib));
  assert.match(fs.readFileSync(lib, 'utf8').slice(0, 200), /Three\.js Authors[\s\S]*MIT/);
  assert.match(fs.readFileSync(path.join(PUBLIC, 'assets/vendor/three/LICENSE-three.txt'), 'utf8'), /MIT License/);
  assert.match(viewer, /^import \* as THREE from '\.\.\/\.\.\/vendor\/three\/three\.module\.min\.js';$/m);
  assert.doesNotMatch(viewer, /https?:\/\//, 'ห้ามโหลดจากภายนอก');
});

test('12.4 โหลด 3D เมื่อผู้ใช้กดเท่านั้น (dynamic import) — ไม่มีหน้าไหน import แบบ static', () => {
  assert.match(productJs, /await import\('\.\.\/core\/viewer3d\.js'\)/);
  const pagesDir = path.join(PUBLIC, 'assets/js');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(pagesDir).filter((x) => x.endsWith('.js') && !x.endsWith('viewer3d.js'))) {
    const src = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(src, /^import .*(viewer3d|three\.module)/m, `${path.relative(ROOT, f)} import แบบ static`);
  }
});

test('12.4 ป้ายบอกชัดว่าเป็นโมเดลตัวอย่าง ไม่ใช่รูปทรงจริง (ทั้งบนภาพ, คำอธิบาย, aria-label)', () => {
  assert.match(productHtml, /<p class="pd-3d__badge">โมเดล 3D ตัวอย่าง · ไม่ใช่รูปทรงจริงของรุ่นนี้<\/p>/);
  assert.match(productJs, /const HINT_3D = '[^']*ไม่ใช่รูปทรงจริงของรุ่นนี้'/);
  assert.match(productJs, /label: `โมเดล 3D ตัวอย่างของ \$\{p\.name\} \(รูปทรงทั่วไป ไม่ใช่รูปทรงจริงของรุ่นนี้\)`/);
  // ไม่มี WebGL → ข้อความแจ้ง ไม่เอาภาพ 2D มาแสดงแทนในโหมด 3D
  assert.match(productJs, /ไม่รองรับ WebGL/);
  assert.match(viewer, /error\.code = 'NO_WEBGL'/);
});

test('12.4 ครอบคลุมทุกประเภทที่ silhouetteFor คืนได้', () => {
  const art = read('assets/js/core/sneaker-art.js');
  const kinds = [...art.slice(art.indexOf('export function silhouetteFor')).split('\n}')[0].matchAll(/return '([a-z]+)'/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(kinds)].sort(), ['boot', 'high', 'low', 'runner']);
  for (const k of kinds) assert.match(viewer, new RegExp(`^  ${k}: \\{ sole:`, 'm'), `SHAPES ไม่มี ${k}`);
});

test('12.4 ควบคุม: ลาก/สองนิ้ว/ล้อเมาส์/คีย์บอร์ด · ซูมมีขอบเขต · รีเซ็ต · reduced-motion · คืนหน่วยความจำ', () => {
  for (const re of [/addEventListener\('pointerdown'/, /pointers\.size === 2/, /addEventListener\('wheel', onWheel, \{ passive: false \}\)/, /ArrowLeft/, /e\.key === '0'/,
    /const ZOOM_MIN = 0\.65;/, /const ZOOM_MAX = 2\.2;/, /reset\(\) \{/, /let auto = !reducedMotion;/, /renderer\.forceContextLoss\(\)/, /new IntersectionObserver/]) {
    assert.match(viewer, re);
  }
  assert.match(productHtml, /data-viewer-zoom="in" aria-label="ซูมเข้า"/);
  assert.match(productHtml, /data-viewer-zoom="out" aria-label="ซูมออก"/);
  assert.match(productHtml, /data-viewer-reset aria-label="รีเซ็ตมุมมอง"/);
  assert.match(productHtml, /data-view="2d" aria-pressed="true"/);
  assert.match(productHtml, /data-view="3d" aria-pressed="false"/);
});

test('12.4 CSP เดิม: ไม่มี innerHTML / style attribute / eval และ server ยังจำกัด script-src เป็น self', () => {
  assert.doesNotMatch(viewer, /innerHTML|setAttribute\('style'|\beval\(|new Function/);
  assert.match(fs.readFileSync(path.join(ROOT, 'server/app.js'), 'utf8'), /scriptSrc: \["'self'"\]/);
  assert.doesNotMatch(productHtml, /<script>(?!<\/script>)|importmap/);
});
