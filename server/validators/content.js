'use strict';

/**
 * server/validators/content.js — Schema ของแบบฟอร์มติดต่อร้าน (Contact & Inquiry)
 * ความยาวตรงกับคอลัมน์ใน contacts (name 150, email 191, phone 20, subject 200) · ข้อความจำกัด 3,000 ตัวอักษร
 * ฝั่งหน้าเว็บ (public/contact.html) ใช้ required/minlength/maxlength ชุดเดียวกัน
 */

const { v } = require('../utils/validator');
const { CONTACT_TOPICS } = require('../config/constants');

const CONTACT_LIMITS = Object.freeze({
  nameMin: 2, nameMax: 150, subjectMin: 3, subjectMax: 200, messageMin: 10, messageMax: 3000,
});

const contactBody = Object.freeze({
  name: v.string().min(CONTACT_LIMITS.nameMin).max(CONTACT_LIMITS.nameMax).label('ชื่อ').required(),
  email: v.email().label('อีเมล').required(),
  phone: v.string().phoneTH().label('เบอร์โทรศัพท์').nullable(),
  topic: v.enum(CONTACT_TOPICS).label('หัวข้อ').default('general'),
  subject: v.string().min(CONTACT_LIMITS.subjectMin).max(CONTACT_LIMITS.subjectMax).label('เรื่อง').required(),
  message: v.string().min(CONTACT_LIMITS.messageMin).max(CONTACT_LIMITS.messageMax).multiline().label('ข้อความ').required(),
});

module.exports = { contactBody, CONTACT_LIMITS };
