'use strict';

/**
 * server/bootstrap.js
 * ---------------------------------------------------------------------------
 * เริ่ม/หยุด HTTP server (แยกจาก server.js เพื่อให้ integration test เรียกใช้ได้)
 *
 *   startServer({ port, quiet })  → http.Server
 *     1. สร้างโฟลเดอร์ uploads/ และ storage/private/
 *     2. ตรวจการเชื่อมต่อ MySQL + เวอร์ชัน schema
 *        - development/test: เตือนแล้วเปิด server ต่อ (ดูสถานะได้ที่ /api/v1/health)
 *        - production: หยุดทันทีถ้าฐานข้อมูลไม่พร้อม
 *     3. listen
 *   stopServer(server) → ปิดรับคำขอใหม่ รอคำขอเดิมเสร็จ แล้วปิด connection pool
 */

const fs = require('node:fs');
const config = require('./config/env');

function ensureDirectories(dirs = [config.upload.publicDir, config.upload.privateDir]) {
  for (const dir of dirs) fs.mkdirSync(dir, { recursive: true });
  return dirs;
}

const DB_HINTS = {
  ECONNREFUSED: 'เปิด MySQL/XAMPP แล้วหรือยัง? ตรวจ DB_HOST / DB_PORT ใน .env',
  ER_ACCESS_DENIED_ERROR: 'ตรวจ DB_USER / DB_PASSWORD ใน .env',
  ER_BAD_DB_ERROR: 'ยังไม่มีฐานข้อมูล — รัน npm run db:init',
};

/**
 * @param {{ port?: number, host?: string, quiet?: boolean, getDatabaseStatus?: Function }} [options]
 * @returns {Promise<import('node:http').Server>}
 */
async function startServer({
  port = config.app.port,
  host,
  quiet = false,
  realtime = true,
  getDatabaseStatus = require('./services/systemStatus').getDatabaseStatus,
} = {}) {
  const log = quiet ? () => {} : (...a) => console.log(...a);
  const warn = quiet ? () => {} : (...a) => console.warn(...a);

  ensureDirectories();

  try {
    const db = await getDatabaseStatus();
    log(`[db] เชื่อมต่อ ${db.name} สำเร็จ (${db.version}, time_zone ${db.timeZone}, ${db.latencyMs} ms)`);
    if (!db.schema.ok) {
      const msg = db.schema.reason === 'SCHEMA_MIGRATIONS_MISSING'
        ? 'ไม่พบตาราง schema_migrations — รัน npm run db:migrate'
        : `schema เวอร์ชัน ${db.schema.current || '-'} ต้องการ ${db.schema.required} — รัน npm run db:migrate`;
      if (config.isProduction) throw Object.assign(new Error(msg), { code: 'SCHEMA_OUTDATED' });
      warn(`[db] ⚠ ${msg}`);
    } else {
      log(`[db] schema เวอร์ชัน ${db.schema.current} ✓`);
    }
  } catch (error) {
    if (error.code === 'SCHEMA_OUTDATED') throw error;
    const hint = DB_HINTS[error.code] ? ` — ${DB_HINTS[error.code]}` : '';
    if (config.isProduction) {
      throw Object.assign(new Error(`เชื่อมต่อฐานข้อมูลไม่ได้ (${error.code || error.message})${hint}`), { code: 'DB_UNAVAILABLE' });
    }
    warn(`[db] ⚠ เชื่อมต่อฐานข้อมูลไม่ได้ (${error.code || error.message})${hint}`);
    warn('[db]   server จะเปิดต่อเพื่อให้ตรวจสถานะที่ /api/v1/health');
  }

  const app = require('./app');
  const server = await new Promise((resolve, reject) => {
    const s = app.listen(port, host);
    s.once('listening', () => resolve(s));
    s.once('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        reject(Object.assign(new Error(`พอร์ต ${port} ถูกใช้งานอยู่ — ปิดโปรแกรมที่ใช้พอร์ตนี้ หรือเปลี่ยน PORT ใน .env`), { code: error.code }));
      } else reject(error);
    });
  });

  // ป้องกัน connection ค้าง / slowloris
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 30_000;

  // Phase 13.4 Live Chat แบบ real-time (Socket.IO) — ล้มแล้วหน้าเว็บยัง polling ได้ จึงไม่หยุด server
  if (realtime) {
    try {
      const { attachChatSocket } = require('./realtime/chat-socket');
      const { createChatService } = require('./services/chat.service');
      server.chatSocket = attachChatSocket(server, {
        chat: createChatService({ db: require('./config/database'), timezone: config.db.timezone }),
        resolveUser: require('./middleware/auth').resolveUser,
      });
      log('[chat] Socket.IO พร้อม (Live Chat แบบ real-time)');
    } catch (error) {
      warn(`[chat] ⚠ เปิด Socket.IO ไม่ได้ (${error.code || error.message}) — แชทใช้ polling แทน · ติดตั้งด้วย npm install`);
    }
  }
  return server;
}

/**
 * ปิด server อย่างนุ่มนวล
 * @param {import('node:http').Server} server
 * @param {{ timeoutMs?: number, closePool?: boolean }} [options]
 */
async function stopServer(server, { timeoutMs = 10_000, closePool = true } = {}) {
  if (server && server.chatSocket) { await server.chatSocket.close(); server.chatSocket = null; }
  if (server && server.listening) {
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
        resolve();
      }, timeoutMs);
      timer.unref();
      server.close(() => { clearTimeout(timer); resolve(); });
      if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
    });
  }
  if (closePool) {
    try {
      await require('./config/database').close();
    } catch (error) {
      if (!/closed/i.test(error.message)) throw error;
    }
  }
}

module.exports = { startServer, stopServer, ensureDirectories };
