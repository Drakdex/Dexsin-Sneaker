'use strict';

/**
 * server/services/mailer.js — ส่งอีเมลถึงลูกค้า (Phase 11.1)
 * ---------------------------------------------------------------------------
 * เชื่อมต่อผ่าน SMTP (nodemailer) — ใช้ได้กับทุกผู้ให้บริการ (Gmail, SMTP ของโฮสต์, Resend, SendGrid, Brevo ฯลฯ)
 * ตั้งค่าใน .env: SMTP_HOST / SMTP_PORT / SMTP_SECURE / SMTP_USER / SMTP_PASS / MAIL_FROM (+ MAIL_REPLY_TO)
 *
 * ยังไม่ตั้ง SMTP_HOST (configured = false):
 *   - development/test: พิมพ์ลิงก์รีเซ็ตรหัสผ่านลง console ของ server เพื่อทดสอบบน localhost
 *   - production: ไม่พิมพ์ลิงก์ (ป้องกันลิงก์รั่วใน log) และเตือนว่ายังไม่ได้ตั้งค่าอีเมล
 * send() ไม่ throw — คืน { delivered, channel, error? } ให้ผู้เรียกตัดสินใจ (การส่งอีเมลต้องไม่ทำให้งานหลักล้ม)
 */

const { passwordResetMail } = require('./mail-templates');

/**
 * @param {object} [o]
 * @param {boolean} [o.isProduction]
 * @param {{ sendMail: Function }|null} [o.transport]  nodemailer transporter (ทดสอบใส่ตัวปลอมได้)
 * @param {string} [o.from]     ผู้ส่ง เช่น "Dexsin Sneaker <no-reply@shop.com>"
 * @param {string} [o.replyTo]
 */
function createMailer({ isProduction = false, transport = null, from = '', replyTo = '', log = console.log, warn = console.warn } = {}) {
  const configured = Boolean(transport && from);

  async function send({ to, subject, text, html }) {
    if (!configured) return { delivered: false, channel: 'none' };
    try {
      const info = await transport.sendMail({ from, to, subject, text, html, ...(replyTo ? { replyTo } : {}) });
      return { delivered: true, channel: 'smtp', messageId: info && info.messageId };
    } catch (error) {
      warn(`[mailer] ส่งอีเมลถึง ${to} ไม่สำเร็จ: ${error.message}`);
      return { delivered: false, channel: 'smtp', error: error.message };
    }
  }

  return {
    configured,
    from,
    send,
    async sendPasswordReset({ to, name, link, expiresInMinutes, storeName }) {
      if (configured) return send({ to, ...passwordResetMail({ name, link, expiresInMinutes, storeName }) });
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

/** mailer จากค่าใน .env (ใช้ใน routes จริง) — โหลด nodemailer เฉพาะเมื่อตั้ง SMTP_HOST */
function createDefaultMailer(config = require('../config/env')) {
  const m = config.mail || {};
  let transport = null;
  if (m.host) {
    const nodemailer = require('nodemailer');
    transport = nodemailer.createTransport({
      host: m.host,
      port: m.port,
      secure: m.secure,
      auth: m.user ? { user: m.user, pass: m.pass } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return createMailer({ isProduction: config.isProduction, transport, from: m.from, replyTo: m.replyTo });
}

/** ใช้ transport เดียวทั้ง server (auth / commerce / admin) */
let shared = null;
function getDefaultMailer() {
  if (!shared) shared = createDefaultMailer();
  return shared;
}

module.exports = { createMailer, createDefaultMailer, getDefaultMailer };
