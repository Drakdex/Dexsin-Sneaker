'use strict';

/**
 * server/validators/auth.js — Schema ของ API สมาชิก (Phase 6)
 * ใช้คู่กับ middleware/validate.js · ความยาก/ง่ายของรหัสผ่านตรวจซ้ำใน service ด้วย validatePasswordStrength()
 */

const { v } = require('../utils/validator');
const { PASSWORD_RULES } = require('../utils/password');

const name = (label) => v.string().min(1).max(100).label(label).required();
const email = () => v.string().email().label('อีเมล').required();
const passwordField = (label = 'รหัสผ่าน') => v.string().noTrim().min(PASSWORD_RULES.minLength).max(PASSWORD_RULES.maxLength).label(label).required();
const loginPassword = () => v.string().noTrim().min(1).max(PASSWORD_RULES.maxLength).label('รหัสผ่าน').required();
const phone = () => v.string().phoneTH().label('เบอร์โทรศัพท์');
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const registerBody = Object.freeze({
  firstName: name('ชื่อ'),
  lastName: name('นามสกุล'),
  email: email(),
  phone: phone(),
  password: passwordField(),
  acceptTerms: v.boolean().label('เงื่อนไขการใช้งาน').required().custom((value) => value === true, 'กรุณายอมรับเงื่อนไขการใช้งานและนโยบายความเป็นส่วนตัว'),
});

const loginBody = Object.freeze({ email: email(), password: loginPassword() });
const forgotBody = Object.freeze({ email: email() });
const resetBody = Object.freeze({
  token: v.string().min(20).max(128).pattern(/^[A-Za-z0-9_-]+$/, 'ลิงก์รีเซ็ตรหัสผ่านไม่ถูกต้อง').label('ลิงก์รีเซ็ต').required(),
  password: passwordField('รหัสผ่านใหม่'),
});
const changePasswordBody = Object.freeze({
  currentPassword: loginPassword().label('รหัสผ่านปัจจุบัน'),
  newPassword: passwordField('รหัสผ่านใหม่'),
});

const profileBody = Object.freeze({
  firstName: name('ชื่อ'),
  lastName: name('นามสกุล'),
  phone: phone().nullable(),
  birthDate: v.string().pattern(ISO_DATE, 'วันเกิดต้องอยู่ในรูปแบบ ปปปป-ดด-วว').label('วันเกิด').nullable(),
});

const addressBody = Object.freeze({
  label: v.string().max(50).label('ชื่อที่อยู่'),
  recipientName: v.string().min(2).max(150).label('ชื่อผู้รับ').required(),
  phone: v.string().phoneTH().label('เบอร์โทรผู้รับ').required(),
  line1: v.string().min(3).max(255).label('ที่อยู่').required(),
  line2: v.string().max(255).label('ที่อยู่ (ต่อ)'),
  subdistrict: v.string().min(1).max(100).label('ตำบล/แขวง').required(),
  district: v.string().min(1).max(100).label('อำเภอ/เขต').required(),
  province: v.string().min(1).max(100).label('จังหวัด').required(),
  postalCode: v.string().pattern(/^\d{5}$/, 'รหัสไปรษณีย์ต้องเป็นตัวเลข 5 หลัก').label('รหัสไปรษณีย์').required(),
  isDefault: v.boolean().label('ที่อยู่หลัก'),
});

const idParams = Object.freeze({ id: v.int().min(1).label('รหัสที่อยู่').required() });

module.exports = { registerBody, loginBody, forgotBody, resetBody, changePasswordBody, profileBody, addressBody, idParams };
