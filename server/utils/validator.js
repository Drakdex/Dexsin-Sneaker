'use strict';

/**
 * server/utils/validator.js
 * ---------------------------------------------------------------------------
 * Schema validator น้ำหนักเบา (ไม่มี dependency) ใช้ตรวจ body / query / params ทุก API
 *
 * หลักการ:
 *   - รับเฉพาะ field ที่ประกาศใน schema — field อื่นถูกตัดทิ้ง (ป้องกัน mass assignment
 *     เช่น ผู้ใช้แอบส่ง role: "admin" มากับฟอร์มสมัครสมาชิก)
 *   - แปลงชนิดข้อมูล (coerce) ให้ถูกต้องก่อนถึง service: "12" → 12, "true" → true
 *   - ปฏิเสธ object/array ที่ส่งมาแทน string (เช่น ?q[]=x) ป้องกัน type confusion
 *   - ตัด control characters และ normalize Unicode (NFC) ให้ภาษาไทยเก็บได้สม่ำเสมอ
 *   - ข้อความ error เป็นภาษาไทย พร้อมชื่อ field สำหรับแสดงใต้ช่องกรอก
 *
 * ตัวอย่าง:
 *   const schema = {
 *     email:    v.email().label('อีเมล').required(),
 *     password: v.string().min(8).max(128).label('รหัสผ่าน').required(),
 *     page:     v.int().min(1).default(1),
 *   };
 *   const { value, errors } = validateObject(schema, req.body);
 */

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_SINGLE = /[\u0000-\u001F\u007F]/g;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_MULTI = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;
const DATETIME_RE = /^(\d{4}-\d{2}-\d{2})[T ]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?(?:\.\d+)?$/;
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

