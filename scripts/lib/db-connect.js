'use strict';

/**
 * scripts/lib/db-connect.js
 * ---------------------------------------------------------------------------
 * Helper สำหรับสคริปต์ฐานข้อมูล (db-init, migrate, db-check, test-stock-race)
 * ใช้ค่าจาก .env ชุดเดียวกับ server
 */

const mysql = require('mysql2/promise');
const config = require('../../server/config/env');
const { DB_SQL_MODE } = require('../../server/config/constants');
const { connectionOptions, sessionStatements, parseServerVersion } = require('../../server/config/db-options');

/**
 * @param {{ withDatabase?: boolean }} [options]
 */
let announced = false;

async function connect({ withDatabase = true } = {}) {
  if (!announced) {
    announced = true; // บอกทุกครั้งว่ากำลังจะทำงานกับฐานข้อมูลไหน (XAMPP หรือ TiDB) ก่อนเชื่อมต่อ
    console.log(`ไฟล์ค่าตั้ง : ${config.envFile || '(ไม่มีไฟล์ — ใช้ค่าเริ่มต้น)'} → ${config.db.engine} ${config.db.host}:${config.db.port}/${config.db.database}${config.db.ssl ? ' (TLS)' : ''}`);
  }
  let connection;
  try {
    connection = await mysql.createConnection(connectionOptions(config.db, { withDatabase }));
  } catch (error) {
    throw explainConnectionError(error);
  }
  for (const [sql, params] of sessionStatements(config.db, DB_SQL_MODE)) await connection.query(sql, params);
  return connection;
}

function explainConnectionError(error) {
  const hints = {
    ECONNREFUSED: `เชื่อมต่อ MySQL ที่ ${config.db.host}:${config.db.port} ไม่ได้ — MySQL/XAMPP เปิดอยู่หรือไม่?`,
    ER_ACCESS_DENIED_ERROR: `ชื่อผู้ใช้หรือรหัสผ่าน MySQL ไม่ถูกต้อง (DB_USER="${config.db.user}") — ตรวจไฟล์ .env`,
    ER_BAD_DB_ERROR: `ไม่พบฐานข้อมูล "${config.db.database}" — รัน npm run db:init ก่อน`,
    ENOTFOUND: `ไม่พบโฮสต์ "${config.db.host}" — ตรวจ DB_HOST ในไฟล์ .env`,
    ER_SECURE_TRANSPORT_REQUIRED: 'ฐานข้อมูลนี้บังคับเชื่อมต่อแบบเข้ารหัส — ตั้ง DB_SSL=true (TiDB Cloud: DB_ENGINE=tidb เปิดให้เอง)',
  };
  if (!hints[error.code] && /insecure transport|SSL|TLS|certificate/i.test(error.message || '')) {
    hints[error.code] = `เชื่อมต่อแบบเข้ารหัสไม่สำเร็จ: ${error.message} — ตรวจ DB_SSL / DB_SSL_CA`;
  }
  const wrapped = new Error(hints[error.code] || `เชื่อมต่อ MySQL ไม่สำเร็จ: ${error.message}`);
  wrapped.code = error.code;
  wrapped.cause = error;
  return wrapped;
}

/** ข้อมูลเวอร์ชันเซิร์ฟเวอร์ และตรวจว่ารองรับ (MySQL 8.0.16+ / MariaDB 10.4+ / TiDB 7.5+) */
async function serverInfo(connection) {
  const [[row]] = await connection.query('SELECT VERSION() AS version');
  return parseServerVersion(row.version);
}

async function tableExists(connection, name) {
  const [rows] = await connection.query(
    `SELECT 1 FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND TABLE_TYPE = 'BASE TABLE' LIMIT 1`,
    [name],
  );
  return rows.length > 0;
}

/**
 * รันชุดคำสั่ง SQL ทีละคำสั่ง — ถ้าผิดพลาดจะบอกลำดับคำสั่งและข้อความ SQL
 * @param {object} connection
 * @param {string[]} statements
 * @param {string} label
 * @param {(i:number,total:number)=>void} [onProgress]
 */
async function runStatements(connection, statements, label, onProgress) {
  for (let i = 0; i < statements.length; i += 1) {
    try {
      await connection.query(statements[i]);
    } catch (error) {
      const wrapped = new Error(
        `${label}: คำสั่งที่ ${i + 1}/${statements.length} ล้มเหลว\n`
        + `  [${error.code || 'ERROR'}] ${error.sqlMessage || error.message}\n`
        + `  SQL: ${statements[i].replace(/\s+/g, ' ').slice(0, 240)}`,
      );
      wrapped.code = error.code;
      wrapped.statementIndex = i;
      wrapped.cause = error;
      throw wrapped;
    }
    if (onProgress) onProgress(i + 1, statements.length);
  }
}

module.exports = { connect, serverInfo, tableExists, runStatements, config };
