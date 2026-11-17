'use strict';

/**
 * server/utils/promptpay.js — QR พร้อมเพย์ (Thai QR Payment / EMVCo Merchant-Presented Mode)
 * ---------------------------------------------------------------------------
 * payload = ชุด TLV (tag 2 หลัก + ความยาว 2 หลัก + ค่า) ปิดท้ายด้วย CRC-16/CCITT-FALSE
 *   00 "01"                       Payload Format Indicator
 *   01 "11" | "12"                11 = QR ใช้ซ้ำ (ไม่มียอด) · 12 = QR ครั้งเดียว (มียอดเงิน)
 *   29 Merchant Account (PromptPay)
 *        00 "A000000677010111"    AID ของพร้อมเพย์
 *        01 "0066" + เบอร์ไม่มี 0 นำหน้า (13 หลัก)   — เบอร์มือถือ
 *        02 เลขประจำตัวผู้เสียภาษี/บัตรประชาชน 13 หลัก
 *   58 "TH"                       ประเทศ
 *   53 "764"                      สกุลเงินบาท (ISO 4217)
 *   54 "1234.50"                  ยอดเงิน (มีเฉพาะ QR แบบมียอด)
 * (เรียง tag ตามแบบที่ใช้กันทั่วไปในไทย — ผู้อ่าน QR แยกตาม tag ลำดับจึงไม่มีผล แต่เลือกแบบที่แอปทดสอบกันมามาก)
 *   63 CRC (4 หลัก hex ตัวใหญ่)   คิดจากข้อความทั้งหมดรวม "6304"
 * แอปธนาคารแสดงชื่อเจ้าของพร้อมเพย์และยอดเงินให้ลูกค้าตรวจก่อนยืนยันโอนเสมอ
 */

const AID_PROMPTPAY = 'A000000677010111';

const tlv = (tag, value) => `${tag}${String(value.length).padStart(2, '0')}${value}`;

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) — ค่าตรวจมาตรฐาน: crc16('123456789') = 0x29B1 */
function crc16(text) {
  let crc = 0xffff;
  for (const byte of Buffer.from(text, 'utf8')) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i += 1) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

/** เบอร์มือถือ 10 หลัก (0xxxxxxxxx) หรือเลข 13 หลัก → { tag, value } · รูปแบบอื่น → null */
function accountOf(id) {
  const digits = String(id || '').replace(/[^0-9]/g, '');
  if (/^0\d{9}$/.test(digits)) return { tag: '01', value: `0066${digits.slice(1)}`, kind: 'mobile' };
  if (/^\d{13}$/.test(digits)) return { tag: '02', value: digits, kind: 'national_id' };
  return null;
}

/**
 * @param {string} id       เบอร์มือถือ หรือเลข 13 หลัก
 * @param {number|null} [amount]  ยอดเงินบาท (> 0, ทศนิยม 2 ตำแหน่ง) · null = QR ไม่ระบุยอด (ลูกค้ากรอกเอง)
 * @returns {string} payload สำหรับสร้าง QR
 */
function buildPayload(id, amount = null) {
  const acc = accountOf(id);
  if (!acc) throw new Error('PromptPay ID ต้องเป็นเบอร์มือถือ 10 หลัก หรือเลข 13 หลัก');
  const hasAmount = amount !== null && amount !== undefined;
  if (hasAmount && !(Number.isFinite(Number(amount)) && Number(amount) > 0 && Number(amount) < 10_000_000)) {
    throw new Error('ยอดเงินต้องมากกว่า 0');
  }
  const body = [
    tlv('00', '01'),
    tlv('01', hasAmount ? '12' : '11'),
    tlv('29', tlv('00', AID_PROMPTPAY) + tlv(acc.tag, acc.value)),
    tlv('58', 'TH'),
    tlv('53', '764'),
    hasAmount ? tlv('54', Number(amount).toFixed(2)) : '',
  ].join('');
  const withCrcTag = `${body}6304`;
  return withCrcTag + crc16(withCrcTag).toString(16).toUpperCase().padStart(4, '0');
}

/** อ่าน payload กลับเป็น { tag: value } (ใช้ตรวจใน test) */
function parseTlv(text) {
  const out = {};
  let i = 0;
  while (i < text.length) {
    const tag = text.slice(i, i + 2);
    const len = Number(text.slice(i + 2, i + 4));
    if (!Number.isInteger(len)) throw new Error(`TLV เสียที่ตำแหน่ง ${i}`);
    out[tag] = text.slice(i + 4, i + 4 + len);
    i += 4 + len;
  }
  return out;
}

/** QR เป็น SVG (สีเข้มบนพื้นขาว + ขอบว่างตามมาตรฐาน) — ไม่มี script/ลิงก์ภายนอก */
async function qrSvg(payload) {
  const QRCode = require('qrcode');
  return QRCode.toString(payload, { type: 'svg', errorCorrectionLevel: 'M', margin: 4, color: { dark: '#000000', light: '#FFFFFF' } });
}

/** QR เป็น PNG (สำหรับบันทึกลงอัลบั้มแล้วเลือกในแอปธนาคาร — iPhone บันทึก SVG ลงรูปภาพไม่ได้) */
async function qrPng(payload) {
  const QRCode = require('qrcode');
  return QRCode.toBuffer(payload, { type: 'png', errorCorrectionLevel: 'M', margin: 4, width: 720, color: { dark: '#000000', light: '#FFFFFF' } });
}

/** ซ่อนกลางเลข เช่น 081-xxx-5678 (แสดงให้ลูกค้าเทียบกับชื่อในแอปธนาคาร) */
function maskId(id) {
  const d = String(id || '').replace(/[^0-9]/g, '');
  if (d.length === 10) return `${d.slice(0, 3)}-xxx-${d.slice(6)}`;
  if (d.length === 13) return `${d.slice(0, 1)}-xxxx-xxxxx-${d.slice(10, 12)}-${d.slice(12)}`;
  return '';
}

module.exports = { buildPayload, parseTlv, crc16, accountOf, qrSvg, qrPng, maskId, AID_PROMPTPAY };
