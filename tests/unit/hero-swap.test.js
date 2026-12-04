'use strict';

/**
 * tests/unit/hero-swap.test.js — Phase 12.2 Hero หน้าแรกไม่กระพริบ (5 ธ.ค. 2026)
 * สาเหตุเดิม (วัดทุกเฟรมในเบราว์เซอร์): สร้าง <img> ใหม่ตอนสลับ (server ส่ง no-cache → โหลดซ้ำ กรอบว่าง ~600ms)
 * · transition ของฉากเปิดหน้า (delay 350/700ms) ทับ animation ตอนสลับ → รองเท้า/ข้อความหาย ~430ms แล้วโผล่ · คลิกระหว่างสลับถูกทิ้ง
 * ตรวจแบบ static ว่าโครงที่แก้ยังอยู่ — พฤติกรรมจริง (0 เฟรมว่าง, CLS 0, กดรัว) ทดสอบในเบราว์เซอร์ ผลอยู่ใน docs/ROADMAP.md
 */

require('../helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PUBLIC = path.resolve(__dirname, '../../public/assets');
const js = fs.readFileSync(path.join(PUBLIC, 'js/pages/home.js'), 'utf8');
const store = fs.readFileSync(path.join(PUBLIC, 'css/editorial/store.css'), 'utf8');
const aura = fs.readFileSync(path.join(PUBLIC, 'css/editorial/aura.css'), 'utf8');
const heroJs = js.slice(js.indexOf('hero: รองเท้าแนะนำ'), js.indexOf('banners & promotions'));

test('12.2 โหลด + decode รูปก่อนแสดง และใช้ตัว <img> ที่ถอดรหัสแล้วซ้ำ (ไม่สร้างใหม่ตอนสลับ)', () => {
  assert.match(heroJs, /\.decode\(\)/);
  assert.match(heroJs, /await prepareHero\(p\)/);
  assert.match(heroJs, /imageCache\.get\(p\.image\.url\)/);
  assert.match(heroJs, /cached\[mirror \? 'mirror' : 'main'\]/);
});

test('12.2 crossfade 2 ชั้น: ชั้นเดิมถูกลบหลังจางหายแล้วเท่านั้น', () => {
  assert.match(heroJs, /container\.append\(layer\)/);
  assert.match(heroJs, /o\.classList\.add\('is-out'\)/);
  assert.match(heroJs, /setTimeout\(\(\) => o\.remove\(\), SWAP_MS\)/);
  assert.doesNotMatch(heroJs, /render\(qs\('\[data-hero-shoe\]'\)/, 'ห้ามแทนที่รูปเดิมทันที (เกิดกรอบว่าง)');
});

test('12.2 กดรัวได้: ไม่ทิ้งคลิก แสดงรุ่นล่าสุดที่กด', () => {
  assert.doesNotMatch(heroJs, /hero\.busy/);
  assert.match(heroJs, /const token = \+\+hero\.token/);
  assert.match(heroJs, /if \(token !== hero\.token\) return/);
});

test('12.2 CSS: ตัวกรอบรองเท้าไม่ถูกซ่อน/animate ตอนสลับ · ชั้นใช้ opacity/transform เท่านั้น · reduced-motion', () => {
  assert.doesNotMatch(store, /\.is-swapping \.ed-hero__shoe/);
  assert.doesNotMatch(store, /\.is-arriving \.ed-hero__shoe/);
  assert.doesNotMatch(aura, /\.is-swapping \.ed-hero__reflect/);
  const layer = store.match(/\.ed-hero__layer \{([^}]*)\}/);
  assert.ok(layer, 'ไม่พบ .ed-hero__layer');
  assert.match(layer[1], /transition: opacity [^;]*, transform [^;]*;/);
  assert.match(store, /@media \(prefers-reduced-motion: reduce\) \{ \.ed-hero__layer \{ transition: none; \} \}/);
});

test('12.2 CSS: ข้อความหลังเปิดหน้าไม่ใช้ delay ของฉากเปิด (is-settled) และจางออกสั้น', () => {
  assert.match(store, /\.ed-motion \.ed-hero\.is-settled \.ed-hero__copy > \* \{ transition: opacity \d+ms[^}]*\}/);
  assert.match(store, /\.ed-hero\.is-swapping :is\(\.ed-hero__name, \.ed-lead, \.ed-hero__brand\) \{[^}]*transition: opacity 220ms/);
  assert.match(heroJs, /const TEXT_OUT_MS = 220;/, 'ต้องตรงกับ CSS');
});
