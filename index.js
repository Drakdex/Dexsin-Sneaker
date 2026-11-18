'use strict';

/**
 * index.js — จุดเริ่มต้นสำหรับ Vercel (ขั้น V3)
 * ---------------------------------------------------------------------------
 * Vercel หา Express app จากไฟล์ที่ import 'express' ที่ index.js / app.js / server.js ในโฟลเดอร์หลัก (หรือ src/)
 * แล้วใช้ module.exports เป็น app — ทั้งเว็บกลายเป็น Vercel Function ตัวเดียว
 *   - ไฟล์ใน public/ (HTML CSS JS รูป) ส่งจาก CDN ของ Vercel โดยตรง — header ความปลอดภัยของหน้าเหล่านี้อยู่ใน vercel.json
 *   - /api/* · /uploads/* · หน้าที่ไม่มี → Express (server/app.js)
 *   - ไม่มีตัวจับเวลาทุก 5 นาที (function ไม่ได้รันค้าง) → Vercel Cron เรียก /api/v1/internal/cron/daily วันละครั้ง
 *
 * บนเครื่อง/XAMPP ใช้ npm start (server/server.js) ตามเดิม — ไฟล์นี้ไม่ได้ listen พอร์ตเอง
 */

require('express'); // ให้ Vercel ตรวจเจอว่าเป็นโปรเจกต์ Express (app จริงอยู่ใน server/app.js)

module.exports = require('./server/app');
