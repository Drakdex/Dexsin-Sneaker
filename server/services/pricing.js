'use strict';

/**
 * server/services/pricing.js — คำนวณราคา (ฟังก์ชันล้วน ไม่แตะฐานข้อมูล)
 *   ส่วนลดโปรโมชั่น · ส่วนลดวันเกิด · ค่าส่ง · คะแนนที่ได้
 * เงินคำนวณเป็น "สตางค์" (จำนวนเต็ม) เพื่อไม่ให้ทศนิยมเพี้ยน แล้วแปลงกลับเป็นบาท 2 ตำแหน่ง
 */

const toSatang = (baht) => Math.round(Number(baht) * 100);
const toBaht = (satang) => Math.round(satang) / 100;

/**
 * @param {{ discount_type: 'percent'|'fixed', discount_value: number, max_discount_amount?: number|null }} rule
 * @param {number} base  ยอดที่ส่วนลดนี้คิดจาก (บาท)
 */
function discountFor(rule, base) {
  const b = toSatang(base);
  if (b <= 0) return 0;
  let d = rule.discount_type === 'percent'
    ? Math.floor((b * Number(rule.discount_value)) / 100)
    : toSatang(rule.discount_value);
  if (rule.max_discount_amount !== null && rule.max_discount_amount !== undefined) d = Math.min(d, toSatang(rule.max_discount_amount));
  return toBaht(Math.max(0, Math.min(d, b)));
}

/** ยอดที่โปรโมชั่นแบบเจาะจงสินค้าใช้ได้ */
function eligibleSubtotal(lines, targets) {
  if (!targets) return toBaht(lines.reduce((s, l) => s + toSatang(l.lineTotal), 0));
  return toBaht(lines
    .filter((l) => targets.some((t) => (t.product_id && Number(t.product_id) === l.productId)
      || (t.brand_id && Number(t.brand_id) === l.brandId)
      || (t.category_id && Number(t.category_id) === l.categoryId)))
    .reduce((s, l) => s + toSatang(l.lineTotal), 0));
}

/**
 * รวมยอดคำสั่งซื้อ — ผลลัพธ์ผ่าน CHECK chk_orders_total เสมอ
 * total = subtotal - promotion - birthday + shipping (ส่วนลดรวมไม่เกิน subtotal)
 * ค่าส่งฟรีเมื่อยอดสินค้าหลังหักส่วนลด ≥ freeThreshold
 */
function totals({ subtotal, promotionDiscount = 0, birthdayDiscount = 0, flatFee = 0, freeThreshold = null }) {
  const s = toSatang(subtotal);
  const p = Math.min(toSatang(promotionDiscount), s);
  const b = Math.min(toSatang(birthdayDiscount), s - p);
  const merchandise = s - p - b;
  const free = freeThreshold !== null && freeThreshold !== undefined && merchandise >= toSatang(freeThreshold);
  const ship = s === 0 || free ? 0 : toSatang(flatFee);
  return {
    subtotal: toBaht(s),
    promotionDiscount: toBaht(p),
    birthdayDiscount: toBaht(b),
    shippingFee: toBaht(ship),
    total: toBaht(merchandise + ship),
    freeShippingRemaining: freeThreshold && !free ? toBaht(toSatang(freeThreshold) - merchandise) : 0,
  };
}

/** คะแนนจากยอดสินค้าหลังหักส่วนลด (ไม่รวมค่าส่ง) */
function pointsFor(amount, rule) {
  if (!rule) return 0;
  const a = Number(amount);
  if (a < Number(rule.min_order_amount || 0)) return 0;
  return Math.max(0, Math.floor((a / Number(rule.amount_per_point)) * Number(rule.multiplier || 1)));
}

module.exports = { discountFor, eligibleSubtotal, totals, pointsFor, toSatang, toBaht };
