'use strict';

/**
 * server/services/admin/bookings.service.js — จัดการการจองลองที่ร้าน (Phase 8.3)
 * ---------------------------------------------------------------------------
 *   list()       กรองสถานะ/วันนัดรับ/ค้นหา (เลขจอง ชื่อ อีเมล เบอร์) + allowed ต่อแถว
 *   confirm()    pending → confirmed (ร้านรับทราบ/กันของแล้ว)
 *   ready()      confirmed → ready (เตรียมของไว้ให้ลองแล้ว)
 *   complete()   ready → completed: transaction เดียว
 *                  สร้าง order channel = store_pickup + order_items (ราคา ณ วันจอง) + payment pay_at_store
 *                  → checkout.markPaid (ขายสต็อกที่จองไว้, sold_count, คะแนน, โบนัสวันเกิด) → order completed
 *                  → booking completed + order_id
 *   cancel()     pending/confirmed/ready → cancelled (เหตุผลบังคับ) → bookings.close คืนสต็อก
 *   noShow()     confirmed/ready ที่เลยเวลานัดแล้ว → no_show → bookings.close คืนสต็อก
 * ทุกการเปลี่ยนแปลง: UPDATE แบบมีเงื่อนไขสถานะเดิม + admin_activity_logs ใน transaction เดียว
 */

const AppError = require('../../utils/AppError');
const time = require('../../utils/storeTime');
const { randomCode } = require('../checkout.service');
const { likeContains, num, int } = require('./common');

const ACTIVE = ['pending', 'confirmed', 'ready'];

const SELECT = `
  SELECT bk.*, p.id AS product_id, p.name, p.slug, b.name AS brand_name, pc.color_name, s.label AS size_label, pv.sku,
         u.first_name, u.last_name, u.email, u.phone, o.order_number,
         COALESCE(i.quantity_on_hand - i.quantity_reserved, 0) AS available
    FROM bookings bk
    JOIN users u             ON u.id = bk.user_id
    JOIN product_variants pv ON pv.id = bk.variant_id
    JOIN product_colors pc   ON pc.id = pv.color_id
    JOIN sizes s             ON s.id = pv.size_id
    JOIN products p          ON p.id = pv.product_id
    JOIN brands b            ON b.id = p.brand_id
    LEFT JOIN inventory i    ON i.variant_id = bk.variant_id
    LEFT JOIN orders o       ON o.id = bk.order_id`;

