'use strict';

/**
 * server/services/contact.service.js — รับข้อความจากแบบฟอร์มติดต่อร้าน (ระบบ 20: Contact & Inquiry)
 * ---------------------------------------------------------------------------
 *   submit()  บันทึกลง contacts สถานะ new พร้อมเลขอ้างอิง CTyymmddXXXXX (เวลาร้าน)
 *             user_id มาจาก session เท่านั้น (Guest = NULL) · ip ใช้ตรวจสแปมภายหลัง
 *   Admin ดู/เปลี่ยนสถานะ/ตอบกลับ → Phase 8
 */

const time = require('../utils/storeTime');
const { randomCode } = require('./checkout.service');

function createContactService({ db, now = () => new Date(), timezone = '+07:00' }) {
  async function submit({ userId = null, ip = null, name, email, phone = null, topic = 'general', subject, message }) {
    const at = now();
    const stamp = time.toDb(at, timezone);
    const p = time.parts(at, timezone);
    const datePart = `${String(p.y).slice(2)}${time.pad(p.m)}${time.pad(p.d)}`;
    const ipAddress = ip ? String(ip).slice(0, 45) : null;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const ticketNumber = `CT${datePart}${randomCode(5)}`;
      try {
        await db.query(
          `INSERT INTO contacts (ticket_number, user_id, name, email, phone, topic, subject, message, status, ip_address, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?)`,
          [ticketNumber, userId, name, email, phone || null, topic, subject, message, ipAddress, stamp, stamp],
        );
        return { ticketNumber, topic, subject, status: 'new', createdAt: time.iso(stamp, timezone) };
      } catch (error) {
        if (error.code !== 'ER_DUP_ENTRY') throw error;
      }
    }
    throw new Error('สร้างเลขอ้างอิงข้อความไม่สำเร็จ');
  }

  return { submit };
}

module.exports = { createContactService };
