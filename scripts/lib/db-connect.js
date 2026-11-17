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

/**
 * @param {{ withDatabase?: boolean }} [options]
 */
async function connect({ withDatabase = true } = {}) {
  let connection;
  try {
    connection = await mysql.createConnection({
      host: config.db.host,
      port: config.db.port,
      user: config.db.user,
      password: config.db.password,
      database: withDatabase ? config.db.database : undefined,
      charset: 'utf8mb4',
      timezone: config.db.timezone,
      decimalNumbers: true,
      multipleStatements: false,
    });
  } catch (error) {
    throw explainConnectionError(error);
  }
  await connection.query('SET time_zone = ?', [config.db.timezone]);
  await connection.query('SET SESSION sql_mode = ?', [DB_SQL_MODE]);
  return connection;
}

function explainConnectionError(error) {
  const hints = {
    ECONNREFUSED: `เชื่อมต่อ MySQL ที่ ${config.db.host}:${config.db.port} ไม่ได้ — MySQL/XAMPP เปิดอยู่หรือไม่?`,
    ER_ACCESS_DENIED_ERROR: `ชื่อผู้ใช้หรือรหัสผ่าน MySQL ไม่ถูกต้อง (DB_USER="${config.db.user}") — ตรวจไฟล์ .env`,
    ER_BAD_DB_ERROR: `ไม่พบฐานข้อมูล "${config.db.database}" — รัน npm run db:init ก่อน`,
    ENOTFOUND: `ไม่พบโฮสต์ "${config.db.host}" — ตรวจ DB_HOST ในไฟล์ .env`,
  };
  const wrapped = new Error(hints[error.code] || `เชื่อมต่อ MySQL ไม่สำเร็จ: ${error.message}`);
  wrapped.code = error.code;
  wrapped.cause = error;
  return wrapped;
}

/** ข้อมูลเวอร์ชันเซิร์ฟเวอร์ และตรวจว่ารองรับ CHECK constraint */
async function serverInfo(connection) {
  const [[row]] = await connection.query('SELECT VERSION() AS version');
  const version = String(row.version);
  const isMariaDb = /mariadb/i.test(version);
  const [major, minor, patch] = version.split(/[.-]/).map((n) => parseInt(n, 10));
  const num = major * 10000 + minor * 100 + (patch || 0);
  const supported = isMariaDb ? num >= 100400 : num >= 80016;
  return {
    version,
    flavor: isMariaDb ? 'MariaDB' : 'MySQL',
    supported,
    requirement: isMariaDb ? 'MariaDB 10.4 ขึ้นไป' : 'MySQL 8.0.16 ขึ้นไป',
  };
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
