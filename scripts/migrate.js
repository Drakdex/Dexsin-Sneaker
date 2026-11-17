'use strict';

/**
 * scripts/migrate.js
 * ---------------------------------------------------------------------------
 * Migration runner — อัปเกรด/ย้อนโครงสร้างฐานข้อมูลโดยรักษาข้อมูลเดิม
 *
 *   npm run db:migrate:status                 ดูสถานะ
 *   npm run db:migrate                        รัน migration ที่ค้างทั้งหมด (up)
 *   npm run db:migrate -- --backup            สำรองด้วย mysqldump ก่อนรัน (แนะนำ)
 *   npm run db:migrate -- --dry-run           แสดงสิ่งที่จะรันโดยไม่แก้ฐานข้อมูล
 *   npm run db:migrate:down -- 002            ย้อน migration ล่าสุด (ต้องระบุเวอร์ชัน)
 *   เพิ่ม --yes เพื่อข้ามการยืนยัน
 *
 * ไฟล์: database/migrations/NNN_name.up.sql และ NNN_name.down.sql
 * ประวัติ: ตาราง schema_migrations (version, name, checksum, applied_at)
 *
 * ข้อควรรู้: MySQL/MariaDB ทำ DDL (ALTER/CREATE/DROP) แบบ auto-commit
 *   → migration ที่มี DDL ไม่สามารถ rollback อัตโนมัติได้ถ้าล้มกลางทาง
 *   → runner จึง: (1) ตรวจเงื่อนไขก่อนเริ่ม (2) แนะนำ/ทำ backup (3) ตรวจ guard ใน SQL ก่อนแก้โครงสร้าง
 *     (4) ถ้าล้ม จะบอกว่าคำสั่งไหนผ่านไปแล้ว และวิธีกู้คืน
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { connect, serverInfo, tableExists, runStatements, config } = require('./lib/db-connect');
const { readSqlFile } = require('./lib/sql-file');
const { hasFlag, positionalArgs, confirm, c, banner } = require('./lib/cli');

const MIGRATIONS_DIR = path.join(config.rootDir, 'database', 'migrations');
const BACKUP_DIR = path.join(config.rootDir, 'storage', 'backups');

function listMigrations() {
  return fs.readdirSync(MIGRATIONS_DIR)
    .map((f) => f.match(/^(\d{3})_([a-z0-9_]+)\.up\.sql$/))
    .filter(Boolean)
    .map((m) => ({
      version: m[1],
      name: m[2],
      upFile: path.join(MIGRATIONS_DIR, `${m[1]}_${m[2]}.up.sql`),
      downFile: path.join(MIGRATIONS_DIR, `${m[1]}_${m[2]}.down.sql`),
    }))
    .sort((a, b) => a.version.localeCompare(b.version));
}

async function ensureMigrationsTable(conn) {
  await conn.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version     VARCHAR(50)  NOT NULL,
      name        VARCHAR(150) NOT NULL,
      checksum    CHAR(64)     NULL COMMENT 'SHA-256 ของไฟล์ .up.sql',
      applied_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (version)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
}

async function appliedMigrations(conn) {
  const [rows] = await conn.query('SELECT version, name, checksum, applied_at FROM schema_migrations ORDER BY version');
  return new Map(rows.map((r) => [r.version, r]));
}

async function checkDirectives(conn, directives) {
  const problems = [];
  for (const t of directives.requireTables) if (!(await tableExists(conn, t))) problems.push(`ต้องมีตาราง ${t}`);
  for (const t of directives.forbidTables) if (await tableExists(conn, t)) problems.push(`ต้องไม่มีตาราง ${t}`);
  return problems;
}

function backupDatabase() {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(BACKUP_DIR, `${config.db.database}-${stamp}.sql`);
    const out = fs.createWriteStream(file);
    const child = spawn('mysqldump', [
      `--host=${config.db.host}`, `--port=${config.db.port}`, `--user=${config.db.user}`,
      '--single-transaction', '--routines', '--triggers', '--default-character-set=utf8mb4',
      config.db.database,
    ], { env: { ...process.env, MYSQL_PWD: config.db.password } });
    let stderr = '';
    child.stdout.pipe(out);
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (err) => reject(new Error(
      err.code === 'ENOENT'
        ? 'ไม่พบคำสั่ง mysqldump ใน PATH (XAMPP: C:\\xampp\\mysql\\bin) — สำรองด้วย phpMyAdmin › Export แทนได้'
        : err.message,
    )));
    child.on('close', (code) => {
      if (code === 0) resolve(file);
      else reject(new Error(`mysqldump ล้มเหลว (code ${code}): ${stderr.trim()}`));
    });
  });
}

async function status(conn) {
  const applied = await appliedMigrations(conn);
  const all = listMigrations();
  const legacyV1 = applied.size === 0 && (await tableExists(conn, 'product_sizes'));
  console.log(`ฐานข้อมูล : ${config.db.database}`);
  if (legacyV1) console.log(c.warn('ตรวจพบโครงสร้าง v1 (ก่อนรองรับหลายสี) — ต้องรัน migration'));
  for (const m of all) {
    const row = applied.get(m.version);
    let note = '';
    if (row && row.checksum) {
      const { checksum } = readSqlFile(m.upFile);
      if (checksum !== row.checksum) note = c.warn('  ⚠ ไฟล์ถูกแก้ไขหลังจากรันแล้ว');
    }
    const when = row ? c.dim(` (${row.checksum ? 'migrated' : 'fresh install'} ${new Date(row.applied_at).toLocaleString('th-TH')})`) : '';
    console.log(`  ${row ? c.ok('✔ applied') : c.warn('… pending')}  ${m.version}_${m.name}${when}${note}`);
  }
  return { applied, all };
}

async function up(conn) {
  const { applied, all } = await status(conn);
  const pending = all.filter((m) => !applied.has(m.version));
  if (pending.length === 0) { console.log(c.ok('\nฐานข้อมูลเป็นเวอร์ชันล่าสุดแล้ว')); return; }

  // ตรวจเงื่อนไขของ migration แรกก่อนสำรอง/ยืนยัน (ไฟล์ถัดไปตรวจอีกครั้งก่อนรันแต่ละไฟล์)
  const firstProblems = await checkDirectives(conn, readSqlFile(pending[0].upFile).directives);
  if (firstProblems.length) {
    throw new Error(`${pending[0].version}_${pending[0].name}: เงื่อนไขก่อนรันไม่ผ่าน — ${firstProblems.join(', ')}\n`
      + '  (ฐานข้อมูลอาจถูกแก้ไขด้วยมือ หรือ migration ก่อนหน้าล้มกลางทาง — ดู README หัวข้อ "กู้คืน migration")');
  }
  console.log(`\nจะรัน ${pending.length} migration: ${pending.map((m) => m.version).join(', ')}`);
  if (hasFlag('dry-run')) {
    for (const m of pending) console.log(`  ${m.version}_${m.name}: ${readSqlFile(m.upFile).statements.length} คำสั่ง`);
    console.log(c.dim('(dry-run — ไม่ได้แก้ไขฐานข้อมูล)'));
    return;
  }

  if (hasFlag('backup')) {
    process.stdout.write('กำลังสำรองฐานข้อมูลด้วย mysqldump... ');
    const file = await backupDatabase();
    console.log(c.ok(`✔ ${path.relative(config.rootDir, file)}`));
  } else {
    console.log(c.warn('แนะนำให้สำรองข้อมูลก่อน: npm run db:migrate -- --backup  (หรือ phpMyAdmin › Export)'));
  }
  if (!(await confirm('ยืนยันการ migrate'))) { console.log('ยกเลิก'); process.exitCode = 1; return; }

  for (const m of pending) {
    const file = readSqlFile(m.upFile);
    const problems = await checkDirectives(conn, file.directives);
    if (problems.length) throw new Error(`${m.version}_${m.name}: เงื่อนไขก่อนรันไม่ผ่าน — ${problems.join(', ')}`);
    process.stdout.write(`▶ ${m.version}_${m.name} `);
    try {
      await runStatements(conn, file.statements, `${m.version}_${m.name}.up.sql`, (i, n) => {
        if (i % 5 === 0 || i === n) process.stdout.write('.');
      });
    } catch (error) {
      console.log(c.fail(' ✘'));
      console.error(c.fail(error.message));
      console.error(c.warn(
        `\nคำสั่งที่ 1–${error.statementIndex} รันไปแล้ว (DDL ของ MySQL ย้อนอัตโนมัติไม่ได้)\n`
        + '  วิธีกู้คืน: นำเข้าไฟล์ backup ที่สำรองไว้ แล้วแก้ปัญหาก่อนรันใหม่\n'
        + '  migration 001 สร้างตารางสำรอง _bak001_products / _bak001_product_sizes ไว้ด้วย',
      ));
      process.exitCode = 1;
      return;
    }
    await conn.query('INSERT INTO schema_migrations (version, name, checksum) VALUES (?, ?, ?)', [m.version, m.name, file.checksum]);
    console.log(c.ok(` ✔ ${file.statements.length} คำสั่ง`));
  }
  console.log(c.ok('\n✅ Migration สำเร็จ — ตรวจสอบต่อด้วย: npm run db:check'));
}

async function down(conn, version) {
  if (!version || !/^\d{3}$/.test(version)) throw new Error('ระบุเวอร์ชันที่ต้องการย้อน เช่น npm run db:migrate:down -- 002');
  const applied = await appliedMigrations(conn);
  const latest = [...applied.keys()].sort().pop();
  if (!applied.has(version)) throw new Error(`migration ${version} ยังไม่ได้ถูกรัน`);
  if (version !== latest) throw new Error(`ย้อนได้ทีละขั้นจากล่าสุดเท่านั้น — ต้องย้อน ${latest} ก่อน`);
  const m = listMigrations().find((x) => x.version === version);
  if (!m || !fs.existsSync(m.downFile)) throw new Error(`ไม่พบไฟล์ rollback ของ ${version}`);

  const file = readSqlFile(m.downFile);
  const problems = await checkDirectives(conn, file.directives);
  if (problems.length) throw new Error(`เงื่อนไขก่อน rollback ไม่ผ่าน — ${problems.join(', ')}`);

  console.log(`\nจะย้อน ${m.version}_${m.name} (${file.statements.length} คำสั่ง)`);
  if (hasFlag('dry-run')) { console.log(c.dim('(dry-run — ไม่ได้แก้ไขฐานข้อมูล)')); return; }
  if (hasFlag('backup')) {
    process.stdout.write('กำลังสำรองฐานข้อมูลด้วย mysqldump... ');
    console.log(c.ok(`✔ ${path.relative(config.rootDir, await backupDatabase())}`));
  }
  if (!(await confirm(c.warn('ยืนยันการ rollback (ข้อมูลที่ v เก่าเก็บไม่ได้จะหายไป)')))) { console.log('ยกเลิก'); process.exitCode = 1; return; }

  try {
    await runStatements(conn, file.statements, `${m.version}_${m.name}.down.sql`);
  } catch (error) {
    const guard = error.cause && /chk_mig\d+_guard/.test(error.cause.sqlMessage || '');
    if (guard) {
      console.error(c.fail('\n✘ Rollback ถูกระงับโดย guard — ยังไม่มีการแก้ไขโครงสร้างใด ๆ'));
      console.error('  เหตุผล: ข้อมูลปัจจุบันจะสูญหายถ้าย้อนไปเวอร์ชันเก่า (ดูคอมเมนต์ GUARD ในไฟล์ .down.sql)');
    } else {
      console.error(c.fail(error.message));
    }
    process.exitCode = 1;
    return;
  }
  await conn.query('DELETE FROM schema_migrations WHERE version = ?', [version]);
  console.log(c.ok(`\n✅ ย้อน ${m.version}_${m.name} สำเร็จ`));
}

async function main() {
  const [command = 'status', version] = positionalArgs();
  banner(`Migration · ${command}`);
  const conn = await connect();
  try {
    const info = await serverInfo(conn);
    console.log(`เซิร์ฟเวอร์ : ${info.flavor} ${info.version}`);
    if (!info.supported) throw new Error(`ต้องใช้ ${info.requirement}`);
    await ensureMigrationsTable(conn);
    if (command === 'status') await status(conn);
    else if (command === 'up') await up(conn);
    else if (command === 'down') await down(conn, version);
    else throw new Error(`ไม่รู้จักคำสั่ง "${command}" (ใช้ status | up | down <version>)`);
  } finally {
    await conn.end();
  }
}

main().catch((error) => {
  console.error(c.fail(`\n✘ ${error.message}`));
  process.exitCode = 1;
});
