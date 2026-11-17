/**
 * public/assets/js/core/commerce.js — ส่วนที่ใช้ร่วมกันของหน้าตะกร้า/ชำระเงิน/คำสั่งซื้อ/บัญชี (Phase 7)
 *   requireMember()      ต้องเข้าสู่ระบบ — ถ้าไม่ได้เข้า ส่งไป /login?next=<หน้านี้>
 *   ORDER_STATUS, PAYMENT_STATUS, PAYMENT_METHOD, BOOKING_STATUS   ป้ายภาษาไทย
 *   thaiDate(), thaiDateTime(), orderUrl(), lineThumb(), money()
 */

import { h, formatTHB } from './dom.js';
import { getSession, loginUrl, setCartCount } from './session.js';
import { productMedia, placeholderTag } from './catalog-ui.js';

export const ORDER_STATUS = Object.freeze({
  pending_payment: 'รอชำระเงิน',
  paid: 'ชำระเงินแล้ว',
  processing: 'กำลังจัดเตรียม',
  shipped: 'จัดส่งแล้ว',
  delivered: 'ได้รับสินค้าแล้ว',
  completed: 'สำเร็จ',
  cancelled: 'ยกเลิกแล้ว',
  refunded: 'คืนเงินแล้ว',
});

export const PAYMENT_STATUS = Object.freeze({
  unpaid: 'ยังไม่ชำระ',
  pending_review: 'รอร้านตรวจสอบหลักฐาน',
  paid: 'ชำระแล้ว',
  rejected: 'หลักฐานไม่ผ่าน กรุณาแนบใหม่',
  refunded: 'คืนเงินแล้ว',
});

export const PAYMENT_METHOD = Object.freeze({
  bank_transfer: 'โอนเงินผ่านธนาคาร',
  promptpay: 'พร้อมเพย์',
  card_demo: 'บัตรเครดิต (จำลอง)',
  pay_at_store: 'ชำระที่ร้าน',
});

export const BOOKING_STATUS = Object.freeze({
  pending: 'รอร้านยืนยัน',
  confirmed: 'ยืนยันแล้ว',
  ready: 'พร้อมให้ลอง',
  completed: 'รับสินค้าแล้ว',
  cancelled: 'ยกเลิกแล้ว',
  expired: 'เลยเวลานัด',
  no_show: 'ไม่มารับ',
});

/** สถานะการแลกของรางวัล (reward_redemptions.status) — คูปองออกให้ทันที (fulfilled) · ของจริงรอร้านจัดเตรียม */
export const REDEMPTION_STATUS = Object.freeze({
  pending: 'รอร้านจัดเตรียม',
  approved: 'ร้านอนุมัติแล้ว รอนัดรับ',
  fulfilled: 'ได้รับแล้ว',
  cancelled: 'ยกเลิกแล้ว',
});

/** สถานะที่ถือว่า "จบแล้วแบบไม่สำเร็จ" — แสดงเป็นสีหม่น */
export const isClosed = (status) => ['cancelled', 'refunded', 'expired', 'no_show'].includes(status);

export const money = (n) => formatTHB(n);

const dateFmt = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' });
const dateTimeFmt = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
const weekdayFmt = new Intl.DateTimeFormat('th-TH', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' });

export const thaiDate = (iso) => (iso ? dateFmt.format(new Date(iso)) : '–');
export const thaiDateTime = (iso) => (iso ? dateTimeFmt.format(new Date(iso)) : '–');
/** 'YYYY-MM-DD' (วันที่ร้าน) → "อ. 17 พ.ย." */
export const thaiDay = (ymd) => weekdayFmt.format(new Date(`${ymd}T12:00:00+07:00`));

export const orderUrl = (orderNumber) => `/order?${new URLSearchParams({ no: orderNumber })}`;

/** ภาพย่อของรายการ (รูปจริง หรือภาพวาดพร้อมป้าย "ภาพตัวอย่าง") */
export function lineThumb(line) {
  const name = line.name || line.productName;
  const product = { name, slug: line.slug, brand: { name: line.brandName }, category: {}, image: line.image || null };
  const color = line.color ? { hex: line.color.hex, name: line.color.name } : { hex: '#ECE7DD' }; // snapshot ไม่มีสี → ลายเส้นสีไอวอรี
  return h('span', { class: 'cx-thumb', 'aria-hidden': 'true' }, productMedia(product, color), line.image ? null : placeholderTag());
}

/** ต้องเข้าสู่ระบบก่อน — คืน user หรือ null (กำลังพาไปหน้า login) */
export async function requireMember() {
  const user = await getSession();
  if (!user) {
    window.location.replace(loginUrl());
    return null;
  }
  return user;
}

/** อัปเดตตัวเลขตะกร้าบน header พร้อมจังหวะเด้งสั้น ๆ */
export function bumpCart(count) {
  setCartCount(count);
  const link = document.querySelector('[data-cart-link]');
  if (!link) return;
  link.classList.remove('is-bump');
  void link.offsetWidth; // เริ่ม animation ใหม่
  link.classList.add('is-bump');
}
