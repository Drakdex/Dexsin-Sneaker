'use strict';

/**
 * scripts/setup-tidb.js — สร้างไฟล์ .env.tidb สำหรับ TiDB Cloud แบบถามทีละช่อง + ทดสอบเชื่อมต่อให้ทันที
 * ---------------------------------------------------------------------------
 *   npm run setup:tidb
 *
 * - ค่าที่ถาม: Host · Port (4000) · User · Password · ชื่อฐานข้อมูล (dexsin_sneaker)
 *   วางทั้งบรรทัดแบบ mysql://user:pass@host:4000/db ที่ช่อง Host ก็ได้
 * - ค่าอื่น (JWT_SECRET, SMTP ฯลฯ) คัดลอกจาก .env เดิม — ไม่แตะ .env ของ XAMPP
 * - ปฏิเสธ host ในเครื่อง (127.0.0.1 / localhost) เพื่อไม่ให้สับสนกับ XAMPP
 * - ไม่โหลด server/config/env.js (ซึ่งจะอ่าน .env) — ทดสอบเชื่อมต่อด้วยค่าที่เพิ่งกรอกเท่านั้น
 * .env.tidb อยู่ใน .gitignore (.env.*) — มีรหัสผ่านฐานข้อมูล ห้ามส่งให้ใคร
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const readline = require('node:readline/promises');
const { c, banner } = require('./lib/cli');
const { connectionOptions, parseServerVersion } = require('../server/config/db-options');

const ROOT = path.resolve(__dirname, '..');
const TARGET = path.join(ROOT, '.env.tidb');

/**
 * ค่าสำหรับไฟล์ .env — ใส่เครื่องหมายคำพูดเมื่อมีช่องว่าง/อักขระพิเศษ
 * ตัวอ่านของ Node (process.loadEnvFile) ไม่รองรับ \" ใน "…" → เลือกชนิดเครื่องหมายที่ไม่มีในค่าแทน (' " `)
 */
