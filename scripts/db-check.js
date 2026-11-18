'use strict';

/**
 * scripts/db-check.js
 * ---------------------------------------------------------------------------
 * ตรวจฐานข้อมูล MySQL จริงบนเครื่อง ว่าตรงกับ database/schema.sql และข้อมูลถูกต้องตามกฎธุรกิจ
 *
 *   npm run db:check
 *
 * ตรวจ: เวอร์ชันเซิร์ฟเวอร์, charset, ตาราง/วิวครบ, InnoDB, FK / UNIQUE / CHECK ครบตามชื่อใน schema.sql,
 *       schema_migrations, กฎความถูกต้องของข้อมูล 14 ข้อ, ผู้ดูแลระบบ
 * exit code 1 ถ้ามีข้อใดไม่ผ่าน
 */

const path = require('node:path');
const { connect, serverInfo, config } = require('./lib/db-connect');
const { readSqlFile } = require('./lib/sql-file');
const { INTEGRITY_CHECKS } = require('./lib/integrity-checks');
const { EXPECTED_TABLES, EXPECTED_VIEWS, REQUIRED_SCHEMA_VERSION } = require('../server/config/constants');
const { c, banner } = require('./lib/cli');

let failed = 0;
let warned = 0;
function pass(msg) { console.log(`  ${c.ok('✔')} ${msg}`); }
function fail(msg, detail) { failed += 1; console.log(`  ${c.fail('✘')} ${msg}${detail ? `\n      ${c.dim(detail)}` : ''}`); }
function warn(msg) { warned += 1; console.log(`  ${c.warn('!')} ${msg}`); }

function expectedConstraints() {
  const { content } = readSqlFile(path.join(config.rootDir, 'database', 'schema.sql'));
  const names = (re) => [...content.matchAll(re)].map((m) => m[1]);
  return {
    fk: new Set(names(/CONSTRAINT\s+(\w+)\s+FOREIGN KEY/g)),
    check: new Set(names(/CONSTRAINT\s+(\w+)\s+CHECK/g)),
    unique: new Set(names(/UNIQUE KEY\s+(\w+)/g)),
  };
}

