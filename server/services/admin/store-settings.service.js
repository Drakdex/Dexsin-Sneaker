'use strict';

/**
 * server/services/admin/store-settings.service.js — ตั้งค่าร้าน (store_settings) จากแผงผู้ดูแล (Phase 8.6)
 * ---------------------------------------------------------------------------
 *   list()    ค่าทั้งหมดตามกลุ่ม (รวมค่าภายใน is_public = 0) + คำอธิบาย + "ยังเป็น placeholder หรือไม่"
 *   update()  แก้ได้เฉพาะ key ที่อยู่ใน FIELDS (whitelist) · ตรวจค่าตามชนิดของแต่ละ key ก่อนบันทึก
 *             เก็บเป็นข้อความตาม value_type เดิม (number/boolean/json/string) · บันทึก updated_by + admin_activity_logs
 *   กติกาพิเศษ
 *     payment.demo_mode = false  ต้องส่ง confirmDisableDemo: true และต้องมีบัญชีธนาคารจริง (ไม่ใช่ข้อความตัวอย่าง) หรือ PromptPay
 *                               ไม่งั้นลูกค้าจะไม่มีช่องทางชำระเงินที่ใช้ได้จริง
 *     store.map_embed_url        เฉพาะ https://www.google.com/maps/embed?… (ตรงกับ CSP frame-src)
 *     store.business_hours       { mon..sun: ["HH:MM","HH:MM"] | null } เปิดต้องก่อนปิด
 */

const AppError = require('../../utils/AppError');
const time = require('../../utils/storeTime');
const { v, validateObject } = require('../../utils/validator');
const { parseSetting, isConfigured } = require('../settings.service');

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAP_EMBED = /^https:\/\/www\.google\.com\/maps\/embed\?\S+$/;

/** key → { group, label, rule (validator) | check (ฟังก์ชันตรวจ JSON) } */
const FIELDS = Object.freeze({
  'store.name': { group: 'store', label: 'ชื่อร้าน', rule: v.string().min(1).max(100) },
  'store.tagline': { group: 'store', label: 'สโลแกน', rule: v.string().max(150).nullable() },
  'store.business_type': { group: 'store', label: 'ประเภทธุรกิจ', rule: v.string().max(100).nullable() },
  'store.address': { group: 'contact', label: 'ที่อยู่ร้าน', rule: v.string().max(500).multiline().nullable() },
  'store.phone': { group: 'contact', label: 'เบอร์โทรศัพท์', rule: v.string().phoneTH().nullable() },
  'store.email': { group: 'contact', label: 'อีเมลร้าน', rule: v.email().nullable() },
  'store.line_id': { group: 'contact', label: 'LINE Official Account', rule: v.string().max(50).pattern(/^@?[A-Za-z0-9._-]+$/, 'LINE ID ใช้ได้เฉพาะ A-Z 0-9 . _ - (ขึ้นต้นด้วย @ ได้)').nullable() },
  'store.map_embed_url': { group: 'contact', label: 'ลิงก์แผนที่ (Google Maps embed)', rule: v.string().max(2000).pattern(MAP_EMBED, 'ต้องเป็นลิงก์ฝังของ Google Maps ที่ขึ้นต้นด้วย https://www.google.com/maps/embed?').nullable() },
  'social.facebook': { group: 'contact', label: 'Facebook', rule: v.string().max(255).httpsUrl().nullable() },
  'social.instagram': { group: 'contact', label: 'Instagram', rule: v.string().max(255).httpsUrl().nullable() },
  'social.tiktok': { group: 'contact', label: 'TikTok', rule: v.string().max(255).httpsUrl().nullable() },
  'store.business_hours': { group: 'hours', label: 'เวลาทำการ', check: checkHours },
  'shipping.flat_fee': { group: 'shipping', label: 'ค่าจัดส่ง (บาท)', rule: v.money().max(10000) },
  'shipping.free_threshold': { group: 'shipping', label: 'ยอดขั้นต่ำส่งฟรี (บาท)', rule: v.money().max(10000000).nullable() },
  'order.payment_window_hours': { group: 'order', label: 'เวลาชำระเงิน (ชั่วโมง)', rule: v.int().min(1).max(168) },
  'order.max_qty_per_item': { group: 'order', label: 'จำนวนสูงสุดต่อ SKU ต่อคำสั่งซื้อ', rule: v.int().min(1).max(10) },
  'payment.bank_accounts': { group: 'payment', label: 'บัญชีรับโอน', check: checkBanks },
  'payment.promptpay_id': { group: 'payment', label: 'PromptPay', rule: v.string().pattern(/^(0\d{9}|\d{13})$/, 'PromptPay ต้องเป็นเบอร์มือถือ 10 หลัก หรือเลขประจำตัว 13 หลัก').nullable() },
  'payment.demo_mode': { group: 'payment', label: 'โหมดชำระเงินจำลอง', rule: v.boolean() },
  'booking.max_days_ahead': { group: 'booking', label: 'จองล่วงหน้าได้สูงสุด (วัน)', rule: v.int().min(1).max(60) },
  'booking.min_hours_ahead': { group: 'booking', label: 'ต้องจองล่วงหน้าอย่างน้อย (ชั่วโมง)', rule: v.int().min(0).max(72) },
  'booking.slot_minutes': { group: 'booking', label: 'ความยาวช่วงเวลานัด (นาที)', rule: v.enum(['15', '30', '45', '60', '90', '120']) },
  'booking.max_per_slot': { group: 'booking', label: 'การจองสูงสุดต่อช่วงเวลา', rule: v.int().min(1).max(50) },
  'booking.max_active_per_user': { group: 'booking', label: 'การจองค้างต่อสมาชิก', rule: v.int().min(1).max(10) },
  'booking.max_qty': { group: 'booking', label: 'จำนวนคู่สูงสุดต่อการจอง', rule: v.int().min(1).max(5) },
  'booking.grace_hours': { group: 'booking', label: 'เลยเวลานัดกี่ชั่วโมงจึงถือว่าไม่มารับ', rule: v.int().min(0).max(24) },
  'catalog.best_seller_top_n': { group: 'catalog', label: 'จำนวนอันดับขายดีอัตโนมัติ', rule: v.int().min(0).max(50) },
  'catalog.new_arrival_days': { group: 'catalog', label: 'สินค้าใหม่ภายใน (วัน)', rule: v.int().min(1).max(365) },
  'intro.enabled': { group: 'catalog', label: 'เปิด Cinematic Intro', rule: v.boolean() },
});

