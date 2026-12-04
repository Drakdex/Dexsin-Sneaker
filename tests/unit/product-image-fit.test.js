'use strict';

/**
 * tests/unit/product-image-fit.test.js — Phase 12.1 กรอบรูปสินค้า (5 ธ.ค. 2026)
 * ตรวจแบบ static: รูปสินค้าทุกจุดต้องให้ "กรอบ" กำหนดขนาด (width + height 100%/88%) และใช้ object-fit: contain
 * เดิม `height: auto` ทำให้รูปทรงสูง (บูท Timberland) ล้นกรอบแล้วถูก overflow:hidden ตัดด้านล่าง
 * และรูปใน Hero ถูกยืด (object-fit: fill) — วัดจริงในเบราว์เซอร์ 6 ขนาดจอ ผลอยู่ใน docs/ROADMAP.md
 */

require('../helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const CSS = path.resolve(__dirname, '../../public/assets/css');
const read = (f) => fs.readFileSync(path.join(CSS, f), 'utf8');

/** คืนข้อความใน { } ของกฎที่ selector ตรงทั้งตัว (ไม่นับกฎที่รวม selector อื่น) */
function rule(css, selector) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp(`(?:^|\\n)\\s*${esc}\\s*\\{([^}]*)\\}`));
  return m ? m[1] : null;
}

const CASES = [
  ['editorial/editorial.css', '.ed-plinth__art img', '100%'],   // การ์ดสินค้า (หน้าแรก, /shop, สินค้าที่เกี่ยวข้อง)
  ['editorial/store.css', '.ed-showcase__photo img', '100%'],   // หน้า Product Detail
  ['editorial/store.css', '.ed-hero__shoe img', '100%'],        // Hero หน้าแรก
  ['editorial/aura.css', '.ed-hero__mirror img', '100%'],       // เงาสะท้อนของ Hero ต้องตรงกับตัวรองเท้า
  ['pages/commerce.css', '.cx-thumb img', '88%'],               // ตะกร้า, checkout, คำสั่งซื้อ, รายการโปรด
];

for (const [file, selector, size] of CASES) {
  test(`12.1 ${selector} — กรอบกำหนดขนาด + object-fit: contain`, () => {
    const body = rule(read(file), selector);
    assert.ok(body, `ไม่พบกฎ ${selector} ใน ${file}`);
    assert.match(body, /object-fit:\s*contain/);
    assert.match(body, new RegExp(`(?:^|[;\\s])height:\\s*${size.replace('%', '\\%')}`), 'ความสูงต้องมาจากกรอบ ไม่ใช่ height: auto');
    assert.doesNotMatch(body, /height:\s*auto/);
  });
}

test('12.1 ไม่มีกฎที่ใส่ height: auto ให้ img ของรูปสินค้าอีก', () => {
  const all = CASES.map(([f]) => read(f)).join('\n');
  for (const [, selector] of CASES) {
    const bad = all.match(new RegExp(`[^\\n{}]*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^{]*\\{[^}]*height:\\s*auto[^}]*\\}`));
    assert.equal(bad, null, `ยังมี height:auto ที่ ${bad && bad[0].trim()}`);
  }
});

test('12.1 Hero มือถือเผื่อมุมรองเท้าที่เอียง (ไม่ล้นขอบจอ)', () => {
  const css = read('editorial/store.css');
  assert.match(css, /\.ed-hero__stage \.ed-hero__float \{ inset: 0 5%; \}/);
  assert.match(rule(css, '.ed-hero__stage'), /right: 3vw/);
});
