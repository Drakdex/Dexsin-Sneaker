'use strict';

/**
 * tests/unit/editorial.test.js — Design Direction v2 (Editorial)
 * ตรวจคอนทราสต์ของคู่สีที่ใช้จริง, การเคารพ reduced-motion และกติกา CSP ของไฟล์ใหม่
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

test('editorial palette: ทุกคู่ตัวอักษร/พื้นที่ใช้จริงผ่าน WCAG AA (4.5:1)', () => {
  const pairs = [
    ['ed-ivory', 'ed-carbon', 'ตัวอักษรหลัก'],
    ['ed-bone', 'ed-carbon', 'lead'],
    ['ed-stone', 'ed-carbon', 'ตัวอักษรรอง'],
    ['ed-stone', 'ed-charcoal', 'ตัวอักษรรองบนเวทีสินค้า'],
    ['ed-ivory', 'ed-graphite', 'ตัวอักษรบนพื้นยก'],
    ['ed-carbon', 'ed-ivory', 'ปุ่มหลัก'],
    ['ed-carbon', 'ed-purple', 'ปุ่มหลักตอน hover'],
    ['ed-purple-ink', 'ed-carbon', 'ตัวอักษรม่วง'],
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

test('editorial: ม่วงใช้เป็นจุดเน้น — ไม่มี neon glow (box-shadow สีม่วง) ใน CSS ใหม่', () => {
  assert.doesNotMatch(editorial, /box-shadow:[^;]*(139,\s*92,\s*246|168,\s*85,\s*247)/);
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