function checkHours(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'รูปแบบเวลาทำการไม่ถูกต้อง' };
  const out = {};
  for (const d of DAYS) {
    const s = value[d];
    if (s === null || s === undefined || s === false) continue; // วันหยุด
    if (!Array.isArray(s) || s.length !== 2 || !HHMM.test(s[0]) || !HHMM.test(s[1])) return { error: `เวลาของวัน ${d} ต้องเป็น HH:MM` };
    if (s[0] >= s[1]) return { error: `เวลาเปิดของวัน ${d} ต้องก่อนเวลาปิด` };
    out[d] = [s[0], s[1]];
  }
  return { value: out };
}

function checkBanks(value) {
  if (!Array.isArray(value)) return { error: 'รูปแบบบัญชีธนาคารไม่ถูกต้อง' };
  if (value.length > 5) return { error: 'เพิ่มได้ไม่เกิน 5 บัญชี' };
  const out = [];
  for (const [i, b] of value.entries()) {
    const { value: x, errors } = validateObject({
      bank: v.string().min(2).max(60).label(`ธนาคาร (บัญชีที่ ${i + 1})`).required(),
      account_name: v.string().min(2).max(120).label(`ชื่อบัญชี (บัญชีที่ ${i + 1})`).required(),
      account_no: v.string().max(30).pattern(/^[0-9-]{6,30}$/, `เลขบัญชีที่ ${i + 1} ใช้ได้เฉพาะตัวเลขและขีด`).label(`เลขบัญชี (บัญชีที่ ${i + 1})`).required(),
    }, b);
    if (errors) return { error: errors[0].message };
    out.push(x);
  }
  return { value: out };
}

const realBank = (b) => b && isConfigured(b.bank) && isConfigured(b.account_name) && isConfigured(b.account_no)
  && !/^[0-]+$/.test(String(b.account_no)) && !/DEMO/i.test(String(b.bank));

function toStored(value, type) {
  if (value === null || value === undefined) return null;
  if (type === 'json') return JSON.stringify(value);
  if (type === 'boolean') return value ? 'true' : 'false';
  return String(value);
}

