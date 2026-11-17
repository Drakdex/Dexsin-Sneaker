'use strict';

/**
 * server/server.js — จุดเริ่มต้นของแอป
 * ---------------------------------------------------------------------------
 *   npm start      รันปกติ
 *   npm run dev    รันพร้อม restart อัตโนมัติเมื่อแก้ไฟล์ (node --watch)
 *
 * รับสัญญาณ SIGINT (Ctrl+C) / SIGTERM แล้วปิดอย่างนุ่มนวล
 */

function checkDependencies() {
  const pkg = require('../package.json');
  const missing = Object.keys(pkg.dependencies || {}).filter((name) => {
    try { require.resolve(name); return false; } catch { return true; }
  });
  if (missing.length) {
    console.error(`✘ ยังไม่ได้ติดตั้ง package: ${missing.join(', ')}\n  รัน "npm install" ในโฟลเดอร์โปรเจกต์ก่อน`);
    process.exit(1);
  }
}

async function main() {
  checkDependencies();
  let bootstrap;
  let config;
  try {
    config = require('./config/env');
    bootstrap = require('./bootstrap');
  } catch (error) {
    if (error.code === 'CONFIG_INVALID') {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }

  const server = await bootstrap.startServer();
  // Phase 7: ยกเลิกคำสั่งซื้อ/การจองที่เลยกำหนดทุก 5 นาที (ระบบเรียกซ้ำทุกครั้งที่อ่านข้อมูลอยู่แล้ว)
  require('./routes/commerce.routes').startCommerceJobs();
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : config.app.port;
  console.log('');
  console.log('  ◆ DEXSIN SNEAKER');
  console.log(`  ➜ เว็บไซต์ : http://localhost:${port}`);
  console.log(`  ➜ Health   : http://localhost:${port}/api/v1/health`);
  console.log(`  ➜ Mode     : ${config.env}`);
  console.log('  กด Ctrl+C เพื่อหยุด\n');

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[server] ได้รับ ${signal} — กำลังปิดระบบ...`);
    try {
      await bootstrap.stopServer(server);
      console.log('[server] ปิดเรียบร้อย');
      process.exit(0);
    } catch (error) {
      console.error('[server] ปิดไม่สำเร็จ:', error.message);
      process.exit(1);
    }
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

process.on('unhandledRejection', (reason) => {
  console.error('[server] unhandledRejection:', reason);
});
process.on('uncaughtException', (error) => {
  console.error('[server] uncaughtException:', error);
  process.exit(1);
});

main().catch((error) => {
  console.error(`\n✘ เริ่ม server ไม่สำเร็จ: ${error.message}`);
  process.exit(1);
});