async function main() {
  banner('Database Check');
  const conn = await connect();
  try {
    console.log(c.bold('\n[1] เซิร์ฟเวอร์และการตั้งค่า'));
    const info = await serverInfo(conn);
    if (info.supported) pass(`${info.flavor} ${info.version}`);
    else fail(`${info.flavor} ${info.version} — ต้องใช้ ${info.requirement}`);
    const [[db]] = await conn.query(
      'SELECT DEFAULT_CHARACTER_SET_NAME cs, DEFAULT_COLLATION_NAME co FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = DATABASE()',
    );
    if (db.cs === 'utf8mb4') pass(`charset ${db.cs} / ${db.co}`); else fail(`charset ของฐานข้อมูลเป็น ${db.cs} (ต้องเป็น utf8mb4)`);
    const [[mode]] = await conn.query('SELECT @@SESSION.sql_mode m, @@SESSION.time_zone tz');
    if (/STRICT_TRANS_TABLES/.test(mode.m)) pass(`strict mode เปิดอยู่, time_zone ${mode.tz}`); else fail('sql_mode ไม่ใช่ strict');

    console.log(c.bold('\n[2] ตารางและวิว'));
    const [tables] = await conn.query(
      "SELECT TABLE_NAME n, ENGINE e FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'",
    );
    const tableSet = new Map(tables.map((t) => [t.n, t.e]));
    const missing = EXPECTED_TABLES.filter((t) => !tableSet.has(t));
    if (missing.length === 0) pass(`ตารางครบ ${EXPECTED_TABLES.length} ตาราง`); else fail(`ขาดตาราง: ${missing.join(', ')}`);
    if (tableSet.has('product_sizes')) fail('ยังมีตาราง product_sizes (v1) — รัน npm run db:migrate');
    const extra = [...tableSet.keys()].filter((t) => !EXPECTED_TABLES.includes(t));
    const backups = extra.filter((t) => /^_bak|^_mig/.test(t));
    const unknown = extra.filter((t) => !/^_bak|^_mig/.test(t) && t !== 'product_sizes');
    if (backups.length) warn(`ตารางสำรองจาก migration: ${backups.join(', ')} (ลบได้เมื่อมั่นใจว่าไม่ต้องย้อนกลับ)`);
    if (unknown.length) warn(`ตารางที่ไม่อยู่ใน schema: ${unknown.join(', ')}`);
    const notInno = [...tableSet].filter(([n, e]) => EXPECTED_TABLES.includes(n) && e !== 'InnoDB').map(([n]) => n);
    if (notInno.length === 0) pass('ทุกตารางใช้ InnoDB'); else fail(`ตารางที่ไม่ใช่ InnoDB: ${notInno.join(', ')}`);
    const [views] = await conn.query('SELECT TABLE_NAME n FROM information_schema.VIEWS WHERE TABLE_SCHEMA = DATABASE()');
    const viewSet = new Set(views.map((v) => v.n));
    const missingViews = EXPECTED_VIEWS.filter((v) => !viewSet.has(v));
    if (missingViews.length === 0) pass(`วิวครบ ${EXPECTED_VIEWS.length} วิว`); else fail(`ขาดวิว: ${missingViews.join(', ')}`);
    for (const v of EXPECTED_VIEWS.filter((x) => viewSet.has(x))) {
      try { await conn.query(`SELECT * FROM \`${v}\` LIMIT 1`); } catch (e) { fail(`วิว ${v} ใช้งานไม่ได้`, e.message); }
    }

    console.log(c.bold('\n[3] Constraints เทียบกับ database/schema.sql'));
    const expected = expectedConstraints();
    const [cons] = await conn.query(
      `SELECT CONSTRAINT_NAME n, CONSTRAINT_TYPE t FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME NOT LIKE '\\_bak%' AND TABLE_NAME NOT LIKE '\\_mig%'`,
    );
    const actual = {
      fk: new Set(cons.filter((x) => x.t === 'FOREIGN KEY').map((x) => x.n)),
      check: new Set(cons.filter((x) => x.t === 'CHECK').map((x) => x.n)),
      unique: new Set(cons.filter((x) => x.t === 'UNIQUE').map((x) => x.n)),
    };
    // TiDB ไม่แสดง CHECK ใน TABLE_CONSTRAINTS — อ่านจาก TIDB_CHECK_CONSTRAINTS แทน (มีชื่อตารางให้กรอง _bak/_mig ได้)
    if (info.flavor === 'TiDB') {
      const [checks] = await conn.query(
        `SELECT CONSTRAINT_NAME n FROM information_schema.TIDB_CHECK_CONSTRAINTS
          WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME NOT LIKE '\\_bak%' AND TABLE_NAME NOT LIKE '\\_mig%'`,
      );
      for (const r of checks) actual.check.add(r.n);
      const [[flag]] = await conn.query("SHOW GLOBAL VARIABLES LIKE 'tidb_enable_check_constraint'");
      if (!flag || String(flag.Value).toUpperCase() !== 'ON') {
        fail('TiDB: tidb_enable_check_constraint ปิดอยู่ — CHECK ไม่ถูกบังคับ (รัน db:init ใหม่ หรือ SET GLOBAL tidb_enable_check_constraint = ON)');
      }
    }
    for (const [type, label] of [['fk', 'Foreign Keys'], ['unique', 'UNIQUE'], ['check', 'CHECK']]) {
      const miss = [...expected[type]].filter((n) => !actual[type].has(n));
      const more = [...actual[type]].filter((n) => !expected[type].has(n));
      if (miss.length === 0) pass(`${label}: ${expected[type].size}/${expected[type].size}`);
      else fail(`${label}: ขาด ${miss.length} รายการ`, miss.join(', '));
      if (more.length) warn(`${label} ที่ไม่อยู่ใน schema.sql: ${more.join(', ')}`);
    }

    console.log(c.bold('\n[4] เวอร์ชันโครงสร้าง (schema_migrations)'));
    const [mig] = await conn.query('SELECT version, name FROM schema_migrations ORDER BY version');
    const versions = mig.map((m) => m.version);
    if (versions.includes(REQUIRED_SCHEMA_VERSION)) pass(`เวอร์ชัน: ${mig.map((m) => `${m.version}_${m.name}`).join(', ')}`);
    else fail(`ต้องการ migration ${REQUIRED_SCHEMA_VERSION} — รัน npm run db:migrate`);

    console.log(c.bold('\n[5] ความถูกต้องของข้อมูล'));
    for (const check of INTEGRITY_CHECKS) {
      try {
        const [rows] = await conn.query(check.sql);
        if (rows.length === 0) pass(check.name);
        else fail(check.name, `พบ ${rows.length} รายการผิด เช่น ${JSON.stringify(rows.slice(0, 3))}`);
      } catch (e) {
        fail(check.name, e.message);
      }
    }

    console.log(c.bold('\n[6] ข้อมูลสรุป'));
    const [[s]] = await conn.query(`SELECT
      (SELECT COUNT(*) FROM users WHERE role = 'admin' AND status = 'active') admins,
      (SELECT COUNT(*) FROM users WHERE role = 'member') members,
      (SELECT COUNT(*) FROM brands) brands, (SELECT COUNT(*) FROM categories) categories,
      (SELECT COUNT(*) FROM products) products, (SELECT COUNT(*) FROM product_colors) colors,
      (SELECT COUNT(*) FROM product_variants) variants,
      (SELECT COALESCE(SUM(quantity_on_hand), 0) FROM inventory) on_hand,
      (SELECT COUNT(*) FROM orders) orders, (SELECT COUNT(*) FROM bookings) bookings`);
    if (s.admins > 0) pass(`ผู้ดูแลระบบที่ใช้งานได้: ${s.admins}`); else fail('ไม่มีบัญชี admin — รัน npm run admin:create');
    console.log(c.dim(`      สมาชิก ${s.members} · แบรนด์ ${s.brands} · หมวด ${s.categories} · สินค้า ${s.products} · สี ${s.colors} · SKU ${s.variants} · สต็อกรวม ${s.on_hand} คู่ · คำสั่งซื้อ ${s.orders} · การจอง ${s.bookings}`));
    const [[defaultAdmin]] = await conn.query("SELECT COUNT(*) n FROM users WHERE email = 'admin@dexsin.local'");
    if (defaultAdmin.n > 0) warn('ยังมีบัญชีทดสอบ admin@dexsin.local — เปลี่ยนรหัสผ่านหรือลบก่อนใช้งานจริง');
  } finally {
    await conn.end();
  }

  console.log('');
  if (failed === 0) console.log(c.ok(`✅ ผ่านทั้งหมด${warned ? ` (คำเตือน ${warned} รายการ)` : ''}`));
  else { console.log(c.fail(`✘ ไม่ผ่าน ${failed} รายการ`)); process.exitCode = 1; }
}

main().catch((error) => {
  console.error(c.fail(`\n✘ ${error.message}`));
  process.exitCode = 1;
});
