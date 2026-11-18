'use strict';

/**
 * scripts/db-bundle.js — รวมไฟล์ฐานข้อมูลเป็นไฟล์ .sql ไฟล์เดียว (ไม่ต้องเชื่อมต่อฐานข้อมูล)
 * ---------------------------------------------------------------------------
 *   npm run db:bundle
 *   → database/export/dexsin_sneaker_demo.sql   schema + seed + demo (มีคำสั่งซื้อ/การจองตัวอย่าง — เหมาะกับกรณีศึกษา)
 *   → database/export/dexsin_sneaker.sql        schema + seed (ร้านว่าง ยังไม่มีธุรกรรม)
 *
 * ใช้นำเข้าด้วย phpMyAdmin › Import, เครื่องมือ SQL ของโฮสต์, หรือ mysql client (เช่น TiDB Cloud)
 * เนื้อหาเหมือน npm run db:init / db:init:demo ทุกคำสั่ง (ไฟล์ต้นฉบับใน database/*.sql) + ตั้ง time_zone/sql_mode ให้ตรงกับระบบ
 * ⚠ schema.sql เริ่มด้วย DROP TABLE — นำเข้าในฐานข้อมูลว่างเท่านั้น
 * แก้ database/*.sql แล้วต้องรันคำสั่งนี้ใหม่ (tests/unit/db-bundle.test.js ตรวจว่าไฟล์ export ตรงกับต้นฉบับ)
 */

const fs = require('node:fs');
const path = require('node:path');
const { DB_SQL_MODE } = require('../server/config/constants');

const ROOT = path.resolve(__dirname, '..');
const DB_DIR = path.join(ROOT, 'database');
const OUT_DIR = path.join(DB_DIR, 'export');

const BUNDLES = Object.freeze([
  { file: 'dexsin_sneaker_demo.sql', parts: ['schema.sql', 'seed.sql', 'demo.sql'], title: 'โครงสร้าง + ข้อมูลเริ่มต้น + ธุรกรรมตัวอย่าง (demo)' },
  { file: 'dexsin_sneaker.sql', parts: ['schema.sql', 'seed.sql'], title: 'โครงสร้าง + ข้อมูลเริ่มต้น (ยังไม่มีธุรกรรม)' },
]);

function header(title, parts, timezone) {
  return [
    '-- =============================================================================',
    `--  DEXSIN SNEAKER — ไฟล์ฐานข้อมูลรวม: ${title}`,
    `--  สร้างจาก database/${parts.join(' + database/')} ด้วย npm run db:bundle (อย่าแก้ไฟล์นี้โดยตรง)`,
    '--  รองรับ: MySQL 8.0.16+ · MariaDB 10.4+ · TiDB 7.5+ (TiDB Cloud Starter)',
    '--',
    '--  ⚠ นำเข้าใน "ฐานข้อมูลว่าง" เท่านั้น — ไฟล์นี้ DROP ตารางเดิมที่ชื่อซ้ำทั้งหมด',
    '--  ⚠ ข้อมูลสินค้า ราคา สต็อก บัญชีธนาคาร และธุรกรรมเป็นข้อมูลตัวอย่าง (ห้ามอ้างว่าเป็นของจริง)',
    '--  ⚠ บัญชีทดสอบ admin@dexsin.local / Admin@2026 — เปลี่ยนรหัสผ่านทันทีถ้าเปิดเว็บให้คนอื่นเข้า',
    '--',
    '--  วิธีนำเข้า',
    '--    phpMyAdmin : สร้างฐานข้อมูล (utf8mb4_unicode_ci) → เลือกฐานข้อมูล → Import → เลือกไฟล์นี้ → Go',
    '--    mysql CLI  : mysql -h <host> -P <port> -u <user> -p <database> < dexsin_sneaker_demo.sql',
    '--    (ทางที่แนะนำ: ตั้ง .env แล้วใช้ npm run db:init:demo — ผลเหมือนกัน และตรวจเวอร์ชันให้)',
    '-- =============================================================================',
    '',
    'SET NAMES utf8mb4;',
    `SET time_zone = '${timezone}';`,
    `SET SESSION sql_mode = '${DB_SQL_MODE}';`,
    '',
  ].join('\n');
}

/** เนื้อหาไฟล์รวม (pure — ใช้ใน unit test) */
function buildBundle(bundle, { timezone = '+07:00', read = (f) => fs.readFileSync(path.join(DB_DIR, f), 'utf8') } = {}) {
  const body = bundle.parts.map((p) => [
    '',
    '-- #############################################################################',
    `-- ##  ${p}`,
    '-- #############################################################################',
    '',
    read(p).replace(/^﻿/, '').replace(/\r\n/g, '\n').trimEnd(),
    '',
  ].join('\n')).join('\n');
  return `${header(bundle.title, bundle.parts, timezone)}${body}`;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const b of BUNDLES) {
    const content = buildBundle(b);
    fs.writeFileSync(path.join(OUT_DIR, b.file), content, 'utf8');
    console.log(`✔ database/export/${b.file} (${(Buffer.byteLength(content) / 1024).toFixed(0)} KB) — ${b.title}`);
  }
}

if (require.main === module) main();

module.exports = { BUNDLES, buildBundle, OUT_DIR };
