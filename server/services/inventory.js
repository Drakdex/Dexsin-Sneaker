'use strict';

/**
 * server/services/inventory.js — การเปลี่ยนสต็อกทุกแบบ (ต้องเรียกภายใน withTransaction เท่านั้น)
 * ---------------------------------------------------------------------------
 * ทำตามสัญญาใน docs/DATABASE.md §4
 *   reserve()  กันสต็อก (สั่งซื้อ / จอง)      — UPDATE แบบมีเงื่อนไข: ของว่างต้องพอ
 *   release()  คืนสต็อกที่กันไว้ (ยกเลิก / หมดเวลา)
 *   sell()     ตัดสต็อกจริงเมื่อชำระเงินแล้ว (on_hand และ reserved ลดพร้อมกัน)
 *   restock()  Admin เติมสต็อก (Phase 8)
 *   adjust()   Admin ปรับยอดคงคลัง — ห้ามต่ำกว่า reserved (Phase 8)
 *   returnStock() รับของคืนเข้าคลังหลังคืนเงิน (Phase 11.2)
 * affectedRows = 0 → สต็อกไม่พอ/ข้อมูลไม่ตรง → throw ให้ทั้ง transaction ROLLBACK (ไม่มีการขายบางส่วน)
 * ทุกครั้งบันทึก inventory_movements ใน transaction เดียวกัน
 */

const AppError = require('../utils/AppError');

