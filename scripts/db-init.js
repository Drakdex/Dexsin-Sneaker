'use strict';

/**
 * scripts/db-init.js
 * ---------------------------------------------------------------------------
 * ติดตั้งฐานข้อมูลใหม่: สร้าง database → schema.sql → seed.sql (→ demo.sql)
 *
 *   npm run db:init              ติดตั้งใหม่ (หยุดถ้าฐานข้อมูลมีตารางอยู่แล้ว)
 *   npm run db:init:demo         ติดตั้งใหม่ + ธุรกรรมตัวอย่าง (demo.sql)
 *   node scripts/db-init.js --force [--yes]   ล้างของเดิมแล้วติดตั้งใหม่ (ข้อมูลเดิมหายทั้งหมด!)
 *
 * ฐานข้อมูลที่มีข้อมูลจริงอยู่แล้ว ห้ามใช้สคริปต์นี้ — ให้ใช้ npm run db:migrate
 */

const path = require('node:path');
const { connect, serverInfo, runStatements, config } = require('./lib/db-connect');
const { readSqlFile } = require('./lib/sql-file');
const { hasFlag, confirm, c, banner } = require('./lib/cli');

const DB_DIR = path.join(config.rootDir, 'database');

async function main() {
  banner('Database Init');
  const withDemo = hasFlag('with-demo');
  const force = hasFlag('force');
  const dbName = config.db.database; // ผ่าน regex ^[A-Za-z0-9_]+$ ใน env.js แล้ว จึงใส่ใน backtick ได้อย่างปลอดภัย

  let conn = await connect({ withDatabase: false });
  try {
    const info = await serverInfo(conn);
    console.log(`เซิร์ฟเวอร์ : ${info.flavor} ${info.version}`);
    if (!info.supported) {
      throw new Error(`เวอร์ชันฐานข้อมูลไม่รองรับ — ต้องใช้ ${info.requirement} (ต้องการ CHECK constraint)`);
    }
    // TiDB: CHECK constraint ถูกอ่านแต่ไม่สร้าง/ไม่บังคับ จนกว่าจะเปิด tidb_enable_check_constraint (ค่า GLOBAL)
    // ต้องเปิดก่อน CREATE TABLE และค่าใหม่มีผลกับ connection ใหม่ → เปิดแล้วเชื่อมต่อใหม่
    if (info.flavor === 'TiDB') {
      try {
        await conn.query('SET GLOBAL tidb_enable_check_constraint = ON');
        await conn.end();
        conn = await connect({ withDatabase: false });
        console.log(c.ok('TiDB        : เปิดการบังคับ CHECK constraint แล้ว (tidb_enable_check_constraint = ON)'));
      } catch (error) {
        console.log(c.warn(`TiDB        : เปิด CHECK constraint ไม่ได้ (${error.message}) — ติดตั้งต่อได้ แต่ db:check จะฟ้องว่า CHECK ขาด`));
      }
    }

    const [[existing]] = await conn.query(
      'SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?',
      [dbName],
    );
    if (existing.n > 0) {
      if (!force) {
        console.log(c.warn(`\nฐานข้อมูล "${dbName}" มีอยู่แล้ว (${existing.n} ตาราง/วิว) — หยุดเพื่อป้องกันข้อมูลหาย`));
        console.log('  • อัปเกรดฐานข้อมูลเดิมโดยรักษาข้อมูล : npm run db:migrate');
        console.log('  • ล้างทั้งหมดแล้วติดตั้งใหม่ (ข้อมูลหาย) : node scripts/db-init.js --force');
        process.exitCode = 1;
        return;
      }
      const ok = await confirm(c.fail(`⚠ จะลบข้อมูลทั้งหมดในฐานข้อมูล "${dbName}"`), { expected: dbName });
      if (!ok) { console.log('ยกเลิก'); process.exitCode = 1; return; }
    }

    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await conn.query(`USE \`${dbName}\``);

    const files = ['schema.sql', 'seed.sql', ...(withDemo ? ['demo.sql'] : [])];
    for (const file of files) {
      const { statements } = readSqlFile(path.join(DB_DIR, file));
      process.stdout.write(`กำลังรัน ${file.padEnd(11)} `);
      const started = Date.now();
      await runStatements(conn, statements, file);
      console.log(c.ok(`✔ ${statements.length} คำสั่ง (${Date.now() - started} ms)`));
    }

    const [summary] = await conn.query(`
      SELECT (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE') AS tables,
             (SELECT COUNT(*) FROM information_schema.VIEWS  WHERE TABLE_SCHEMA = DATABASE()) AS views,
             (SELECT COUNT(*) FROM products) AS products,
             (SELECT COUNT(*) FROM product_variants) AS variants,
             (SELECT COUNT(*) FROM users) AS users`);
    const s = summary[0];
    console.log(c.ok(`\n✅ ติดตั้งเสร็จ: ${s.tables} ตาราง, ${s.views} วิว, ${s.products} สินค้า, ${s.variants} SKU, ${s.users} ผู้ใช้`));
    console.log(c.dim('   ข้อมูลสินค้า/ราคา/สต็อกเป็นข้อมูลตัวอย่าง — ดูรายละเอียดใน database/seed.sql'));
    console.log('   ขั้นต่อไป: npm run db:check');
  } finally {
    await conn.end();
  }
}

main().catch((error) => {
  console.error(c.fail(`\n✘ ${error.message}`));
  process.exitCode = 1;
});
