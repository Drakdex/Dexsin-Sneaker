'use strict';

/**
 * scripts/reset-password.js — ตั้งรหัสผ่านใหม่ให้บัญชี (กรณีลืมรหัสผู้ดูแล และยังไม่ได้ตั้งอีเมล SMTP)
 *   npm run reset:password                      → ฐานข้อมูลตาม .env (XAMPP)
 *   (cmd) set DX_ENV_FILE=.env.tidb && npm run reset:password   → ฐานข้อมูลบน TiDB (เว็บบน Vercel)
 * ถามอีเมล + รหัสใหม่ 2 ครั้ง → เข้ารหัสแบบเดียวกับระบบ (scrypt) · เพิ่ม token_version = ออกจากระบบทุกเครื่อง
 * ต้องมีไฟล์ค่าตั้งของฐานข้อมูล (ผู้ที่ใช้คำสั่งนี้ได้ = ผู้ที่ถือรหัสฐานข้อมูลอยู่แล้ว)
 */

const readline = require('node:readline/promises');
const { connect } = require('./lib/db-connect');
const { hashPassword } = require('../server/utils/password');
const { c, banner } = require('./lib/cli');

async function main() {
  banner('ตั้งรหัสผ่านใหม่');
  if (!process.stdin.isTTY) throw new Error('ต้องรันใน cmd / PowerShell');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  let conn;
  try {
    conn = await connect();
    const email = (await rl.question('อีเมลบัญชี (เช่น admin@dexsin.local): ')).trim().toLowerCase();
    const [[user]] = await conn.query('SELECT id, role, status, first_name FROM users WHERE email = ?', [email]);
    if (!user) throw new Error(`ไม่พบบัญชี ${email}`);
    console.log(c.dim(`  พบ: ${user.first_name} · ${user.role} · ${user.status}`));
    const pw = await rl.question('รหัสผ่านใหม่ (อย่างน้อย 8 ตัว มีทั้งตัวอักษรและตัวเลข — แสดงบนจอ): ');
    if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw new Error('รหัสผ่านต้องยาว 8 ตัวขึ้นไป และมีทั้งตัวอักษรภาษาอังกฤษและตัวเลข');
    if ((await rl.question('พิมพ์รหัสผ่านใหม่อีกครั้ง: ')) !== pw) throw new Error('รหัสผ่านสองครั้งไม่ตรงกัน');
    await conn.query('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [await hashPassword(pw), user.id]);
    console.log(c.ok('\n✔ ตั้งรหัสผ่านใหม่แล้ว — ทุกเครื่องที่เข้าระบบบัญชีนี้อยู่จะถูกออกจากระบบ'));
    if (user.status !== 'active') console.log(c.warn(`  ⚠ บัญชีนี้สถานะ ${user.status} — ยังเข้าสู่ระบบไม่ได้จนกว่าจะเปิดใช้งาน`));
  } finally {
    rl.close();
    if (conn) await conn.end();
  }
}

main().catch((error) => { console.error(c.fail(`\n✘ ${error.message}`)); process.exitCode = 1; });