async function movement(tx, { variantId, type, change, refType, refId, note = null, by = null }) {
  const inv = await tx.queryOne('SELECT quantity_on_hand, quantity_reserved FROM inventory WHERE variant_id = ?', [variantId]);
  await tx.query(
    `INSERT INTO inventory_movements (variant_id, movement_type, quantity_change, on_hand_after, reserved_after, reference_type, reference_id, note, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [variantId, type, change, inv.quantity_on_hand, inv.quantity_reserved, refType, refId, note, by],
  );
}

/** เรียง variant_id จากน้อยไปมากก่อนล็อก เพื่อลดโอกาส deadlock เมื่อหลายคำสั่งซื้อแย่งกัน */
function sortLines(lines) {
  return [...lines].sort((a, b) => a.variantId - b.variantId);
}

async function reserve(tx, lines, ref) {
  for (const l of sortLines(lines)) {
    const r = await tx.query(
      'UPDATE inventory SET quantity_reserved = quantity_reserved + ? WHERE variant_id = ? AND quantity_on_hand - quantity_reserved >= ?',
      [l.quantity, l.variantId, l.quantity],
    );
    if (Number(r.affectedRows) !== 1) {
      throw AppError.conflict(`${l.label || 'สินค้า'} มีไม่พอสำหรับจำนวนที่เลือก`, 'OUT_OF_STOCK', [{ field: `variant:${l.variantId}`, message: 'สต็อกไม่พอ' }]);
    }
    await movement(tx, { variantId: l.variantId, type: 'reserve', change: l.quantity, ...ref });
  }
}

async function release(tx, lines, ref) {
  for (const l of sortLines(lines)) {
    const r = await tx.query(
      'UPDATE inventory SET quantity_reserved = quantity_reserved - ? WHERE variant_id = ? AND quantity_reserved >= ?',
      [l.quantity, l.variantId, l.quantity],
    );
    if (Number(r.affectedRows) !== 1) throw new Error(`inventory.release: reserved ไม่พอสำหรับ variant ${l.variantId}`);
    await movement(tx, { variantId: l.variantId, type: 'release', change: -l.quantity, ...ref });
  }
}

async function sell(tx, lines, ref) {
  for (const l of sortLines(lines)) {
    const r = await tx.query(
      `UPDATE inventory SET quantity_on_hand = quantity_on_hand - ?, quantity_reserved = quantity_reserved - ?
        WHERE variant_id = ? AND quantity_reserved >= ? AND quantity_on_hand >= ?`,
      [l.quantity, l.quantity, l.variantId, l.quantity, l.quantity],
    );
    if (Number(r.affectedRows) !== 1) throw new Error(`inventory.sell: ข้อมูลสต็อกไม่ตรงสำหรับ variant ${l.variantId}`);
    await movement(tx, { variantId: l.variantId, type: 'sale', change: -l.quantity, ...ref });
  }
}

/**
 * รับสินค้าคืนเข้าคลังหลังคืนเงินคำสั่งซื้อที่ชำระแล้ว (Phase 11.2) — on_hand + qty · movement 'return'
 * (ของที่ขายแล้วไม่ได้ถูกกันไว้ จึงไม่แตะ reserved)
 */
async function returnStock(tx, lines, ref) {
  for (const l of sortLines(lines)) {
    const r = await tx.query('UPDATE inventory SET quantity_on_hand = quantity_on_hand + ? WHERE variant_id = ?', [l.quantity, l.variantId]);
    if (Number(r.affectedRows) !== 1) throw new Error(`inventory.returnStock: ไม่พบสต็อกของ variant ${l.variantId}`);
    await movement(tx, { variantId: l.variantId, type: 'return', change: l.quantity, ...ref });
  }
}

/**
 * เติมสต็อก (Admin รับของเข้า) — on_hand + qty · movement 'restock'
 * @param {{ refId?: number|null, note?: string|null, by: number }} ref  by = id ของ Admin
 */
async function restock(tx, variantId, quantity, { refId = null, note = null, by }) {
  if (!Number.isInteger(quantity) || quantity <= 0) throw AppError.validation([{ field: 'quantity', message: 'จำนวนที่เติมต้องมากกว่า 0' }]);
  const r = await tx.query('UPDATE inventory SET quantity_on_hand = quantity_on_hand + ? WHERE variant_id = ?', [quantity, variantId]);
  if (Number(r.affectedRows) !== 1) throw AppError.notFound('ไม่พบสต็อกของตัวเลือกสินค้านี้', 'INVENTORY_NOT_FOUND');
  await movement(tx, { variantId, type: 'restock', change: quantity, refType: 'admin', refId, note, by });
}

/**
 * ปรับยอดคงคลังให้ตรงของจริง (นับสต็อก/ของเสีย) — ตั้ง on_hand = newOnHand · movement 'adjustment'
 * ห้ามต่ำกว่าจำนวนที่ถูกกันไว้ (reserved) เพราะเป็นของที่ขาย/จองไปแล้ว · ยอดเท่าเดิม = ไม่มีอะไรเปลี่ยน → 422
 */
async function adjust(tx, variantId, newOnHand, { refId = null, note, by }) {
  if (!Number.isInteger(newOnHand) || newOnHand < 0) throw AppError.validation([{ field: 'quantityOnHand', message: 'ยอดคงคลังต้องเป็นจำนวนเต็มตั้งแต่ 0' }]);
  const inv = await tx.queryOne('SELECT quantity_on_hand, quantity_reserved FROM inventory WHERE variant_id = ?', [variantId]);
  if (!inv) throw AppError.notFound('ไม่พบสต็อกของตัวเลือกสินค้านี้', 'INVENTORY_NOT_FOUND');
  const change = newOnHand - Number(inv.quantity_on_hand);
  if (change === 0) throw AppError.validation([{ field: 'quantityOnHand', message: 'ยอดคงคลังเท่าเดิม ไม่มีการเปลี่ยนแปลง' }]);
  const r = await tx.query(
    'UPDATE inventory SET quantity_on_hand = ? WHERE variant_id = ? AND quantity_on_hand = ? AND quantity_reserved <= ?',
    [newOnHand, variantId, inv.quantity_on_hand, newOnHand],
  );
  if (Number(r.affectedRows) !== 1) {
    throw AppError.conflict(`ต้องไม่น้อยกว่าจำนวนที่ถูกกันไว้ (${Number(inv.quantity_reserved)} คู่) หรือสต็อกเพิ่งเปลี่ยน กรุณาโหลดใหม่`, 'STOCK_BELOW_RESERVED',
      [{ field: 'quantityOnHand', message: `ต้องไม่น้อยกว่า ${Number(inv.quantity_reserved)}` }]);
  }
  await movement(tx, { variantId, type: 'adjustment', change, refType: 'admin', refId, note, by });
  return { before: Number(inv.quantity_on_hand), after: newOnHand, change };
}

module.exports = { reserve, release, sell, returnStock, restock, adjust };
