'use strict';

/**
 * tests/unit/a11y.test.js — Phase 10.3 Accessibility (ตรวจ HTML แบบ static ทุกหน้า กันถอยหลัง)
 * ส่วนที่ JS สร้างตรวจด้วย axe-core + คีย์บอร์ดในเบราว์เซอร์ (ผลอยู่ใน docs/ROADMAP.md หัวข้อ 10.3)
 */

require('../helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PUBLIC = path.resolve(__dirname, '../../public');
const pages = [
  ...fs.readdirSync(PUBLIC).filter((f) => f.endsWith('.html') && !f.startsWith('design-system')).map((f) => path.join(PUBLIC, f)),
  ...fs.readdirSync(path.join(PUBLIC, 'admin')).filter((f) => f.endsWith('.html')).map((f) => path.join(PUBLIC, 'admin', f)),
];
const read = (f) => fs.readFileSync(f, 'utf8');
const rel = (f) => path.relative(PUBLIC, f).replace(/\\/g, '/');
/** ตัด <template>/<noscript> ออกก่อนนับ */
const body = (html) => html.replace(/<(template|noscript)[\s\S]*?<\/\1>/g, '');

test('ทุกหน้า: lang="th" · มี <title> · ไม่ปิดการซูม (user-scalable=no / maximum-scale=1)', () => {
  assert.ok(pages.length >= 30, `${pages.length} หน้า`);
  for (const f of pages) {
    const html = read(f);
    assert.match(html, /<html lang="th"/, rel(f));
    assert.match(html, /<title>[^<]{3,}<\/title>/, rel(f));
    const vp = (/<meta name="viewport" content="([^"]+)"/.exec(html) || [])[1] || '';
    assert.ok(vp && !/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?\b/.test(vp), `${rel(f)}: ${vp}`);
  }
});

test('ทุก <img> มี alt (ภาพตกแต่งใช้ alt="")', () => {
  const bad = pages.flatMap((f) => [...read(f).matchAll(/<img\b[^>]*>/g)].filter((m) => !/\salt=/.test(m[0])).map((m) => `${rel(f)}: ${m[0].slice(0, 80)}`));
  assert.deepEqual(bad, []);
});

test('ทุกช่องกรอก (input/select/textarea ที่ไม่ใช่ hidden) มีชื่อที่ screen reader อ่านได้', () => {
  const bad = [];
  for (const f of pages) {
    const html = body(read(f));
    const labels = new Set([...html.matchAll(/<label\b[^>]*\bfor="([^"]+)"/g)].map((m) => m[1]));
    for (const m of html.matchAll(/<(input|select|textarea)\b[^>]*>/g)) {
      const tag = m[0];
      if (/type="(hidden|submit|button)"/.test(tag)) continue;
      const id = (/\sid="([^"]+)"/.exec(tag) || [])[1];
      const named = (id && labels.has(id)) || /\saria-label(ledby)?="[^"]+"/.test(tag) || /\stitle="[^"]+"/.test(tag);
      // input ที่อยู่ใน <label>...</label> ก็มีชื่อ
      const wrapped = (() => { const before = html.slice(0, m.index); return before.lastIndexOf('<label') > before.lastIndexOf('</label>'); })();
      if (!named && !wrapped) bad.push(`${rel(f)}: ${tag.slice(0, 90)}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('หน้าร้าน: ลิงก์ "ข้ามไปเนื้อหาหลัก" ชี้ไปที่ #main ที่มีอยู่จริง · มี <main> หนึ่งอัน · h1 หนึ่งอัน', () => {
  for (const f of pages) {
    const html = body(read(f));
    if (!html.includes('class="ed-header"')) continue; // หน้าร้านที่ใช้ header ร่วม
    assert.match(html, /<a class="ed-skip" href="#main">/, rel(f));
    assert.match(html, /<main\b[^>]*\sid="main"/, rel(f));
    assert.equal((html.match(/<main\b/g) || []).length, 1, `${rel(f)}: main`);
    assert.equal((html.match(/<h1\b/g) || []).length, 1, `${rel(f)}: h1`);
  }
});

test('ลายน้ำท้ายหน้า (ตกแต่ง) วาดด้วย CSS ไม่ใช่ข้อความ · landmark complementary ไม่ซ้อนใน main ของหน้าแรก', () => {
  for (const f of pages) {
    const m = /<p class="ed-footer__word"[^>]*>([\s\S]*?)<\/p>/.exec(read(f));
    if (m) assert.equal(m[1].trim(), '', `${rel(f)}: ลายน้ำต้องว่าง (ใช้ ::before)`);
  }
  const home = read(path.join(PUBLIC, 'home.html'));
  const main = home.slice(home.indexOf('<main'), home.indexOf('</main>'));
  assert.doesNotMatch(main, /<aside\b/);
});
