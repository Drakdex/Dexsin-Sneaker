'use strict';

/**
 * server/config/env.js
 * ---------------------------------------------------------------------------
 * โหลดและตรวจสอบค่า Environment ทั้งหมดของระบบในที่เดียว
 * - อ่านไฟล์ .env ด้วย process.loadEnvFile (Node.js 22+) — ไม่ต้องใช้ dotenv
 * - ค่าที่ตั้งไว้ใน environment จริงมีลำดับความสำคัญสูงกว่าไฟล์ .env
 * - ตรวจค่าที่จำเป็น ถ้าผิดพลาดจะหยุดระบบพร้อมข้อความบอกวิธีแก้
 * - ค่า secret ทั้งหมดอยู่ฝั่ง server เท่านั้น ห้ามส่งไป frontend
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
// DX_ENV_FILE=.env.tidb → อ่านไฟล์ค่าตั้งอื่นแทน .env (เช่น ทดสอบกับ TiDB Cloud โดยไม่แตะค่าของ XAMPP)
// DX_ENV_FILE=none → ไม่อ่านไฟล์เลย ใช้เฉพาะ environment จริง (สคริปต์สร้าง vercel.json)
const NO_ENV_FILE = process.env.DX_ENV_FILE === 'none';
const ENV_FILE = path.resolve(ROOT_DIR, NO_ENV_FILE ? '.env.__none__' : (process.env.DX_ENV_FILE || '.env'));

// ตั้ง DX_ENV_FILE แต่ไม่มีไฟล์ → หยุดทันที (เดิมเงียบแล้วใช้ค่าเริ่มต้น = MySQL ของ XAMPP บนเครื่อง
// ทำให้คำสั่งที่ตั้งใจรันกับฐานข้อมูลอื่น เช่น TiDB ไปทำงานกับฐานข้อมูลในเครื่องแทน)
if (process.env.DX_ENV_FILE && !NO_ENV_FILE && !fs.existsSync(ENV_FILE)) {
  const txt = fs.existsSync(`${ENV_FILE}.txt`)
    ? `\n  พบไฟล์ "${path.basename(ENV_FILE)}.txt" แทน — Notepad เติม .txt ให้ (Windows ซ่อนนามสกุลไว้) → เปลี่ยนชื่อเป็น "${path.basename(ENV_FILE)}"`
    : '';
  const error = new Error([
    '',
    `DX_ENV_FILE=${process.env.DX_ENV_FILE} แต่ไม่พบไฟล์: ${ENV_FILE}${txt}`,
    '  หยุดเพื่อไม่ให้ไปใช้ฐานข้อมูลในเครื่องแทน — สร้างไฟล์ก่อน หรือล้างค่า (cmd: set DX_ENV_FILE=  ·  PowerShell: Remove-Item Env:DX_ENV_FILE)',
    '',
  ].join('\n'));
  error.code = 'ENV_FILE_MISSING';
  throw error;
}

if (!NO_ENV_FILE && fs.existsSync(ENV_FILE)) {
  if (typeof process.loadEnvFile !== 'function') {
    throw new Error('Dexsin Sneaker ต้องใช้ Node.js 22 ขึ้นไป (ไม่พบ process.loadEnvFile)');
  }
  process.loadEnvFile(ENV_FILE);
}

const env = process.env;
const problems = [];

function str(name, fallback) {
  const value = env[name];
  if (value === undefined || value === '') return fallback;
  return String(value).trim();
}

function int(name, fallback, { min = -Infinity, max = Infinity } = {}) {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    problems.push(`${name} ต้องเป็นจำนวนเต็มระหว่าง ${min} ถึง ${max} (ได้รับ "${raw}")`);
    return fallback;
  }
  return value;
}

function bool(name, fallback) {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const v = String(raw).trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(v)) return true;
  if (['false', '0', 'no', 'off'].includes(v)) return false;
  problems.push(`${name} ต้องเป็น true หรือ false (ได้รับ "${raw}")`);
  return fallback;
}

// Vercel ไม่ได้ตั้ง NODE_ENV ให้ function เสมอไป → บน Vercel ค่าเริ่มต้น = production (cookie Secure, ไม่แสดงรายละเอียด error)
const NODE_ENV = str('NODE_ENV', env.VERCEL ? 'production' : 'development');
if (!['development', 'production', 'test'].includes(NODE_ENV)) {
  problems.push(`NODE_ENV ต้องเป็น development, production หรือ test (ได้รับ "${NODE_ENV}")`);
}
const isProduction = NODE_ENV === 'production';

const PORT = int('PORT', 3000, { min: 1, max: 65535 });
// Vercel: ไม่ตั้ง APP_URL → ใช้โดเมน production ของโปรเจกต์ (VERCEL_PROJECT_PRODUCTION_URL ที่ Vercel ใส่ให้เอง)
const VERCEL_HOST = (h) => (h ? `https://${String(h).replace(/^https?:\/\//, '').replace(/\/+$/, '')}` : '');
const APP_URL = str('APP_URL', VERCEL_HOST(env.VERCEL_PROJECT_PRODUCTION_URL) || `http://localhost:${PORT}`);
let appOrigin = null;
try {
  appOrigin = new URL(APP_URL).origin;
} catch {
  problems.push(`APP_URL ไม่ใช่ URL ที่ถูกต้อง (ได้รับ "${APP_URL}")`);
}

// --- Database ---------------------------------------------------------------
const DB_NAME = str('DB_NAME', 'dexsin_sneaker');
if (!/^[A-Za-z0-9_]{1,64}$/.test(DB_NAME)) {
  problems.push('DB_NAME ใช้ได้เฉพาะ A-Z, a-z, 0-9 และ _ (ไม่เกิน 64 ตัวอักษร)');
}
// ฐานข้อมูลของระบบ — ห้ามใช้ (db:init --force จะลบตารางในนั้น)
const SYSTEM_DBS = ['mysql', 'sys', 'information_schema', 'performance_schema', 'metrics_schema'];
if (SYSTEM_DBS.includes(DB_NAME.toLowerCase())) {
  problems.push(`DB_NAME "${DB_NAME}" เป็นฐานข้อมูลของระบบ ห้ามใช้ — ตั้งเป็น dexsin_sneaker`);
}
const DB_TIMEZONE = str('DB_TIMEZONE', '+07:00');
if (!/^[+-](0\d|1[0-4]):[0-5]\d$/.test(DB_TIMEZONE)) {
  problems.push(`DB_TIMEZONE ต้องอยู่ในรูปแบบ +07:00 (ได้รับ "${DB_TIMEZONE}")`);
}
// mysql = MySQL / MariaDB (XAMPP) · tidb = TiDB Cloud (ขึ้น Vercel) — รายละเอียดใน server/config/db-options.js
const DB_ENGINE = str('DB_ENGINE', 'mysql').toLowerCase();
if (!['mysql', 'tidb'].includes(DB_ENGINE)) problems.push(`DB_ENGINE ต้องเป็น mysql หรือ tidb (ได้รับ "${DB_ENGINE}")`);
const DB_SSL = bool('DB_SSL', DB_ENGINE === 'tidb'); // TiDB Cloud บังคับ TLS
const DB_SSL_CA = str('DB_SSL_CA', '');
if (DB_SSL_CA && !fs.existsSync(path.resolve(ROOT_DIR, DB_SSL_CA))) problems.push(`ไม่พบไฟล์ DB_SSL_CA "${DB_SSL_CA}"`);

// --- Auth -------------------------------------------------------------------
const JWT_SECRET = str('JWT_SECRET', '');
if (!JWT_SECRET) {
  problems.push('ยังไม่ได้ตั้ง JWT_SECRET — รัน "npm run setup:env" เพื่อสร้างไฟล์ .env พร้อม secret แบบสุ่ม');
} else if (JWT_SECRET.length < 32) {
  problems.push('JWT_SECRET ต้องยาวอย่างน้อย 32 ตัวอักษร');
} else if (isProduction && /change|example|secret123|dexsin/i.test(JWT_SECRET)) {
  problems.push('JWT_SECRET ดูเหมือนค่าตัวอย่าง — ห้ามใช้ใน production');
}
const JWT_EXPIRES_IN = str('JWT_EXPIRES_IN', '7d');
if (!/^\d+[smhd]$/.test(JWT_EXPIRES_IN)) {
  problems.push(`JWT_EXPIRES_IN ต้องอยู่ในรูปแบบ เช่น 30m, 12h, 7d (ได้รับ "${JWT_EXPIRES_IN}")`);
}

// --- Email (SMTP) — ไม่บังคับ: ว่าง = ยังไม่เชื่อมต่อ (พัฒนา: ลิงก์รีเซ็ตแสดงใน console · production: ไม่ส่ง) ---
const SMTP_HOST = str('SMTP_HOST', '');
const MAIL_FROM = str('MAIL_FROM', '');
if (SMTP_HOST && !MAIL_FROM) problems.push('ตั้ง SMTP_HOST แล้วต้องตั้ง MAIL_FROM ด้วย เช่น "Dexsin Sneaker <no-reply@ร้านของคุณ.com>"');
if (MAIL_FROM && !/<?[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>?\s*$/.test(MAIL_FROM)) problems.push(`MAIL_FROM ต้องมีอีเมลผู้ส่ง (ได้รับ "${MAIL_FROM}")`);

// --- ที่เก็บไฟล์อัปโหลด — local (ดิสก์) · blob (Vercel Blob: ค่าเริ่มต้นเมื่อรันบน Vercel) — server/services/file-store.js
const STORAGE_DRIVER = str('STORAGE_DRIVER', env.VERCEL ? 'blob' : 'local').toLowerCase();
if (!['local', 'blob'].includes(STORAGE_DRIVER)) problems.push(`STORAGE_DRIVER ต้องเป็น local หรือ blob (ได้รับ "${STORAGE_DRIVER}")`);
const BLOB_READ_WRITE_TOKEN = str('BLOB_READ_WRITE_TOKEN', '');
if (STORAGE_DRIVER === 'blob' && !BLOB_READ_WRITE_TOKEN) {
  problems.push('STORAGE_DRIVER=blob ต้องตั้ง BLOB_READ_WRITE_TOKEN (Vercel → Storage → Blob store แบบ Private → ผูกกับโปรเจกต์)');
}
if (env.VERCEL && STORAGE_DRIVER === 'local') {
  problems.push('รันบน Vercel แต่ STORAGE_DRIVER=local — ไฟล์ที่อัปโหลดจะหายเมื่อ function จบ ให้ใช้ blob');
}

const extraOrigins = [
  ...(str('CORS_EXTRA_ORIGINS', '') ? str('CORS_EXTRA_ORIGINS', '').split(',').map((s) => s.trim()).filter(Boolean) : []),
  // Vercel: URL ของ deployment นี้และของ branch (preview) — บันทึกข้อมูลจากลิงก์ preview ได้ (กัน CSRF ด้วย origin เดียวกันอยู่ดี)
  ...[env.VERCEL_URL, env.VERCEL_BRANCH_URL].map(VERCEL_HOST).filter(Boolean),
];

if (problems.length > 0) {
  const message = [
    '',
    '╔══════════════════════════════════════════════════════════════╗',
    '║  DEXSIN SNEAKER — การตั้งค่า Environment ไม่ถูกต้อง             ║',
    '╚══════════════════════════════════════════════════════════════╝',
    ...problems.map((p) => `  • ${p}`),
    '',
    `  ไฟล์ที่อ่าน: ${fs.existsSync(ENV_FILE) ? ENV_FILE : `(ไม่พบไฟล์ ${path.basename(ENV_FILE)})`}`,
    '  ดูตัวอย่างที่ .env.example',
    '',
  ].join('\n');
  const error = new Error(message);
  error.code = 'CONFIG_INVALID';
  throw error;
}

function durationToMs(value) {
  const n = Number(value.slice(0, -1));
  const unit = value.slice(-1);
  return n * { s: 1000, m: 60000, h: 3600000, d: 86400000 }[unit];
}

const config = Object.freeze({
  env: NODE_ENV,
  isProduction,
  isTest: NODE_ENV === 'test',
  rootDir: ROOT_DIR,
  envFile: fs.existsSync(ENV_FILE) ? path.relative(ROOT_DIR, ENV_FILE) || ENV_FILE : null,
  app: Object.freeze({
    name: 'Dexsin Sneaker',
    port: PORT,
    url: APP_URL,
    origin: appOrigin,
    allowedOrigins: Object.freeze([
      appOrigin,
      `http://localhost:${PORT}`,
      `http://127.0.0.1:${PORT}`,
      ...extraOrigins,
    ].filter((v, i, arr) => v && arr.indexOf(v) === i)),
    // Vercel อยู่หลัง proxy เสมอ (x-forwarded-for เขียนโดย Vercel) — ไม่เปิดจะได้ IP ของ proxy → rate limit รวมทุกคนเป็นก้อนเดียว
    trustProxy: bool('TRUST_PROXY', Boolean(env.VERCEL)),
    onVercel: Boolean(env.VERCEL),
    logRequests: bool('LOG_REQUESTS', !isProduction),
  }),
  db: Object.freeze({
    host: str('DB_HOST', '127.0.0.1'),
    port: int('DB_PORT', 3306, { min: 1, max: 65535 }),
    user: str('DB_USER', 'root'),
    // XAMPP ค่าเริ่มต้นไม่มีรหัสผ่าน จึงอนุญาตค่าว่าง
    password: env.DB_PASSWORD ?? '',
    database: DB_NAME,
    connectionLimit: int('DB_CONNECTION_LIMIT', 10, { min: 1, max: 100 }),
    timezone: DB_TIMEZONE,
    engine: DB_ENGINE,
    ssl: DB_SSL,
    sslCa: DB_SSL_CA ? path.resolve(ROOT_DIR, DB_SSL_CA) : '',
  }),
  auth: Object.freeze({
    jwtSecret: JWT_SECRET,
    jwtExpiresIn: JWT_EXPIRES_IN,
    jwtMaxAgeMs: durationToMs(JWT_EXPIRES_IN),
    cookieName: 'dx_token',
    cookieSecure: bool('COOKIE_SECURE', isProduction),
    passwordResetTtlMinutes: int('PASSWORD_RESET_TTL_MINUTES', 30, { min: 5, max: 1440 }),
  }),
  mail: Object.freeze({
    host: SMTP_HOST,
    port: int('SMTP_PORT', 587, { min: 1, max: 65535 }),
    secure: bool('SMTP_SECURE', false), // true = SMTPS พอร์ต 465 · false = STARTTLS (587)
    user: str('SMTP_USER', ''),
    pass: env.SMTP_PASS ?? '',
    from: MAIL_FROM,
    replyTo: str('MAIL_REPLY_TO', ''),
  }),
  upload: Object.freeze({
    // Vercel รับ body ของคำขอได้ไม่เกิน 4.5 MB → ค่าเริ่มต้นบน Vercel = 4 MB (ไฟล์ใหญ่กว่านี้ Vercel ตัดทิ้งก่อนถึง server)
    maxFileSizeBytes: int('UPLOAD_MAX_MB', env.VERCEL ? 4 : 5, { min: 1, max: 20 }) * 1024 * 1024,
    /** ไฟล์เพลง Intro (MP3/M4A/OGG/WAV) — ใหญ่กว่ารูป */
    maxAudioBytes: int('AUDIO_MAX_MB', env.VERCEL ? 4 : 15, { min: 1, max: 50 }) * 1024 * 1024,
    publicDir: path.join(ROOT_DIR, 'uploads'),
    privateDir: path.join(ROOT_DIR, 'storage', 'private'),
    storage: STORAGE_DRIVER,
    blobToken: BLOB_READ_WRITE_TOKEN,
  }),
  paths: Object.freeze({
    publicDir: path.join(ROOT_DIR, 'public'),
    databaseDir: path.join(ROOT_DIR, 'database'),
  }),
});

module.exports = config;
