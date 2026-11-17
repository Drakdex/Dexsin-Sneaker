'use strict';

/**
 * tests/unit/editorial.test.js — Design Direction v2 (Editorial) → v3 (Aura)
 * ตรวจค่าสี v3, คอนทราสต์ของคู่สีที่ใช้จริง, การเคารพ reduced-motion,
 * กติกา performance ของแสง aura และกติกา CSP ของไฟล์ใหม่
 */

require('../helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const CSS = path.resolve(__dirname, '../../public/assets/css/editorial');
const tokens = fs.readFileSync(path.join(CSS, 'tokens.css'), 'utf8');
const editorial = fs.readFileSync(path.join(CSS, 'editorial.css'), 'utf8');
const token = (name) => {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(tokens);
  assert.ok(m, `token --${name}`);
  return m[1];
};
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test('v3 aura palette: ค่าสีตาม DESIGN_DIRECTION_V3_AURA + โทนม่วงดำ (คำขอเจ้าของรอบที่ 2)', () => {
  const expected = {
    'ed-carbon': '#050408', 'ed-charcoal': '#0C0912', 'ed-graphite': '#15111D',
    'ed-ivory': '#F5F3FF', 'ed-stone': '#A1A1AA', 'ed-purple': '#8B5CF6',
    'ed-neon': '#A855F7', 'ed-violet': '#7C3AED', 'ed-lilac': '#E9D5FF',
  };
  for (const [name, hex] of Object.entries(expected)) assert.equal(token(name).toUpperCase(), hex, `--${name}`);
  for (const n of [1, 2, 3]) assert.match(tokens, new RegExp(`--aura-${n}:\\s*rgba\\(`), `--aura-${n}`);
  // โทนม่วงดำ: แสง aura ไม่มีน้ำเงิน/ฟ้า (59,130,246 · 34,211,238) เหลืออยู่
  const aura = fs.readFileSync(path.join(CSS, 'aura.css'), 'utf8');
  assert.doesNotMatch(tokens + aura + editorial, /rgba\((59, 130, 246|34, 211, 238)/, 'ไม่มีแสงสีน้ำเงิน/ฟ้า');
  // พื้นหลักต้องมืดมาก (luminance < 0.005) — ม่วงดำ ไม่ใช่ม่วงสด
  assert.ok(lum(token('ed-carbon')) < 0.005);
});

test('editorial palette: ทุกคู่ตัวอักษร/พื้นที่ใช้จริงผ่าน WCAG AA (4.5:1)', () => {
  const pairs = [
    ['ed-ivory', 'ed-carbon', 'ตัวอักษรหลัก'],
    ['ed-bone', 'ed-carbon', 'lead'],
    ['ed-stone', 'ed-carbon', 'ตัวอักษรรอง'],
    ['ed-stone', 'ed-charcoal', 'ตัวอักษรรองบนเวทีสินค้า'],
    ['ed-stone', 'ed-graphite', 'ตัวอักษรรองบนผิวยก'],
    ['ed-ivory', 'ed-graphite', 'ตัวอักษรบนพื้นยก'],
    ['ed-carbon', 'ed-ivory', 'ปุ่มหลัก'],
    ['ed-carbon', 'ed-purple', 'ปุ่มหลักตอน hover'],
    ['ed-purple-ink', 'ed-carbon', 'ตัวอักษรม่วง'],
    ['ed-ivory', 'ed-violet-deep', 'ปุ่มแสง (ต้นไล่สี)'],
    ['ed-ivory', 'ed-blue-deep', 'ปุ่มแสง (ปลายไล่สี)'],
  ];
  for (const [fg, bg, label] of pairs) {
    const ratio = contrast(token(fg), token(bg));
    assert.ok(ratio >= 4.5, `${label}: ${ratio.toFixed(2)} < 4.5`);
  }
});

test('editorial: ปิดการเคลื่อนไหวเมื่อผู้ใช้ตั้งค่า reduced-motion', () => {
  assert.match(tokens, /prefers-reduced-motion:\s*reduce/);
  assert.match(editorial, /prefers-reduced-motion:\s*reduce/);
  const motion = fs.readFileSync(path.resolve(__dirname, '../../public/assets/js/core/editorial-motion.js'), 'utf8');
  assert.match(motion, /prefers-reduced-motion: reduce/);
});

test('aura (v3): animate เฉพาะ transform/opacity, เคารพ reduced-motion, ไม่มี inline style', () => {
  const aura = fs.readFileSync(path.join(CSS, 'aura.css'), 'utf8');
  // ทุก @keyframes เปลี่ยนแค่ transform / opacity
  const frames = [...aura.matchAll(/@keyframes\s+[\w-]+\s*\{([\s\S]*?\})\s*\}/g)].map((m) => m[1]);
  assert.ok(frames.length >= 8, 'มี keyframes');
  for (const body of frames) {
    const props = [...body.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
    for (const p of props) assert.ok(['transform', 'opacity'].includes(p), `keyframes ใช้ ${p}`);
  }
  // transition ใน aura.css ก็เช่นกัน
  for (const m of aura.matchAll(/transition:\s*([^;]+);/g)) {
    for (const part of m[1].split(',')) {
      const prop = part.trim().split(/\s+/)[0];
      assert.ok(['transform', 'opacity', 'none'].includes(prop), `transition ${prop}`);
    }
  }
  assert.match(aura, /prefers-reduced-motion:\s*reduce/);
  assert.match(aura, /is-paused/, 'หยุด animation นอกจอ');
  const js = fs.readFileSync(path.resolve(__dirname, '../../public/assets/js/core/aura.js'), 'utf8');
  assert.match(js, /prefers-reduced-motion: reduce/);
  assert.match(js, /IntersectionObserver/);
  assert.match(js, /Math\.min\(60,/, 'particle ไม่เกิน 60 จุด');
  assert.doesNotMatch(js, /innerHTML|\.style\.[a-z]+\s*=|setAttribute\('style'/, 'ตั้ง style ผ่าน setProperty เท่านั้น');
  // หน้าแรก/หน้าสินค้า: ชั้น aura ไม่เกิน 3 ต่อเวที และไม่มี style attribute / inline script
  for (const page of ['home.html', 'product.html']) {
    const html = fs.readFileSync(path.resolve(__dirname, '../../public', page), 'utf8');
    assert.ok((html.match(/class="ed-aura__orb/g) || []).length <= 3, `${page}: aura ≤ 3 ชั้น`);
    assert.doesNotMatch(html, /\sstyle="/, `${page}: ไม่มี style attribute`);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, `${page}: ไม่มี inline script`);
    assert.match(html, /editorial\/aura\.css/);
  }
});

test('editorial.css: แสงอยู่ใน aura.css — editorial.css ไม่มี text-shadow', () => {
  assert.doesNotMatch(editorial, /text-shadow/);
});

test('sneaker-art: ภาพลายเส้นสร้างจากรูปทรงเดียวกับภาพแทนเดิม และมีป้าย/คำอธิบายว่าเป็นภาพแทน', async () => {
  const art = await import('../../public/assets/js/core/sneaker-art.js');
  for (const s of ['low', 'high', 'runner', 'boot']) {
    const shapes = art.lineShapes(s, { hex: '#B91C1C' });
    assert.ok(shapes.length >= art.sneakerShapes(s).length);
    assert.ok(shapes.every(([tag, attrs]) => ['path', 'ellipse', 'circle'].includes(tag) && Object.values(attrs).every((v) => !/[<>"]/.test(String(v)))));
  }
  const ds = fs.readFileSync(path.resolve(__dirname, '../../public/assets/js/pages/design-system.js'), 'utf8');
  assert.match(ds, /ภาพวาดแทนภาพถ่าย/);
});
