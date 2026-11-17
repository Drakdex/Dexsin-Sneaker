'use strict';

/**
 * server/utils/password.js
 * ---------------------------------------------------------------------------
 * Password hashing ด้วย scrypt (Node.js crypto ในตัว — ไม่มี native dependency)
 *
 * รูปแบบที่เก็บใน DB:
 *   scrypt$<N>$<r>$<p>$<salt base64url>$<hash base64url>
 *
 * - salt สุ่ม 16 bytes ต่อรหัสผ่าน
 * - เปรียบเทียบด้วย crypto.timingSafeEqual ป้องกัน timing attack
 * - เก็บพารามิเตอร์ไว้ใน hash จึงปรับความแรงในอนาคตได้ (needsRehash)
 */

const crypto = require('node:crypto');
const { promisify } = require('node:util');

const scryptAsync = promisify(crypto.scrypt);

const PARAMS = Object.freeze({
  N: 32768, // CPU/memory cost (2^15)
  r: 8,
  p: 1,
  keyLength: 64,
  saltLength: 16,
});

// memory ที่ต้องใช้ = 128 * N * r = 32 MiB → ตั้ง maxmem เผื่อไว้ 64 MiB
const MAXMEM = 64 * 1024 * 1024;

const PASSWORD_RULES = Object.freeze({
  minLength: 8,
  maxLength: 128,
});

/**
 * ตรวจนโยบายรหัสผ่าน: 8–128 ตัวอักษร, มีตัวอักษรอังกฤษ และตัวเลขอย่างน้อยอย่างละ 1
 * @param {string} password
 * @returns {string|null} ข้อความ error หรือ null ถ้าผ่าน
 */
function validatePasswordStrength(password) {
  if (typeof password !== 'string') return 'กรุณากรอกรหัสผ่าน';
  if (password.length < PASSWORD_RULES.minLength) {
    return `รหัสผ่านต้องมีอย่างน้อย ${PASSWORD_RULES.minLength} ตัวอักษร`;
  }
  if (password.length > PASSWORD_RULES.maxLength) {
    return `รหัสผ่านต้องไม่เกิน ${PASSWORD_RULES.maxLength} ตัวอักษร`;
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'รหัสผ่านต้องมีทั้งตัวอักษรภาษาอังกฤษและตัวเลข';
  }
  return null;
}

/**
 * Hash รหัสผ่าน
 * @param {string} password
 * @returns {Promise<string>}
 */
async function hashPassword(password) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new TypeError('password must be a non-empty string');
  }
  const salt = crypto.randomBytes(PARAMS.saltLength);
  const derived = await scryptAsync(password.normalize('NFKC'), salt, PARAMS.keyLength, {
    N: PARAMS.N,
    r: PARAMS.r,
    p: PARAMS.p,
    maxmem: MAXMEM,
  });
  return [
    'scrypt',
    PARAMS.N,
    PARAMS.r,
    PARAMS.p,
    salt.toString('base64url'),
    Buffer.from(derived).toString('base64url'),
  ].join('$');
}

/**
 * แยกส่วนประกอบของ hash
 * @param {string} stored
 * @returns {{N:number,r:number,p:number,salt:Buffer,hash:Buffer}|null}
 */
function parseHash(stored) {
  if (typeof stored !== 'string') return null;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return null;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (![N, r, p].every(Number.isInteger) || N < 2 || r < 1 || p < 1) return null;
  // N ต้องเป็นเลขยกกำลังของ 2
  if ((N & (N - 1)) !== 0) return null;
  const salt = Buffer.from(parts[4], 'base64url');
  const hash = Buffer.from(parts[5], 'base64url');
  if (salt.length === 0 || hash.length === 0) return null;
  return { N, r, p, salt, hash };
}

/**
 * ตรวจรหัสผ่านกับ hash ที่เก็บไว้
 * @param {string} password
 * @param {string} stored
 * @returns {Promise<boolean>}
 */
async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || password.length === 0) return false;
  const parsed = parseHash(stored);
  if (!parsed) return false;
  const derived = await scryptAsync(password.normalize('NFKC'), parsed.salt, parsed.hash.length, {
    N: parsed.N,
    r: parsed.r,
    p: parsed.p,
    maxmem: Math.max(MAXMEM, 128 * parsed.N * parsed.r * 2),
  });
  const derivedBuf = Buffer.from(derived);
  if (derivedBuf.length !== parsed.hash.length) return false;
  return crypto.timingSafeEqual(derivedBuf, parsed.hash);
}

/**
 * ตรวจว่าควร hash ใหม่หรือไม่ (เมื่อเพิ่มความแรงของพารามิเตอร์ในอนาคต)
 * @param {string} stored
 * @returns {boolean}
 */
function needsRehash(stored) {
  const parsed = parseHash(stored);
  if (!parsed) return true;
  return parsed.N < PARAMS.N || parsed.r < PARAMS.r || parsed.p < PARAMS.p
    || parsed.hash.length < PARAMS.keyLength;
}

/**
 * Hash จำลองสำหรับใช้ตอน "ไม่พบผู้ใช้" เพื่อให้เวลาตอบสนองใกล้เคียงกัน
 * ป้องกันการเดาว่าอีเมลมีอยู่ในระบบหรือไม่ (user enumeration via timing)
 */
let dummyHashPromise = null;
function getDummyHash() {
  if (!dummyHashPromise) dummyHashPromise = hashPassword(crypto.randomBytes(24).toString('hex'));
  return dummyHashPromise;
}

module.exports = {
  PASSWORD_RULES,
  validatePasswordStrength,
  hashPassword,
  verifyPassword,
  needsRehash,
  getDummyHash,
};