function isValidCalendarDate(y, m, d) {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function charLength(str) {
  return [...str].length; // นับตาม code point ให้ตรงกับ VARCHAR(n) ของ MySQL
}

class Rule {
  constructor(type, config = {}) {
    this.type = type;
    this.config = config;
    this._required = false;
    this._nullable = false;
    this._default = undefined;
    this._label = null;
    this._min = null;
    this._max = null;
    this._checks = [];
    this._trim = true;
    this._case = null;
    this._multiline = false;
    this._precision = null;
  }

  label(text) { this._label = text; return this; }
  required() { this._required = true; return this; }
  optional() { this._required = false; return this; }
  nullable() { this._nullable = true; return this; }
  default(value) { this._default = value; return this; }
  min(n) { this._min = n; return this; }
  max(n) { this._max = n; return this; }
  noTrim() { this._trim = false; return this; }
  lowercase() { this._case = 'lower'; return this; }
  uppercase() { this._case = 'upper'; return this; }
  multiline() { this._multiline = true; return this; }
  precision(digits) { this._precision = digits; return this; }

  /** เพิ่มเงื่อนไขเอง: fn คืนค่า true ถ้าผ่าน หรือ string ข้อความ error */
  custom(fn, message) {
    this._checks.push((value, label) => {
      const result = fn(value);
      if (result === true || result === undefined) return null;
      return typeof result === 'string' ? result : (message || `${label}ไม่ถูกต้อง`);
    });
    return this;
  }

  pattern(regex, message) {
    return this.custom((value) => regex.test(value), message);
  }

  email() {
    this._case = 'lower';
    if (this._max === null) this._max = 191;
    return this.custom((value) => EMAIL_RE.test(value), 'รูปแบบอีเมลไม่ถูกต้อง');
  }

  /** เบอร์โทรไทย 9–10 หลักขึ้นต้นด้วย 0 (ตัดขีด/ช่องว่างให้อัตโนมัติ) */
  phoneTH() {
    this.config.phone = true;
    return this.custom((value) => /^0\d{8,9}$/.test(value), 'เบอร์โทรศัพท์ต้องเป็นตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0');
  }

  slug() {
    this._case = 'lower';
    return this.custom((value) => SLUG_RE.test(value), 'ใช้ได้เฉพาะ a-z, 0-9 และขีดกลาง (-)');
  }

  hexColor() {
    this._case = 'upper';
    return this.custom((value) => HEX_COLOR_RE.test(value), 'รหัสสีต้องอยู่ในรูปแบบ #RRGGBB');
  }

  /** path ภายในเว็บเท่านั้น เช่น /shop?brand=nike — ป้องกัน open redirect / javascript: URL */
  internalPath() {
    return this.custom(
      (value) => value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && !/[\s<>"']/.test(value),
      'ลิงก์ต้องเป็น path ภายในเว็บไซต์ที่ขึ้นต้นด้วย /',
    );
  }

  /** URL ภายนอกแบบ https เท่านั้น */
  httpsUrl() {
    return this.custom((value) => {
      try {
        const url = new URL(value);
        return url.protocol === 'https:';
      } catch {
        return false;
      }
    }, 'ต้องเป็นลิงก์ https:// ที่ถูกต้อง');
  }
}

const v = {
  string: () => new Rule('string'),
  email: () => new Rule('string').email(),
  int: () => new Rule('int'),
  id: () => new Rule('int').min(1),
  number: () => new Rule('number'),
  money: () => new Rule('number').min(0).max(99999999.99).precision(2),
  boolean: () => new Rule('boolean'),
  date: () => new Rule('date'),
  time: () => new Rule('time'),
  datetime: () => new Rule('datetime'),
  enum: (values) => new Rule('enum', { values: Object.freeze([...values]) }),
  array: (itemRule, { csv = false } = {}) => new Rule('array', { itemRule, csv }),
};

function isMissing(raw) {
  return raw === undefined || (typeof raw === 'string' && raw.trim() === '');
}

/**
 * ตรวจค่าเดี่ยวตาม rule
 * @returns {{ value?: any, error?: string, omit?: boolean }}
 */
function validateValue(rule, raw, field) {
  const label = rule._label || field;

  if (raw === null) {
    if (rule._nullable) return { value: null };
    if (rule._required) return { error: `กรุณากรอก${label}` };
    return { omit: true };
  }

  if (isMissing(raw)) {
    if (rule._default !== undefined) {
      const dv = rule._default;
      return { value: Array.isArray(dv) ? [...dv] : dv };
    }
    if (rule._required) return { error: rule.type === 'enum' ? `กรุณาเลือก${label}` : `กรุณากรอก${label}` };
    if (rule._nullable && typeof raw === 'string') return { value: null };
    return { omit: true };
  }

  let value;
  switch (rule.type) {
    case 'string': {
      if (typeof raw === 'number' && Number.isFinite(raw)) raw = String(raw);
      if (typeof raw !== 'string') return { error: `${label}ต้องเป็นข้อความ` };
      value = raw.normalize('NFC').replace(rule._multiline ? CONTROL_CHARS_MULTI : CONTROL_CHARS_SINGLE, '');
      if (rule._multiline) value = value.replace(/\r\n?/g, '\n');
      if (rule._trim) value = value.trim();
      if (rule.config.phone) value = value.replace(/[\s-]/g, '');
      if (rule._case === 'lower') value = value.toLowerCase();
      if (rule._case === 'upper') value = value.toUpperCase();
      if (value === '') {
        if (rule._required) return { error: `กรุณากรอก${label}` };
        return rule._nullable ? { value: null } : { omit: true };
      }
      const len = charLength(value);
      if (rule._min !== null && len < rule._min) return { error: `${label}ต้องมีอย่างน้อย ${rule._min} ตัวอักษร` };
      if (rule._max !== null && len > rule._max) return { error: `${label}ต้องไม่เกิน ${rule._max} ตัวอักษร` };
      break;
    }
    case 'int': {
      if (typeof raw === 'string' && /^-?\d+$/.test(raw.trim())) raw = Number(raw.trim());
      if (typeof raw !== 'number' || !Number.isSafeInteger(raw)) return { error: `${label}ต้องเป็นจำนวนเต็ม` };
      value = raw;
      if (rule._min !== null && value < rule._min) return { error: `${label}ต้องไม่น้อยกว่า ${rule._min}` };
      if (rule._max !== null && value > rule._max) return { error: `${label}ต้องไม่เกิน ${rule._max}` };
      break;
    }
    case 'number': {
      if (typeof raw === 'string' && /^-?\d+(\.\d+)?$/.test(raw.trim())) raw = Number(raw.trim());
      if (typeof raw !== 'number' || !Number.isFinite(raw)) return { error: `${label}ต้องเป็นตัวเลข` };
      value = raw;
      if (rule._precision !== null) {
        const decimals = (String(value).split('.')[1] || '').length;
        if (decimals > rule._precision) return { error: `${label}มีทศนิยมได้ไม่เกิน ${rule._precision} ตำแหน่ง` };
      }
      if (rule._min !== null && value < rule._min) return { error: `${label}ต้องไม่น้อยกว่า ${rule._min}` };
      if (rule._max !== null && value > rule._max) return { error: `${label}ต้องไม่เกิน ${rule._max}` };
      break;
    }
    case 'boolean': {
      if (typeof raw === 'boolean') value = raw;
      else if (raw === 1 || raw === '1' || raw === 'true' || raw === 'on') value = true;
      else if (raw === 0 || raw === '0' || raw === 'false' || raw === 'off') value = false;
      else return { error: `${label}ต้องเป็น true หรือ false` };
      break;
    }
    case 'date': {
      if (typeof raw !== 'string') return { error: `${label}ต้องอยู่ในรูปแบบ YYYY-MM-DD` };
      const m = raw.trim().match(DATE_RE);
      if (!m || !isValidCalendarDate(Number(m[1]), Number(m[2]), Number(m[3]))) {
        return { error: `${label}ไม่ใช่วันที่ที่ถูกต้อง (YYYY-MM-DD)` };
      }
      value = raw.trim();
      if (rule._min !== null && value < rule._min) return { error: `${label}ต้องไม่ก่อน ${rule._min}` };
      if (rule._max !== null && value > rule._max) return { error: `${label}ต้องไม่หลัง ${rule._max}` };
      break;
    }
    case 'time': {
      if (typeof raw !== 'string') return { error: `${label}ต้องอยู่ในรูปแบบ HH:MM` };
      const m = raw.trim().match(TIME_RE);
      if (!m) return { error: `${label}ต้องอยู่ในรูปแบบ HH:MM` };
      value = `${m[1]}:${m[2]}:${m[3] || '00'}`;
      break;
    }
    case 'datetime': {
      if (typeof raw !== 'string') return { error: `${label}ต้องเป็นวันเวลา (YYYY-MM-DD HH:MM)` };
      const m = raw.trim().match(DATETIME_RE);
      if (!m) return { error: `${label}ต้องเป็นวันเวลา (YYYY-MM-DD HH:MM)` };
      const [y, mo, d] = m[1].split('-').map(Number);
      if (!isValidCalendarDate(y, mo, d)) return { error: `${label}ไม่ใช่วันที่ที่ถูกต้อง` };
      value = `${m[1]} ${m[2]}:${m[3]}:${m[4] || '00'}`;
      break;
    }
    case 'enum': {
      if (typeof raw !== 'string' && typeof raw !== 'number') return { error: `${label}ไม่ถูกต้อง` };
      const s = String(raw).trim();
      if (!rule.config.values.includes(s)) return { error: `${label}ไม่ถูกต้อง` };
      value = s;
      break;
    }
    case 'array': {
      let arr = raw;
      if (rule.config.csv && typeof arr === 'string') arr = arr.split(',').map((s) => s.trim()).filter(Boolean);
      if (!Array.isArray(arr)) return { error: `${label}ต้องเป็นรายการ` };
      if (rule._min !== null && arr.length < rule._min) return { error: `${label}ต้องมีอย่างน้อย ${rule._min} รายการ` };
      if (rule._max !== null && arr.length > rule._max) return { error: `${label}ต้องไม่เกิน ${rule._max} รายการ` };
      value = [];
      for (let i = 0; i < arr.length; i += 1) {
        const r = validateValue(rule.config.itemRule, arr[i], `${label}[${i + 1}]`);
        if (r.error) return { error: r.error };
        if (!r.omit) value.push(r.value);
      }
      break;
    }
    default:
      throw new Error(`Unknown rule type: ${rule.type}`);
  }

  for (const check of rule._checks) {
    const message = check(value, label);
    if (message) return { error: message };
  }
  return { value };
}

/**
 * ตรวจ object ตาม schema
 * @param {Record<string, Rule>} schema
 * @param {any} input
 * @returns {{ value: object, errors: Array<{field: string, message: string}> | null }}
 */
function validateObject(schema, input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const value = {};
  const errors = [];
  for (const [field, rule] of Object.entries(schema)) {
    const raw = Object.prototype.hasOwnProperty.call(source, field) ? source[field] : undefined;
    const result = validateValue(rule, raw, field);
    if (result.error) errors.push({ field, message: result.error });
    else if (!result.omit) value[field] = result.value;
  }
  return { value, errors: errors.length > 0 ? errors : null };
}

module.exports = { v, Rule, validateObject, validateValue };
