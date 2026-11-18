'use strict';

/**
 * server/config/db-options.js — ค่าการเชื่อมต่อฐานข้อมูลที่ใช้ร่วมกัน (server · สคริปต์ db:* · test:stock-race)
 * ---------------------------------------------------------------------------
 * DB_ENGINE
 *   mysql (ค่าเริ่มต้น) — MySQL 8 / MariaDB 10.11 (XAMPP) · พฤติกรรมเดิมทุกอย่าง
 *   tidb               — TiDB Cloud Starter (ภาษาแบบ MySQL) สำหรับขึ้นออนไลน์คู่กับ Vercel · TLS เปิดเอง (DB_SSL)
 *
 * ทำไม TiDB ต้องใช้ READ COMMITTED
 *   server/services/locks.js ให้คำขอพร้อมกันเข้าแถวด้วย UPDATE เป็นคำสั่งแรกของ transaction แล้วจึง COUNT → INSERT
 *   MySQL (REPEATABLE READ): snapshot เกิดตอน SELECT แรก "หลัง" ได้ล็อก → เห็นข้อมูลที่อีกคำขอ commit แล้ว
 *   TiDB (REPEATABLE READ = snapshot isolation): SELECT ธรรมดาอ่าน snapshot ตั้งแต่ต้น transaction → ยังเห็นข้อมูลเก่า
 *     ทำให้ "นับก่อนแล้วค่อยเพิ่ม" ผ่านพร้อมกันได้อีก (สั่งซื้อซ้ำ · ใช้สิทธิ์เกิน · จองเกินความจุ)
 *   READ COMMITTED (ใช้ได้เฉพาะโหมด pessimistic) อ่านข้อมูลล่าสุดทุกคำสั่ง → ล็อกได้ผลเหมือนบน MySQL
 *   ตรวจจริงด้วย tests/integration/race.test.js บน TiDB (DX_ENV_FILE=.env.tidb npm run test:integration)
 */

const fs = require('node:fs');

/** TLS สำหรับ mysql2 — TiDB Cloud ใช้ใบรับรองจาก CA สาธารณะ (ชุดของ Node ใช้ได้เลย) · DB_SSL_CA = ไฟล์ CA เพิ่มเติม (ไม่บังคับ) */
function sslOptions(db) {
  if (!db.ssl) return undefined;
  const out = { minVersion: 'TLSv1.2', rejectUnauthorized: true };
  if (db.sslCa) out.ca = fs.readFileSync(db.sslCa, 'utf8');
  return out;
}

/** ค่าพื้นฐานของทุกการเชื่อมต่อ (pool / connection เดี่ยว) */
function connectionOptions(db, { withDatabase = true } = {}) {
  const ssl = sslOptions(db);
  return {
    host: db.host,
    port: db.port,
    user: db.user,
    password: db.password,
    database: withDatabase ? db.database : undefined,
    charset: 'utf8mb4',
    timezone: db.timezone,
    decimalNumbers: true,
    multipleStatements: false,
    ...(ssl ? { ssl } : {}),
  };
}

/**
 * คำสั่งตั้งค่า session ที่ต้องรันทุก connection ใหม่ (ตามลำดับ)
 * @returns {Array<[string, any[]]>}
 */
function sessionStatements(db, sqlMode) {
  const out = [
    ['SET time_zone = ?', [db.timezone]],
    ['SET SESSION sql_mode = ?', [sqlMode]],
  ];
  if (db.engine === 'tidb') {
    out.push(["SET SESSION tidb_txn_mode = 'pessimistic'", []]);
    out.push(["SET SESSION transaction_isolation = 'READ-COMMITTED'", []]);
  }
  return out;
}

/**
 * ชนิด/เวอร์ชันจาก SELECT VERSION()
 *   MySQL "8.0.36" · MariaDB "10.11.16-MariaDB" · TiDB "8.0.11-TiDB-v7.5.6-serverless"
 * TiDB ต้อง 7.5 ขึ้นไป (FOREIGN KEY บังคับใช้ตั้งแต่ 6.6 · READ COMMITTED แบบ pessimistic)
 * หมายเหตุ TiDB: CHECK constraint ถูกอ่านแต่ไม่บังคับ เว้นแต่เปิด tidb_enable_check_constraint — server ตรวจค่าก่อนบันทึกอยู่แล้ว
 */
function parseServerVersion(raw) {
  const version = String(raw || '');
  const num = (s) => {
    const [a, b, c] = String(s).split(/[.-]/).map((n) => parseInt(n, 10));
    return (a || 0) * 10000 + (b || 0) * 100 + (c || 0);
  };
  const tidb = /TiDB-v(\d+\.\d+(?:\.\d+)?)/i.exec(version);
  if (tidb) return { version, flavor: 'TiDB', supported: num(tidb[1]) >= 70500, requirement: 'TiDB 7.5 ขึ้นไป' };
  if (/mariadb/i.test(version)) return { version, flavor: 'MariaDB', supported: num(version) >= 100400, requirement: 'MariaDB 10.4 ขึ้นไป' };
  return { version, flavor: 'MySQL', supported: num(version) >= 80016, requirement: 'MySQL 8.0.16 ขึ้นไป' };
}

module.exports = { connectionOptions, sessionStatements, sslOptions, parseServerVersion };
