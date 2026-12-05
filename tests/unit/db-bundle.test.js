'use strict';

/**
 * tests/unit/db-bundle.test.js — ไฟล์ฐานข้อมูลรวม (npm run db:bundle) + ค่าเชื่อมต่อ MySQL/TiDB (server/config/db-options.js)
 *   ไฟล์ใน database/export ต้องตรงกับต้นฉบับ (แก้ database/*.sql แล้วลืม bundle → test ล้ม)
 *   ไฟล์รวมรันได้ทุกคำสั่ง และได้ข้อมูลเท่ากับรัน schema + seed (+ demo) ทีละไฟล์ (ตัวจำลอง InnoDB บน node:sqlite)
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { BUNDLES, buildBundle, OUT_DIR } = require('../../scripts/db-bundle');
const { Engine } = require('../schema/lib/engine');
const { connectionOptions, sessionStatements, parseServerVersion } = require('../../server/config/db-options');

const DB_DIR = path.resolve(__dirname, '../../database');

describe('ไฟล์ฐานข้อมูลรวม (database/export)', () => {
  for (const b of BUNDLES) {
    test(`${b.file}: ตรงกับต้นฉบับ (${b.parts.join(' + ')}) — ถ้าล้มให้รัน npm run db:bundle`, () => {
      const file = path.join(OUT_DIR, b.file);
      assert.ok(fs.existsSync(file), 'ยังไม่ได้ npm run db:bundle');
      // git บน Windows (autocrlf) อาจแปลงเป็น CRLF ตอน checkout — เทียบเนื้อหาแบบไม่สนใจท้ายบรรทัด
      assert.equal(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'), buildBundle(b));
    });

    test(`${b.file}: รันได้ทุกคำสั่ง · ข้อมูลเท่ากับรันทีละไฟล์ทุกตาราง`, () => {
      const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dx-bundle-')), b.file);
      fs.writeFileSync(tmp, buildBundle(b));
      const one = new Engine('bundle');
      one.runFile(tmp);
      const parts = new Engine('parts');
      for (const p of b.parts) parts.runFile(path.join(DB_DIR, p));
      // created_at = เวลาที่รัน (DEFAULT CURRENT_TIMESTAMP) — สองรอบข้ามวินาทีได้ จึงไม่นำมาเทียบ (เดิมทำให้ test ล้มเป็นบางครั้ง)
      const stable = (d) => Object.fromEntries(Object.entries(d).map(([t, rows]) => [t, rows.map(({ created_at: _c, ...r }) => r)]));
      assert.deepEqual(stable(one.dump()), stable(parts.dump()));
      assert.ok(one.one('SELECT COUNT(*) AS n FROM products').n > 0);
      const orders = one.one('SELECT COUNT(*) AS n FROM orders').n;
      assert.equal(orders > 0, b.parts.includes('demo.sql'), 'มีธุรกรรมตัวอย่างเฉพาะไฟล์ demo');
    });
  }

  test('หัวไฟล์: เตือน DROP / ข้อมูลตัวอย่าง / รหัสบัญชีทดสอบ · ตั้ง time_zone ร้าน + sql_mode strict', () => {
    const sql = buildBundle(BUNDLES[0]);
    assert.match(sql, /ฐานข้อมูลว่าง/);
    assert.match(sql, /ข้อมูลตัวอย่าง/);
    assert.match(sql, /เปลี่ยนรหัสผ่าน/);
    assert.match(sql, /SET time_zone = '\+07:00';/);
    assert.match(sql, /SET SESSION sql_mode = 'STRICT_TRANS_TABLES,[^']*ONLY_FULL_GROUP_BY';/);
    assert.doesNotMatch(sql, /CREATE DATABASE|USE `/, 'ผู้ใช้เลือกฐานข้อมูลเอง (โฮสต์ส่วนใหญ่ไม่ให้สร้าง database)');
  });
});

describe('ค่าเชื่อมต่อฐานข้อมูล: MySQL (XAMPP) / TiDB Cloud', () => {
  const base = { host: 'h', port: 4000, user: 'u', password: 'p', database: 'dexsin_sneaker', timezone: '+07:00' };

  test('MySQL: ไม่มี TLS · session เดิม (time_zone + sql_mode) ไม่เปลี่ยน isolation', () => {
    const o = connectionOptions({ ...base, engine: 'mysql', ssl: false });
    assert.equal(o.ssl, undefined);
    assert.equal(o.multipleStatements, false);
    assert.equal(connectionOptions({ ...base, ssl: false }, { withDatabase: false }).database, undefined);
    assert.deepEqual(sessionStatements({ ...base, engine: 'mysql' }, 'X').map(([s]) => s), ['SET time_zone = ?', 'SET SESSION sql_mode = ?']);
  });

  test('TiDB: TLS 1.2+ ตรวจใบรับรอง · pessimistic + READ COMMITTED (ล็อกใน locks.js ได้ผลเหมือน MySQL)', () => {
    const o = connectionOptions({ ...base, engine: 'tidb', ssl: true });
    assert.deepEqual(o.ssl, { minVersion: 'TLSv1.2', rejectUnauthorized: true });
    const s = sessionStatements({ ...base, engine: 'tidb' }, 'X').map(([q]) => q);
    assert.deepEqual(s.slice(-2), ["SET SESSION tidb_txn_mode = 'pessimistic'", "SET SESSION transaction_isolation = 'READ-COMMITTED'"]);
  });

  test('DX_ENV_FILE ชี้ไฟล์ที่ไม่มี → หยุดทันที (ไม่แอบใช้ฐานข้อมูลในเครื่อง) · บอกถ้าเป็น .txt จาก Notepad', () => {
    const { spawnSync } = require('node:child_process');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-envfile-'));
    const run = (file) => spawnSync(process.execPath, ['-e', "require('./server/config/env')"], {
      cwd: path.resolve(__dirname, '../..'), encoding: 'utf8',
      env: { ...process.env, DX_ENV_FILE: file, JWT_SECRET: 'x'.repeat(40) },
    });
    let r = run(path.join(dir, '.env.tidb'));
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /ENV_FILE_MISSING|ไม่พบไฟล์/);
    fs.writeFileSync(path.join(dir, '.env.tidb.txt'), 'DB_ENGINE=tidb\n');
    r = run(path.join(dir, '.env.tidb'));
    assert.match(r.stderr, /Notepad/);
    fs.writeFileSync(path.join(dir, '.env.tidb'), 'DB_ENGINE=tidb\nDB_HOST=x.example\n');
    const env = { ...process.env, DX_ENV_FILE: path.join(dir, '.env.tidb'), JWT_SECRET: 'x'.repeat(40) };
    for (const k of ['DB_HOST', 'DB_ENGINE', 'DB_SSL']) delete env[k]; // loadEnvFile ไม่ทับค่าที่มีอยู่แล้ว
    delete env.FORCE_COLOR; // node --test บน terminal จริงตั้ง FORCE_COLOR → console.log(true) มีรหัสสีติดมา
    // แปลงเป็นข้อความเองด้วย [].join — ไม่ให้ console.log ใส่สีให้ boolean ไม่ว่า terminal จะเป็นแบบไหน
    r = spawnSync(process.execPath, ['-e', "const c=require('./server/config/env');process.stdout.write([c.db.engine,c.db.ssl,c.db.host].join(' ')+'\\n')"], {
      cwd: path.resolve(__dirname, '../..'), encoding: 'utf8', env,
    });
    assert.equal(r.stdout.trim(), 'tidb true x.example', r.stderr);
  });

  test('npm run setup:tidb: แทนค่าใน .env เดิม · รหัสผ่านอักขระพิเศษอ่านกลับได้ตรง · วางลิงก์ mysql:// ได้', () => {
    const { setKeys, parseUrl } = require('../../scripts/setup-tidb');
    const base = 'JWT_SECRET=abc\nDB_HOST=127.0.0.1\nDB_PASSWORD=\n# comment\nSMTP_HOST=\n';
    const pw = "p#a ss'w$r\"d\\x";
    const out = setKeys(base, { DB_ENGINE: 'tidb', DB_HOST: 'gw.tidbcloud.com', DB_PASSWORD: pw });
    assert.match(out, /^JWT_SECRET=abc$/m, 'ค่าอื่นคงเดิม');
    assert.match(out, /^DB_HOST=gw\.tidbcloud\.com$/m);
    assert.match(out, /^DB_ENGINE=tidb$/m, 'key ใหม่ต่อท้าย');
    assert.equal(out.match(/^DB_HOST=/gm).length, 1, 'ไม่ซ้ำ');
    // อ่านกลับด้วย process.loadEnvFile เหมือน server จริง
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-setup-'));
    fs.writeFileSync(path.join(dir, '.env.x'), out);
    const { spawnSync } = require('node:child_process');
    const r = spawnSync(process.execPath, ['-e', `process.loadEnvFile(${JSON.stringify(path.join(dir, '.env.x'))});process.stdout.write(JSON.stringify([process.env.DB_PASSWORD,process.env.DB_HOST]))`], { encoding: 'utf8', env: {} });
    assert.deepEqual(JSON.parse(r.stdout), [pw, 'gw.tidbcloud.com'], r.stderr);
    assert.deepEqual(parseUrl('mysql://2abc.root:S3cr%23t@gateway01.ap.prod.aws.tidbcloud.com:4000/test'),
      { host: 'gateway01.ap.prod.aws.tidbcloud.com', port: '4000', user: '2abc.root', password: 'S3cr#t', database: 'test' });
    assert.equal(parseUrl('gateway01.tidbcloud.com'), null);
    // รันซ้ำ: อ่านค่าเดิมเป็นค่าเริ่มต้น (รวมรหัสที่ใส่เครื่องหมายคำพูด)
    const { readEnvFile } = require('../../scripts/setup-tidb');
    assert.deepEqual(readEnvFile(path.join(dir, '.env.x')).DB_PASSWORD, pw);
    assert.deepEqual(readEnvFile(path.join(dir, 'none')), {});
  });

  test('อ่านเวอร์ชัน: MySQL / MariaDB / TiDB Cloud', () => {
    assert.deepEqual(['8.0.36', '8.0.15'].map((v) => parseServerVersion(v).supported), [true, false]);
    assert.equal(parseServerVersion('10.11.16-MariaDB').flavor, 'MariaDB');
    assert.equal(parseServerVersion('10.3.39-MariaDB').supported, false);
    const t = parseServerVersion('8.0.11-TiDB-v7.5.6-serverless');
    assert.deepEqual([t.flavor, t.supported], ['TiDB', true], 'เดิมอ่านเป็น MySQL 8.0.11 → ไม่รองรับ');
    assert.equal(parseServerVersion('8.0.11-TiDB-v8.5.1').supported, true);
    assert.equal(parseServerVersion('5.7.25-TiDB-v6.5.0').supported, false);
  });
});