function envValue(v) {
  const s = String(v);
  if (/[\r\n]/.test(s)) throw new Error('ค่าต้องไม่มีการขึ้นบรรทัดใหม่');
  if (!/[\s#"'`\\]/.test(s)) return s;
  const q = ["'", '"', '`'].find((ch) => !s.includes(ch));
  if (!q) throw new Error("รหัสผ่านมีทั้ง ' \" และ ` — กด Generate Password ใหม่ใน TiDB Cloud");
  return `${q}${s}${q}`;
}

/** แทนค่าใน key=value เดิม หรือเพิ่มท้ายไฟล์ */
function setKeys(content, values) {
  let out = content.replace(/\r\n/g, '\n');
  for (const [k, v] of Object.entries(values)) {
    const line = `${k}=${envValue(v)}`;
    const re = new RegExp(`^${k}=.*$`, 'm');
    out = re.test(out) ? out.replace(re, () => line) : `${out.replace(/\n*$/, '\n')}${line}\n`;
  }
  return out;
}

/** mysql://user:pass@host:4000/db → ส่วนประกอบ (ช่อง Host วางทั้งบรรทัดได้) */
function parseUrl(s) {
  try {
    const u = new URL(String(s).trim());
    if (!/^mysql/.test(u.protocol)) return null;
    return {
      host: u.hostname, port: u.port || '4000', user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password), database: u.pathname.replace(/^\//, '') || '',
    };
  } catch { return null; }
}

/** อ่านค่าใน .env.tidb เดิม (ใช้เป็นค่าเริ่มต้น — รันซ้ำแค่เปลี่ยนรหัสผ่านก็กด Enter ผ่านช่องอื่นได้) */
function readEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if (/^(['"`]).*\1$/.test(v)) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

function baseContent() {
  if (fs.existsSync(TARGET)) return { content: fs.readFileSync(TARGET, 'utf8'), from: '.env.tidb เดิม' };
  const env = path.join(ROOT, '.env');
  if (fs.existsSync(env)) return { content: fs.readFileSync(env, 'utf8'), from: '.env' };
  const example = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8')
    .replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${crypto.randomBytes(64).toString('base64url')}`);
  return { content: example, from: '.env.example (+ JWT_SECRET สุ่มใหม่)' };
}

async function main() {
  banner('ตั้งค่า TiDB Cloud (.env.tidb)');
  if (!process.stdin.isTTY) throw new Error('ต้องรันใน cmd / PowerShell (ถามค่าทีละช่อง)');
  console.log('เปิด TiDB Cloud → เลือก cluster → ปุ่ม Connect → Connect With: General');
  console.log(c.dim('คัดลอก HOST / PORT / USERNAME มาวาง · PASSWORD กด Generate (แสดงครั้งเดียว) · ค่าที่พิมพ์จะแสดงบนจอ\n'));

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = async (q, def) => {
    const a = (await rl.question(`${q}${def ? c.dim(` [${def}]`) : ''}: `)).trim();
    return a || def || '';
  };
  const prev = readEnvFile(TARGET);
  try {
    if (fs.existsSync(TARGET)) {
      const a = await ask(c.warn('มี .env.tidb อยู่แล้ว — แก้ค่า? (y/n) · ช่องที่มีค่าเดิมกด Enter เพื่อใช้ค่าเดิม'), 'n');
      if (!/^y/i.test(a)) { console.log('ยกเลิก — ไม่ได้แก้ไฟล์'); return; }
    }
    let host = await ask('HOST (เช่น gateway01.ap-southeast-1.prod.aws.tidbcloud.com)', prev.DB_ENGINE === 'tidb' ? prev.DB_HOST : '');
    const fromUrl = parseUrl(host);
    let port; let user; let password; let database;
    if (fromUrl) {
      ({ host, port, user, password, database } = fromUrl);
      console.log(c.ok(`  อ่านจากลิงก์แล้ว: ${user}@${host}:${port}`));
      if (!password) password = await ask('PASSWORD');
      database = database && database !== 'test' ? database : await ask('ชื่อฐานข้อมูล', 'dexsin_sneaker');
    } else {
      const same = prev.DB_ENGINE === 'tidb';
      port = await ask('PORT', (same && prev.DB_PORT) || '4000');
      user = await ask('USERNAME (เช่น 2abcdEFGh.root)', same ? prev.DB_USER : '');
      password = await ask('PASSWORD (รหัสใหม่ที่ Generate — ไม่แสดงค่าเดิม)');
      database = await ask('ชื่อฐานข้อมูล', (same && prev.DB_NAME && prev.DB_NAME !== 'sys') ? prev.DB_NAME : 'dexsin_sneaker');
    }
    // Vercel Blob (ขั้น V2) — ไม่บังคับ: ใส่แล้วเครื่องนี้จะเก็บไฟล์อัปโหลดใน Blob เหมือนบน Vercel
    const blobPrev = prev.BLOB_READ_WRITE_TOKEN || '';
    let blobToken = await ask(`BLOB_READ_WRITE_TOKEN (ไม่บังคับ — กด Enter ${blobPrev ? 'เพื่อใช้ค่าเดิม' : 'เพื่อข้าม'})`, blobPrev ? `${blobPrev.slice(0, 18)}…` : '');
    if (blobPrev && blobToken === `${blobPrev.slice(0, 18)}…`) blobToken = blobPrev;

    const problems = [];
    if (!host || /^(localhost|127\.|::1$|0\.0\.0\.0)/i.test(host)) problems.push('HOST ต้องเป็นของ TiDB Cloud (ไม่ใช่เครื่องตัวเอง — นั่นคือ XAMPP)');
    if (!/^\d+$/.test(String(port)) || Number(port) < 1 || Number(port) > 65535) problems.push('PORT ต้องเป็นตัวเลข (TiDB Cloud = 4000)');
    if (!user) problems.push('ยังไม่ได้กรอก USERNAME');
    if (!password) problems.push('ยังไม่ได้กรอก PASSWORD');
    if (!/^[A-Za-z0-9_]{1,64}$/.test(database)) problems.push('ชื่อฐานข้อมูลใช้ได้เฉพาะ A-Z a-z 0-9 _');
    if (['mysql', 'sys', 'information_schema', 'performance_schema', 'metrics_schema', 'test'].includes(database.toLowerCase())) {
      problems.push(`"${database}" เป็นฐานข้อมูลของระบบ/ค่าตัวอย่างของ TiDB — ใช้ dexsin_sneaker (กด Enter ที่ช่องนี้)`);
    }
    if (problems.length) throw new Error(problems.join('\n  • '));
    if (!/tidbcloud\.com$/i.test(host)) console.log(c.warn('  ⚠ HOST ไม่ได้ลงท้ายด้วย tidbcloud.com — ตรวจว่าคัดลอกถูกช่อง'));

    // ทดสอบเชื่อมต่อ (ยังไม่ระบุฐานข้อมูล — db:init จะสร้างให้)
    const db = { host, port: Number(port), user, password, database, timezone: '+07:00', engine: 'tidb', ssl: true, sslCa: '' };
    process.stdout.write('\nกำลังทดสอบเชื่อมต่อ... ');
    let info = null;
    try {
      const mysql = require('mysql2/promise');
      const conn = await mysql.createConnection({ ...connectionOptions(db, { withDatabase: false }), connectTimeout: 15000 });
      const [[row]] = await conn.query('SELECT VERSION() AS v');
      await conn.end();
      info = parseServerVersion(row.v);
      console.log(info.flavor === 'TiDB' ? c.ok(`✔ ${info.flavor} ${info.version}`) : c.warn(`เชื่อมต่อได้ แต่เป็น ${info.flavor} ${info.version}`));
    } catch (error) {
      console.log(c.fail(`✘ ${error.code || ''} ${error.message}`));
      console.log(c.dim('  ตรวจ HOST / USERNAME / PASSWORD อีกครั้ง · ถ้าเพิ่ง Generate Password ให้ใช้รหัสล่าสุด'));
    }

    const { content, from } = baseContent();
    if (blobToken && !/^vercel_blob_rw_/.test(blobToken)) console.log(c.warn('  ⚠ token ของ Blob ควรขึ้นต้นด้วย vercel_blob_rw_ — ตรวจว่าคัดลอกครบ'));
    const out = setKeys(content, {
      DB_ENGINE: 'tidb', DB_HOST: host, DB_PORT: port, DB_USER: user, DB_PASSWORD: password, DB_NAME: database, DB_SSL: 'true',
      ...(blobToken ? { STORAGE_DRIVER: 'blob', BLOB_READ_WRITE_TOKEN: blobToken } : {}),
    });
    fs.writeFileSync(TARGET, out, { mode: 0o600 });
    console.log(c.ok(`\n✔ เขียน .env.tidb แล้ว`) + c.dim(` (ค่าอื่นคัดลอกจาก ${from})`));
    if (!info) { console.log(c.warn('  ยังเชื่อมต่อไม่ได้ — แก้ค่าแล้วรัน npm run setup:tidb อีกครั้ง')); process.exitCode = 1; return; }
    console.log('\nขั้นต่อไป (cmd):');
    console.log('  set DX_ENV_FILE=.env.tidb');
    console.log('  npm run db:init:demo');
    console.log('  npm run db:check');
    console.log('  npm run test:integration');
    console.log('  npm run test:stock-race');
    if (blobToken) console.log('  npm run check:blob');
    console.log('  set DX_ENV_FILE=');
  } finally {
    rl.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(c.fail(`\n✘ ${error.message}`));
    process.exitCode = 1;
  });
}

module.exports = { envValue, setKeys, parseUrl, readEnvFile };
