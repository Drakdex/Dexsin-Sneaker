'use strict';

/**
 * server/services/mailer.js — ส่งอีเมลถึงลูกค้า
 * ---------------------------------------------------------------------------
 * โปรเจกต์ยังไม่ได้เชื่อมต่อบริการส่งอีเมล (SMTP / API) — แจ้งไว้ใน README
 *   - development/test: พิมพ์ลิงก์รีเซ็ตรหัสผ่านลง console ของ server เพื่อทดสอบได้บน localhost
 *   - production: ไม่พิมพ์ลิงก์ (ป้องกันลิงก์รั่วใน log) และเตือนว่ายังไม่ได้ตั้งค่าอีเมล
 * เมื่อจะเชื่อมต่อจริง เปลี่ยนเฉพาะ sendPasswordReset() ในไฟล์นี้
 */

function createMailer({ isProduction = false, log = console.log, warn = console.warn } = {}) {
  return {
    configured: false,
    async sendPasswordReset({ to, name, link, expiresInMinutes }) {
      if (isProduction) {
        warn(`[mailer] ยังไม่ได้ตั้งค่าบริการอีเมล — ส่งลิงก์รีเซ็ตรหัสผ่านให้ ${to} ไม่ได้`);
        return { delivered: false, channel: 'none' };
      }
      log([
        '',
        '──────── [DEV] อีเมลรีเซ็ตรหัสผ่าน (ยังไม่ได้เชื่อมต่อบริการอีเมล) ────────',
        `ถึง: ${name} <${to}>`,
        `ลิงก์ (ใช้ได้ ${expiresInMinutes} นาที ครั้งเดียว): ${link}`,
        '─────────────────────────────────────────────────────────────────',
        '',
      ].join('\n'));
      return { delivered: false, channel: 'console' };
    },
  };
}

module.exports = { createMailer };