function createAdminBookingsService({ db, bookings, checkout, audit, now = () => new Date(), timezone = '+07:00' }) {
  const stamp = (d = now()) => time.toDb(d, timezone);
  const dateOf = (v) => time.fromDb(v, timezone).slice(0, 10);
  const pickupAt = (r) => `${dateOf(r.pickup_date)} ${String(r.pickup_time).slice(0, 5)}:00`;

  function allowed(r) {
    const due = pickupAt(r) <= stamp();
    return {
      confirm: r.status === 'pending',
      ready: r.status === 'confirmed',
      complete: r.status === 'ready',
      cancel: ACTIVE.includes(r.status),
      noShow: ['confirmed', 'ready'].includes(r.status) && due,
    };
  }

  function toRow(r) {
    return {
      bookingNumber: r.booking_number,
      status: r.status,
      quantity: int(r.quantity),
      unitPrice: num(r.unit_price),
      total: num(r.unit_price) * int(r.quantity),
      pickupDate: dateOf(r.pickup_date),
      pickupTime: String(r.pickup_time).slice(0, 5),
      customerNote: r.customer_note,
      adminNote: r.admin_note,
      cancelReason: r.cancel_reason,
      createdAt: time.iso(r.created_at, timezone),
      confirmedAt: time.iso(r.confirmed_at, timezone),
      completedAt: time.iso(r.completed_at, timezone),
      orderNumber: r.order_number || null,
      customer: { name: `${r.first_name} ${r.last_name}`.trim(), email: r.email, phone: r.phone },
      product: { name: r.name, slug: r.slug, brandName: r.brand_name, colorName: r.color_name, sizeLabel: r.size_label, sku: r.sku, available: int(r.available) },
      allowed: allowed(r),
    };
  }

  async function list({ status, date, q, page = 1, limit = 30 } = {}) {
    if (bookings) await bookings.expireOverdue();
    const where = [];
    const params = [];
    if (status) { where.push('bk.status = ?'); params.push(status); }
    if (date) { where.push('bk.pickup_date = ?'); params.push(date); }
    if (q) {
      const like = likeContains(q);
      where.push(`(bk.booking_number LIKE ? ESCAPE '!' OR u.email LIKE ? ESCAPE '!' OR u.first_name LIKE ? ESCAPE '!' OR u.last_name LIKE ? ESCAPE '!' OR u.phone LIKE ? ESCAPE '!')`);
      params.push(like, like, like, like, like);
    }
    const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const upcoming = date || ACTIVE.includes(status);
    const order = upcoming ? 'bk.pickup_date, bk.pickup_time, bk.id' : 'bk.pickup_date DESC, bk.pickup_time DESC, bk.id DESC';
    const [{ n }] = await db.query(`SELECT COUNT(*) AS n FROM bookings bk JOIN users u ON u.id = bk.user_id ${sqlWhere}`, params);
    const rows = await db.query(`${SELECT} ${sqlWhere} ORDER BY ${order} LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]);
    return { items: rows.map(toRow), meta: { page, limit, total: int(n) } };
  }

  async function one(run, bookingNumber) {
    const r = await run.queryOne(`${SELECT} WHERE bk.booking_number = ?`, [bookingNumber]);
    if (!r) throw AppError.notFound('ไม่พบการจองนี้', 'BOOKING_NOT_FOUND');
    return r;
  }

  async function get(bookingNumber) { return toRow(await one(db, bookingNumber)); }

  /** เปลี่ยนสถานะแบบมีเงื่อนไข (ไม่เกี่ยวกับสต็อก) */
  async function move(bookingNumber, from, to, extraSql, { adminId, ip }) {
    await db.withTransaction(async (tx) => {
      const b = await one(tx, bookingNumber);
      const at = stamp();
      const r = await tx.query(
        `UPDATE bookings SET status = ?, handled_by = ?, updated_at = ?${extraSql ? `, ${extraSql}` : ''} WHERE id = ? AND status = ?`,
        [to, adminId, at, ...(extraSql ? [at] : []), b.id, from],
      );
      if (Number(r.affectedRows) !== 1) throw AppError.conflict('สถานะการจองเปลี่ยนแล้ว กรุณาโหลดใหม่', 'BOOKING_STATE');
      await audit.log(tx, { adminId, ip, action: 'booking.status', entityType: 'booking', entityId: Number(b.id), details: { bookingNumber, from, to } });
    });
    return get(bookingNumber);
  }

  const confirm = (no, who) => move(no, 'pending', 'confirmed', 'confirmed_at = ?', who);
  const ready = (no, who) => move(no, 'confirmed', 'ready', null, who);

  async function cancel(bookingNumber, { reason } = {}, { adminId, ip }) {
    if (!reason || String(reason).trim().length < 3) throw AppError.validation([{ field: 'reason', message: 'กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร' }]);
    await db.withTransaction(async (tx) => {
      const b = await one(tx, bookingNumber);
      await bookings.close(tx, b, { status: 'cancelled', reason: `ร้านยกเลิก: ${reason}`.slice(0, 255), by: adminId, from: ACTIVE });
      await tx.query('UPDATE bookings SET handled_by = ? WHERE id = ?', [adminId, b.id]);
      await audit.log(tx, { adminId, ip, action: 'booking.status', entityType: 'booking', entityId: Number(b.id), details: { bookingNumber, from: b.status, to: 'cancelled', reason } });
    });
    return get(bookingNumber);
  }

  async function noShow(bookingNumber, { adminId, ip }) {
    await db.withTransaction(async (tx) => {
      const b = await one(tx, bookingNumber);
      if (!allowed(b).noShow) {
        throw AppError.conflict(['confirmed', 'ready'].includes(b.status) ? 'ยังไม่ถึงเวลานัดรับ บันทึกว่าไม่มารับไม่ได้' : 'สถานะการจองนี้บันทึกว่าไม่มารับไม่ได้', 'BOOKING_STATE');
      }
      await bookings.close(tx, b, { status: 'no_show', reason: 'ลูกค้าไม่มารับตามนัด (ร้านบันทึก)', by: adminId, from: ['confirmed', 'ready'] });
      await tx.query('UPDATE bookings SET handled_by = ? WHERE id = ?', [adminId, b.id]);
      await audit.log(tx, { adminId, ip, action: 'booking.status', entityType: 'booking', entityId: Number(b.id), details: { bookingNumber, from: b.status, to: 'no_show' } });
    });
    return get(bookingNumber);
  }

  /** ลูกค้ามารับสินค้า → สร้างคำสั่งซื้อรับที่ร้าน + ชำระที่ร้าน แล้วปิดการจอง */
  async function complete(bookingNumber, { adminId, ip }) {
    let orderNumber = null;
    await db.withTransaction(async (tx) => {
      const b = await one(tx, bookingNumber);
      const at = now();
      const placed = stamp(at);
      // ล็อกการจองก่อน (กันกดซ้ำ/สองหน้าจอพร้อมกัน)
      const lock = await tx.query("UPDATE bookings SET status = 'completed', completed_at = ?, handled_by = ?, updated_at = ? WHERE id = ? AND status = 'ready'",
        [placed, adminId, placed, b.id]);
      if (Number(lock.affectedRows) !== 1) throw AppError.conflict('การจองนี้ต้องอยู่ในสถานะ "พร้อมให้ลอง" ก่อนรับสินค้า', 'BOOKING_STATE');

      const qty = int(b.quantity);
      const unit = num(b.unit_price);
      const total = unit * qty;
      const p = time.parts(at, timezone);
      const datePart = `${String(p.y).slice(2)}${time.pad(p.m)}${time.pad(p.d)}`;
      let orderId = null;
      for (let attempt = 0; attempt < 5 && orderId === null; attempt += 1) {
        orderNumber = `DX${datePart}${randomCode(5)}`;
        try {
          const r = await tx.query(
            `INSERT INTO orders (order_number, user_id, channel, status, payment_status, subtotal, promotion_discount, birthday_discount,
                                 shipping_fee, total_amount, customer_note, admin_note, payment_due_at, placed_at, updated_at)
             VALUES (?, ?, 'store_pickup', 'pending_payment', 'unpaid', ?, 0, 0, 0, ?, ?, ?, NULL, ?, ?)`,
            [orderNumber, b.user_id, total, total, b.customer_note, `จากการจอง ${b.booking_number}`, placed, placed],
          );
          orderId = Number(r.insertId);
        } catch (error) {
          if (error.code !== 'ER_DUP_ENTRY') throw error;
        }
      }
      if (orderId === null) throw new Error('สร้างเลขคำสั่งซื้อไม่สำเร็จ');
      await tx.query(
        `INSERT INTO order_items (order_id, variant_id, product_id, product_name, brand_name, color_name, size_label, sku, unit_price, quantity, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [orderId, b.variant_id, b.product_id, b.name, b.brand_name, b.color_name, b.size_label, b.sku, unit, qty, total],
      );
      await tx.query("INSERT INTO payments (order_id, method, amount, status, is_demo, created_at) VALUES (?, 'pay_at_store', ?, 'pending', 0, ?)", [orderId, total, placed]);
      await tx.query('INSERT INTO order_status_history (order_id, from_status, to_status, note, changed_by, created_at) VALUES (?, NULL, ?, ?, ?, ?)',
        [orderId, 'pending_payment', `สร้างจากการจอง ${b.booking_number} (รับที่ร้าน)`, adminId, placed]);
      // ชำระที่ร้าน → ใช้ markPaid ตัวเดียวกับออนไลน์: ขายสต็อกที่จองไว้ (reserved → sold), sold_count, คะแนน, โบนัสวันเกิด
      const { points } = await checkout.markPaid(tx, orderId, { by: adminId, note: `ลูกค้าชำระที่ร้านและรับสินค้า (การจอง ${b.booking_number})` });
      await tx.query("UPDATE orders SET status = 'completed', delivered_at = ?, updated_at = ? WHERE id = ? AND status = 'paid'", [placed, placed, orderId]);
      await tx.query('INSERT INTO order_status_history (order_id, from_status, to_status, note, changed_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [orderId, 'paid', 'completed', 'ลูกค้ารับสินค้าที่ร้านแล้ว', adminId, placed]);
      await tx.query('UPDATE bookings SET order_id = ? WHERE id = ?', [orderId, b.id]);
      await audit.log(tx, { adminId, ip, action: 'booking.complete', entityType: 'booking', entityId: Number(b.id), details: { bookingNumber, orderNumber, total, points } });
    });
    return { booking: await get(bookingNumber), orderNumber };
  }

  return { list, get, confirm, ready, complete, cancel, noShow };
}

module.exports = { createAdminBookingsService };
