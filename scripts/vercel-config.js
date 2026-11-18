'use strict';

/**
 * scripts/vercel-config.js — สร้าง vercel.json จากค่าจริงของ server (ไม่ต้องเชื่อมต่อฐานข้อมูล)
 * ---------------------------------------------------------------------------
 *   npm run vercel:config
 *
 * บน Vercel ไฟล์ใน public/ ส่งจาก CDN ไม่ผ่าน Express → header ความปลอดภัยจาก helmet (CSP, HSTS, frame-ancestors ฯลฯ)
 * จะหายไปจากหน้าเว็บ ถ้าไม่ตั้งใน vercel.json สคริปต์นี้เปิด app ในโหมด production ชั่วคราว ขอหน้า HTML 1 หน้า
 * แล้วคัดลอก header ความปลอดภัยทั้งหมดลง vercel.json (tests/unit/vercel-config.test.js ตรวจว่ายังตรงกัน)
 *   + cleanUrls (/about → about.html) · crons (งานรายวัน 02:00 เวลาไทย)
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'vercel.json');

/** header ของ helmet ที่ต้องคัดลอก (อย่างอื่นเช่น Cache-Control / ETag / Content-Type ให้ Vercel จัดการ) */
const SECURITY_HEADERS = Object.freeze([
  'content-security-policy', 'cross-origin-opener-policy', 'cross-origin-resource-policy', 'origin-agent-cluster',
  'referrer-policy', 'strict-transport-security', 'x-content-type-options', 'x-dns-prefetch-control',
  'x-download-options', 'x-frame-options', 'x-permitted-cross-domain-policies', 'x-xss-protection',
]);

const CRON_PATH = '/api/v1/internal/cron/daily';
const CRON_SCHEDULE = '0 19 * * *'; // 19:00 UTC = 02:00 เวลาไทย (Hobby: วันละครั้ง · เวลาเคลื่อนได้ภายในชั่วโมงนั้น)

/** header ความปลอดภัยของหน้า HTML จาก app จริงในโหมด production — รันใน process แยก (ค่า env ไม่ปนกับ process นี้) */
function readSecurityHeaders() {
  const { spawnSync } = require('node:child_process');
  const code = `
    const app = require(process.argv[1]);
    const http = require('node:http');
    const s = app.listen(0, '127.0.0.1', () => {
      http.get({ host: '127.0.0.1', port: s.address().port, path: '/404.html', headers: { 'x-forwarded-proto': 'https' } }, (r) => {
        r.resume(); process.stdout.write(JSON.stringify(r.headers)); s.close(); process.exit(0);
      });
    });`;
  const env = {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
    NODE_ENV: 'production', JWT_SECRET: 'vercel-config-generator-0123456789abcdefghijklmnopqrstuv',
    DX_ENV_FILE: 'none', // ไม่อ่าน .env ของเครื่อง — ใช้ค่า production เริ่มต้นเท่านั้น
    LOG_REQUESTS: 'false',
  };
  const r = spawnSync(process.execPath, ['-e', code, path.join(ROOT, 'server', 'app.js')], { cwd: ROOT, env, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`อ่าน header จาก app ไม่ได้:\n${r.stderr}`);
  const all = JSON.parse(r.stdout);
  return SECURITY_HEADERS.filter((k) => all[k] !== undefined).map((k) => ({ key: k, value: String(all[k]) }));
}

function buildConfig(headers) {
  return {
    $schema: 'https://openapi.vercel.sh/vercel.json',
    // function อยู่สิงคโปร์ ใกล้ TiDB (ap-southeast-1) — ค่าเริ่มต้น iad1 (สหรัฐฯ) ทำให้ทุก query ข้ามมหาสมุทร
    regions: ['sin1'],
    cleanUrls: true,
    headers: [{ source: '/(.*)', headers }],
    crons: [{ path: CRON_PATH, schedule: CRON_SCHEDULE }],
  };
}

function main() {
  const headers = readSecurityHeaders();
  const missing = ['content-security-policy', 'strict-transport-security', 'x-frame-options'].filter((k) => !headers.some((h) => h.key === k));
  if (missing.length) throw new Error(`header สำคัญหายไป: ${missing.join(', ')}`);
  fs.writeFileSync(OUT, `${JSON.stringify(buildConfig(headers), null, 2)}\n`);
  console.log(`✔ เขียน vercel.json แล้ว — header ความปลอดภัย ${headers.length} ตัว · cleanUrls · cron ${CRON_SCHEDULE} → ${CRON_PATH}`);
}

if (require.main === module) main();

module.exports = { readSecurityHeaders, buildConfig, SECURITY_HEADERS, CRON_PATH, CRON_SCHEDULE };
