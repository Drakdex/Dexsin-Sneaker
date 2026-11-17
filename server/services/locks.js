'use strict';

/**
 * server/services/locks.js — ล็อกแถวเพื่อให้คำขอพร้อมกันเข้าแถวทีละคำขอ (Phase 10.2)
 * ---------------------------------------------------------------------------
 * ปัญหา: การตรวจแบบ "นับก่อน แล้วค่อยเพิ่ม" (COUNT → INSERT) ไม่ปลอดภัยเมื่อมี 2 คำขอพร้อมกัน
 *   ทั้งสองอ่านได้จำนวนเดิมก่อนอีกฝ่าย commit จึงผ่านทั้งคู่ เช่น
 *   - รหัสส่วนลดจำกัด "ต่อสมาชิก" (promotion_usages) · ของรางวัลจำกัดต่อสมาชิก (reward_redemptions)
 *   - การจองที่เปิดอยู่ไม่เกิน N รายการต่อสมาชิก · ความจุของช่วงเวลานัด (ทุกสมาชิกรวมกัน)
 *   - กดสั่งซื้อซ้ำจากตะกร้าเดียวกันใน 2 แท็บ → ได้ 2 คำสั่งซื้อ
 * วิธีแก้: เรียกฟังก์ชันในไฟล์นี้เป็น "คำสั่งแรก" ของ transaction
 *   MySQL/InnoDB: UPDATE จับ row lock (X) ไว้จน commit — อีกคำขอรอจนคำขอแรกจบ
 *     และเพราะเป็นคำสั่งแรก snapshot ของ REPEATABLE READ จะเกิดหลังได้ล็อก จึงเห็นข้อมูลที่อีกฝ่าย commit แล้ว
 *     (mysql2 beginTransaction() = START TRANSACTION ธรรมดา ไม่ใช่ WITH CONSISTENT SNAPSHOT)
 *   SQLite (unit test): transaction เขียนทีละรายการอยู่แล้ว — คำสั่งนี้ไม่มีผลข้างเคียง
 * ค่าที่ "อัปเดต" เท่าค่าเดิม → ไม่เปลี่ยนข้อมูล และไม่ทำให้ updated_at (ON UPDATE) เปลี่ยน
 * ข้อห้าม: ห้ามมี SELECT ธรรมดาก่อนเรียกฟังก์ชันเหล่านี้ใน transaction เดียวกัน
 */

/** คำขอของสมาชิกคนเดียวกัน (สั่งซื้อ / แลกของรางวัล / จอง) ทำทีละคำขอ — สมาชิกคนอื่นไม่ต้องรอ */
async function lockMember(tx, userId) {
  await tx.query('UPDATE users SET token_version = token_version WHERE id = ?', [userId]);
}

/** การสร้างการจองทั้งร้านทำทีละรายการ — กันช่วงเวลานัดเกินความจุเมื่อหลายคนจองช่องสุดท้ายพร้อมกัน */
async function lockBookingSlots(tx) {
  await tx.query("UPDATE store_settings SET value_type = value_type WHERE setting_key = 'booking.max_per_slot'");
}

module.exports = { lockMember, lockBookingSlots };
