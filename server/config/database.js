'use strict';

/**
 * server/config/database.js
 * ---------------------------------------------------------------------------
 * MySQL connection pool (mysql2/promise) + helper สำหรับ query และ transaction
 *
 * กฎความปลอดภัย:
 *   - ทุก query ต้องใช้ placeholder (?) เท่านั้น ห้ามต่อ string จาก input ผู้ใช้
 *   - multipleStatements = false ป้องกัน stacked-query SQL injection
 *   - ชื่อคอลัมน์/ทิศทางการเรียงที่มาจากผู้ใช้ ต้องผ่าน whitelist ใน service ก่อนเสมอ
 */

const mysql = require('mysql2/promise');
const config = require('./env');
const { DB_SQL_MODE: SQL_MODE } = require('./constants');

const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  charset: 'utf8mb4',
  timezone: config.db.timezone,
  waitForConnections: true,
  connectionLimit: config.db.connectionLimit,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  decimalNumbers: true,       // DECIMAL → number (ราคาไม่เกิน 99,999,999.99)
  supportBigNumbers: true,
  bigNumberStrings: false,
  multipleStatements: false,
  namedPlaceholders: false,
});

// ตั้งค่า session ทุก connection ใหม่: timezone ร้าน + strict mode
pool.on('connection', (connection) => {
  connection.query('SET time_zone = ?', [config.db.timezone], (err) => {
    if (err) console.error('[db] cannot set time_zone:', err.message);
  });
  connection.query('SET SESSION sql_mode = ?', [SQL_MODE], (err) => {
    if (err) console.error('[db] cannot set sql_mode:', err.message);
  });
});

/**
 * รัน query แล้วคืนค่า rows (SELECT) หรือ ResultSetHeader (INSERT/UPDATE/DELETE)
 * @param {string} sql
 * @param {Array} [params]
 */
async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

/**
 * คืนค่า row แรก หรือ null
 */
async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

const RETRYABLE_TX_ERRORS = new Set(['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT']);

/**
 * รันชุดคำสั่งใน Transaction เดียว — commit เมื่อสำเร็จ, rollback เมื่อ error
 * retry อัตโนมัติเมื่อเกิด deadlock (สูงสุด 2 ครั้ง) เช่น ลูกค้าหลายคนซื้อไซซ์เดียวกันพร้อมกัน
 *
 * @template T
 * @param {(tx: {query: Function, queryOne: Function, connection: object}) => Promise<T>} work
 * @param {{retries?: number}} [options]
 * @returns {Promise<T>}
 */
async function withTransaction(work, { retries = 2 } = {}) {
  let attempt = 0;
  for (;;) {
    const connection = await pool.getConnection();
    const tx = {
      connection,
      async query(sql, params = []) {
        const [rows] = await connection.query(sql, params);
        return rows;
      },
      async queryOne(sql, params = []) {
        const [rows] = await connection.query(sql, params);
        return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
      },
    };
    try {
      await connection.beginTransaction();
      const result = await work(tx);
      await connection.commit();
      return result;
    } catch (error) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('[db] rollback failed:', rollbackError.message);
      }
      if (RETRYABLE_TX_ERRORS.has(error.code) && attempt < retries) {
        attempt += 1;
        await new Promise((resolve) => setTimeout(resolve, 30 * attempt));
        continue;
      }
      throw error;
    } finally {
      connection.release();
    }
  }
}

/**
 * ตรวจสถานะการเชื่อมต่อฐานข้อมูล (ใช้ใน /api/v1/health และตอน start server)
 */
async function ping() {
  const started = process.hrtime.bigint();
  const row = await queryOne('SELECT VERSION() AS version, DATABASE() AS name, @@session.time_zone AS timeZone');
  const latencyMs = Number(process.hrtime.bigint() - started) / 1e6;
  return {
    connected: true,
    latencyMs: Math.round(latencyMs * 100) / 100,
    version: row.version,
    name: row.name,
    timeZone: row.timeZone,
  };
}

async function close() {
  await pool.end();
}

module.exports = {
  pool,
  query,
  queryOne,
  withTransaction,
  ping,
  close,
};
