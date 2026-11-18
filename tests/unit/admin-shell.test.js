'use strict';

/**
 * tests/unit/admin-shell.test.js — โครงหลังร้านแบบ "การ์ดม่วงดำ" (18 พ.ย. 2026)
 * ตรวจแบบ static: ทุกเมนูมีกลุ่ม + ไอคอน (ไฟล์ SVG + กฎ CSS) · ทุกหน้า admin มีในเมนู · ไม่มีสีน้ำเงิน/ฟ้า
 * พฤติกรรมจริง (ตัวเลขบนเมนู, ค้นหาด่วน, axe, 320px) ทดสอบในเบราว์เซอร์ — ผลอยู่ใน docs/ROADMAP.md
 */

require('../helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PUBLIC = path.resolve(__dirname, '../../public');
const shell = fs.readFileSync(path.join(PUBLIC, 'assets/js/admin/shell.js'), 'utf8');
const css = fs.readFileSync(path.join(PUBLIC, 'assets/css/pages/admin.css'), 'utf8');
const pages = [...shell.matchAll(/\{ key: '([a-z]+)', path: '([^']+)', label: '[^']+'(, [^}]*)? \}/g)]
  .map(([, key, p, rest = '']) => ({ key, path: p, nav: !/nav: false/.test(rest), group: (rest.match(/group: '([a-z]+)'/) || [])[1] }));
const groups = [...shell.matchAll(/\{ key: '([a-z]+)', label: (?:null|'[^']+') \}/g)].map((m) => m[1]);

test('ทุกเมนูมีกลุ่มที่มีอยู่จริง และหน้ารายละเอียดไม่อยู่ในเมนู', () => {
  assert.ok(pages.length >= 20, `อ่าน PAGES ได้ ${pages.length} รายการ`);
  for (const p of pages) {
    if (p.nav) assert.ok(groups.includes(p.group), `${p.key}: group "${p.group}" ต้องอยู่ใน GROUPS`);
    else assert.equal(p.group, undefined, `${p.key}: หน้ารายละเอียดไม่ต้องมี group`);
  }
});

test('ทุกเมนูมีไอคอน: ไฟล์ SVG + กฎ CSS mask', () => {
  for (const p of pages.filter((x) => x.nav)) {
    assert.ok(fs.existsSync(path.join(PUBLIC, 'assets/images/admin/icons', `${p.key}.svg`)), `${p.key}.svg`);
    assert.ok(css.includes(`.adm-ico[data-icon="${p.key}"] { --ico: url("/assets/images/admin/icons/${p.key}.svg"); }`), `CSS ไอคอน ${p.key}`);
  }
});

test('ทุกไฟล์ใน public/admin มีใน PAGES (เมนูไฮไลต์ถูกหน้า)', () => {
  const files = fs.readdirSync(path.join(PUBLIC, 'admin')).filter((f) => f.endsWith('.html'));
  for (const f of files) {
    const p = f === 'index.html' ? '/admin/' : `/admin/${f.replace(/\.html$/, '')}`;
    assert.ok(pages.some((x) => x.path === p), `${f} ไม่อยู่ใน PAGES`);
  }
});

test('ไอคอนทุกไฟล์เป็น SVG เส้นล้วน (ไม่มี script / ลิงก์ภายนอก)', () => {
  const dir = path.join(PUBLIC, 'assets/images/admin/icons');
  for (const f of fs.readdirSync(dir)) {
    const svg = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, f);
    assert.doesNotMatch(svg, /<script|href=|on[a-z]+=/i, f);
  }
});

test('admin.css โทนม่วงดำ: ไม่มีน้ำเงิน/ฟ้า · การ์ดไม่ animate นอกจาก transform/opacity', () => {
  assert.doesNotMatch(css, /rgba\((59, 130, 246|34, 211, 238)/);
  for (const [, body] of css.matchAll(/@keyframes [\w-]+ \{([^}]*\})/g)) {
    assert.doesNotMatch(body, /(?<![-\w])(width|height|top|left|background|box-shadow)\s*:/, 'keyframes ใช้ transform/opacity เท่านั้น');
  }
  assert.match(css, /prefers-reduced-motion: reduce\)[^]*adm-quick__link\[aria-busy="true"\] \.adm-ico \{ animation: none; \}/);
});

test('ค้นหาด่วน: รูปแบบเลขคำสั่งซื้อ/การจองตรงกับ server', () => {
  const server = fs.readFileSync(path.resolve(__dirname, '../../server/validators/commerce.js'), 'utf8');
  for (const name of ['ORDER', 'BOOKING']) {
    const re = (src, n) => (src.match(new RegExp(`const ${n} = (/.+/);`)) || [])[1];
    assert.ok(re(shell, `${name}_RE`), `${name}_RE ใน shell.js`);
    assert.equal(re(shell, `${name}_RE`), re(server, `${name}_NO`), `${name} regex ต้องตรงกับ server/validators/commerce.js`);
  }
});