function createAdminStoreSettingsService({ db, audit, now = () => new Date(), timezone = '+07:00' }) {
  const stamp = (d = now()) => time.toDb(d, timezone);

  async function list() {
    const rows = await db.query(
      `SELECT s.setting_key, s.setting_value, s.value_type, s.group_name, s.is_public, s.description, s.updated_at, u.first_name, u.last_name
         FROM store_settings s LEFT JOIN users u ON u.id = s.updated_by ORDER BY s.group_name, s.setting_key`);
    const map = new Map(rows.map((r) => [r.setting_key, r]));
    const items = Object.entries(FIELDS).map(([key, f]) => {
      const r = map.get(key);
      const value = r ? parseSetting(r.setting_value, r.value_type) : null;
      return {
        key, group: f.group, label: f.label, type: r ? r.value_type : 'string', value,
        isPublic: r ? r.is_public === 1 || r.is_public === true : false, description: r ? r.description : null,
        placeholder: typeof value === 'string' ? !isConfigured(value) && value !== '' : false,
        updatedAt: r ? time.iso(r.updated_at, timezone) : null, updatedBy: r && r.first_name ? `${r.first_name} ${r.last_name}`.trim() : null,
      };
    });
    const values = Object.fromEntries(items.map((i) => [i.key, i.value]));
    const banks = Array.isArray(values['payment.bank_accounts']) ? values['payment.bank_accounts'] : [];
    return {
      items,
      status: {
        demoMode: values['payment.demo_mode'] === true,
        realPaymentReady: banks.some(realBank) || isConfigured(values['payment.promptpay_id']),
        contactPlaceholders: ['store.address', 'store.phone', 'store.email'].filter((k) => !isConfigured(values[k])),
      },
    };
  }

  /**
   * @param {{ values: Record<string, any>, confirmDisableDemo?: boolean }} input
   */
  async function update({ values, confirmDisableDemo = false }, { adminId, ip }) {
    if (!values || typeof values !== 'object' || Array.isArray(values) || !Object.keys(values).length) {
      throw AppError.validation([{ field: 'values', message: 'ไม่มีค่าที่จะบันทึก' }]);
    }
    const errors = [];
    const clean = {};
    for (const [key, raw] of Object.entries(values)) {
      const f = FIELDS[key];
      if (!f) { errors.push({ field: key, message: 'ค่านี้แก้จากหน้านี้ไม่ได้' }); continue; }
      if (f.check) {
        const r = f.check(raw);
        if (r.error) errors.push({ field: key, message: r.error }); else clean[key] = r.value;
        continue;
      }
      // ค่าที่ไม่ nullable ต้องมีค่าเสมอ (ห้ามบันทึกช่องว่างเป็น NULL)
      const rule = f.rule.label(f.label);
      if (!rule._nullable) rule.required();
      const { value, errors: e } = validateObject({ [key]: rule }, { [key]: raw });
      if (e) errors.push(...e);
      else clean[key] = Object.prototype.hasOwnProperty.call(value, key) ? value[key] : null;
    }
    if (errors.length) throw AppError.validation(errors);

    await db.withTransaction(async (tx) => {
      const rows = await tx.query('SELECT setting_key, setting_value, value_type FROM store_settings');
      const current = Object.fromEntries(rows.map((r) => [r.setting_key, parseSetting(r.setting_value, r.value_type)]));
      const types = Object.fromEntries(rows.map((r) => [r.setting_key, r.value_type]));
      const next = { ...current, ...clean };

      if (next['payment.demo_mode'] === false && current['payment.demo_mode'] !== false) {
        if (!confirmDisableDemo) {
          throw AppError.validation([{ field: 'payment.demo_mode', message: 'ยืนยันการปิดโหมดชำระเงินจำลองก่อน (ลูกค้าจะต้องโอนเงินจริง)' }]);
        }
        const banks = Array.isArray(next['payment.bank_accounts']) ? next['payment.bank_accounts'] : [];
        if (!banks.some(realBank) && !isConfigured(next['payment.promptpay_id'])) {
          throw AppError.validation([{ field: 'payment.demo_mode', message: 'ตั้งบัญชีธนาคารจริงหรือ PromptPay ก่อนปิดโหมดจำลอง ไม่งั้นลูกค้าจะไม่มีช่องทางชำระเงินที่ใช้ได้จริง' }]);
        }
      }
      if (next['shipping.free_threshold'] !== null && next['shipping.free_threshold'] !== undefined && next['shipping.free_threshold'] < next['shipping.flat_fee']) {
        throw AppError.validation([{ field: 'shipping.free_threshold', message: 'ยอดขั้นต่ำส่งฟรีต้องไม่น้อยกว่าค่าจัดส่ง' }]);
      }

      const at = stamp();
      const changed = [];
      for (const [key, value] of Object.entries(clean)) {
        const type = types[key] || 'string';
        const stored = toStored(type === 'number' && value !== null ? Number(value) : value, type);
        if (JSON.stringify(current[key] ?? null) === JSON.stringify(parseSetting(stored, type))) continue;
        if (key in types) {
          await tx.query('UPDATE store_settings SET setting_value = ?, updated_by = ?, updated_at = ? WHERE setting_key = ?', [stored, adminId, at, key]);
        } else {
          await tx.query('INSERT INTO store_settings (setting_key, setting_value, value_type, group_name, is_public, updated_by, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)',
            [key, stored, 'string', FIELDS[key].group, adminId, at]);
        }
        changed.push(key);
      }
      if (changed.length) await audit.log(tx, { adminId, ip, action: 'setting.update', entityType: 'store_settings', details: { keys: changed } });
    });
    return list();
  }

  return { list, update };
}

module.exports = { createAdminStoreSettingsService, FIELDS };
