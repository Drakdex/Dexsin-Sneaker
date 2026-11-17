'use strict';

/**
 * scripts/setup-env.js
 * ---------------------------------------------------------------------------
 * สร้างไฟล์ .env จาก .env.example พร้อม JWT_SECRET แบบสุ่ม (64 bytes)
 *
 *   npm run setup:env            สร้าง .env (ไม่เขียนทับถ้ามีอยู่แล้ว)
 *   npm run setup:env -- --force เขียนทับ .env เดิม (ผู้ใช้ทุกคนจะถูก logout)
 *
 * ไม่ต้องใช้ฐานข้อมูลหรือ npm package ใด ๆ
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const example = path.join(ROOT, '.env.example');
const target = path.join(ROOT, '.env');

if (fs.existsSync(target) && !process.argv.includes('--force')) {
  console.log('มีไฟล์ .env อยู่แล้ว — ไม่เขียนทับ (ใช้ --force ถ้าต้องการสร้างใหม่)');
  process.exit(0);
}

const secret = crypto.randomBytes(64).toString('base64url');
const content = fs.readFileSync(example, 'utf8').replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${secret}`);
fs.writeFileSync(target, content, { mode: 0o600 });

console.log('✔ สร้างไฟล์ .env แล้ว (JWT_SECRET สุ่มใหม่)');
console.log('  ตรวจค่า DB_HOST / DB_USER / DB_PASSWORD / DB_NAME ให้ตรงกับ MySQL ของคุณ');
