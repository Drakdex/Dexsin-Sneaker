'use strict';

/**
 * tests/unit/js-syntax.test.js — ไฟล์ JS ฝั่งหน้าเว็บทุกไฟล์ต้อง parse ได้ (node --check, ES module)
 * frontend.test.js ตรวจแค่ว่า import ชี้ไฟล์ที่มีจริง — ไม่จับ SyntaxError (เช่น วงเล็บเกิน) ที่ทำให้ทั้งหน้าไม่ทำงาน
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const JS_DIR = path.resolve(__dirname, '../../public/assets/js');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? walk(p) : (p.endsWith('.js') ? [p] : []);
});

test('public/assets/js/**/*.js ผ่าน node --check ทุกไฟล์', () => {
  const failed = [];
  for (const file of walk(JS_DIR)) {
    const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    if (r.status !== 0) failed.push(`${path.relative(JS_DIR, file)}: ${(r.stderr.split('\n').find((l) => /Error/.test(l)) || r.stderr).trim()}`);
  }
  assert.deepEqual(failed, []);
});
