'use strict';

/**
 * server/services/admin/orders.service.js — จัดการคำสั่งซื้อและการชำระเงิน (Phase 8.2)
 * ---------------------------------------------------------------------------
 *   list()          ค้นหา/กรอง (สถานะ, สถานะชำระ, ช่วงวันที่, เลขที่/ชื่อ/อีเมล) + แบ่งหน้า
 *   detail()        รายการสินค้า ที่อยู่ ไทม์ไลน์ การชำระเงินทุกครั้ง + allowed (ปุ่มที่ทำได้ — กติกาเดียวกับ server)
 *   slipFile()      ไฟล์สลิป (private) ของ payment — controller สตรีมให้หลังตรวจสิทธิ์
 *   approve()       ตรวจสลิปผ่าน → checkout.markPaid (ตัดสต็อก, sold_count, คะแนน, โบนัสวันเกิด) — ไม่เขียน logic ซ้ำ
 *   reject()        สลิปไม่ผ่าน (เหตุผลบังคับ) → ลูกค้าแนบใหม่ได้ · ขยายเวลาชำระให้อย่างน้อย order.payment_window_hours
 *   cancel()        ยกเลิกคำสั่งซื้อที่ยังไม่ชำระ → checkout.cancelOrder (คืนสต็อก/สิทธิ์โค้ด/สิทธิ์วันเกิด)
 *   setStatus()     เดินหน้าตาม ORDER_TRANSITIONS: paid→processing→shipped(ขนส่ง+เลขพัสดุ)→delivered→completed
 *                   (processing→completed สำหรับรับที่ร้าน)
 *   refund()        (11.2) ยกเลิก + คืนเงินคำสั่งซื้อที่ชำระแล้ว: คืนสต็อก (return) · หักคะแนน (reversal) · คืนสิทธิ์โค้ด/วันเกิด
 *   setNote()       หมายเหตุของร้าน (ลูกค้าไม่เห็น)
 * ทุกการเปลี่ยนแปลง: UPDATE แบบมีเงื่อนไขสถานะเดิม + order_status_history + admin_activity_logs ใน transaction เดียว
 */

const AppError = require('../../utils/AppError');
const time = require('../../utils/storeTime');
const { ORDER_TRANSITIONS } = require('../../config/constants');
const { likeContains, num, int, truthy, dayStart, dayEnd } = require('./common');
const inventory = require('../inventory');

/** สถานะที่คืนเงินได้ (11.2) — ชำระแล้วทุกขั้น จนถึงสำเร็จ */
const REFUNDABLE = Object.freeze(['paid', 'processing', 'shipped', 'delivered', 'completed']);

/** สถานะที่ผู้ดูแลเลื่อนไปได้ใน Phase 8 (การคืนเงินหลังชำระแยกเป็น refund() — 11.2) */
const FORWARD = Object.freeze({
  paid: ['processing'],
  processing: ['shipped', 'completed'],
  shipped: ['delivered'],
  delivered: ['completed'],
});

function createAdminOrdersService({ db, checkout, audit, settings = async () => ({}), now = () => new Date(), timezone = '+07:00' }) {
  const stamp = (d = now()) => time.toDb(d, timezone);
  const iso = (v) => time.iso(v, timezone);

  async function history(tx, orderId, from, to, note, by) {
    await tx.query('INSERT INTO order_status_history (order_id, from_status, to_status, note, changed_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [orderId, from, to, note, by, stamp()]);
  }

  async function findOrder(run, orderNumber) {
    const o = await run.queryOne('SELECT * FROM orders WHERE order_number = ?', [orderNumber]);
    if (!o) throw AppError.notFound('ไม่พบคำสั่งซื้อนี้', 'ORDER_NOT_FOUND');
    return o;
  }

  // ---------------------------------------------------------------- อ่าน
  async function list({ status, payment_status: paymentStatus, q, from, to, page = 1, limit = 20 } = {}) {
    if (checkout) await checkout.expireOverdue();
    const where = [];
    const params = [];
    if (status) { where.push('o.status = ?'); params.push(status); }
    if (paymentStatus) { where.push('o.payment_status = ?'); params.push(paymentStatus); }
    if (from) { where.push('o.placed_at >= ?'); params.push(dayStart(from)); }
    if (to) { where.push('o.placed_at <= ?'); params.push(dayEnd(to)); }
    if (q) {
      const like = likeContains(q);
      where.push(`(o.order_number LIKE ? ESCAPE '!' OR u.email LIKE ? ESCAPE '!' OR u.first_name LIKE ? ESCAPE '!'
                   OR u.last_name LIKE ? ESCAPE '!' OR o.ship_recipient_name LIKE ? ESCAPE '!' OR o.ship_phone LIKE ? ESCAPE '!')`);
      params.push(like, like, like, like, like, like);
    }
    const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ n }] = await db.query(`SELECT COUNT(*) AS n FROM orders o JOIN users u ON u.id = o.user_id ${sqlWhere}`, params);
    const rows = await db.query(
      `SELECT o.order_number, o.channel, o.status, o.payment_status, o.total_amount, o.placed_at, o.payment_due_at,
              u.first_name, u.last_name, u.email,
              (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi WHERE oi.order_id = o.id) AS item_count,
              (SELECT p.method FROM payments p WHERE p.order_id = o.id ORDER BY p.id DESC LIMIT 1) AS method
         FROM orders o JOIN users u ON u.id = o.user_id
         ${sqlWhere}
        ORDER BY o.placed_at DESC, o.id DESC
        LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit],
    );
    return {
      items: rows.map((o) => ({
        orderNumber: o.order_number,
        channel: o.channel,
        status: o.status,
        paymentStatus: o.payment_status,
        method: o.method,
        total: num(o.total_amount),
        itemCount: int(o.item_count),
        placedAt: iso(o.placed_at),
        paymentDueAt: iso(o.payment_due_at),
        customer: { name: `${o.first_name} ${o.last_name}`.trim(), email: o.email },
      })),
      meta: { page, limit, total: int(n) },
    };
  }

  function allowedFor(o, latestPayment) {
    const pending = o.status === 'pending_payment';
    return {
      approve: pending && o.payment_status === 'pending_review',
      reject: pending && o.payment_status === 'pending_review',
      cancel: pending,
      // 11.2 คืนเงิน · restockChoice = ส่งของออกไปแล้ว ผู้ดูแลเลือกได้ว่าได้ของคืนหรือไม่ (ยังไม่ส่ง = คืนสต็อกเสมอ)
      refund: o.payment_status === 'paid' && REFUNDABLE.includes(o.status),
      restockChoice: ['shipped', 'delivered', 'completed'].includes(o.status),
      next: FORWARD[o.status] || [],
      latestPaymentId: latestPayment ? Number(latestPayment.id) : null,
    };
  }

  async function detail(orderNumber) {
    if (checkout) await checkout.expireOverdue();
    const o = await findOrder(db, orderNumber);
    const [user, items, payments, hist, booking] = await Promise.all([
      db.queryOne('SELECT id, first_name, last_name, email, phone, status FROM users WHERE id = ?', [o.user_id]),
      db.query(
        `SELECT oi.*, p.slug, (SELECT COALESCE(i.quantity_on_hand - i.quantity_reserved, 0) FROM inventory i WHERE i.variant_id = oi.variant_id) AS available
           FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ? ORDER BY oi.id`, [o.id]),
      db.query(
        `SELECT p.*, m.mime_type, u.first_name AS reviewer_first, u.last_name AS reviewer_last
           FROM payments p LEFT JOIN media_files m ON m.id = p.slip_media_id LEFT JOIN users u ON u.id = p.reviewed_by
          WHERE p.order_id = ? ORDER BY p.id DESC`, [o.id]),
      db.query(
        `SELECT h.from_status, h.to_status, h.note, h.created_at, u.role, u.first_name, u.last_name
           FROM order_status_history h LEFT JOIN users u ON u.id = h.changed_by
          WHERE h.order_id = ? ORDER BY h.created_at, h.id`, [o.id]),
      db.queryOne('SELECT booking_number FROM bookings WHERE order_id = ?', [o.id]),
    ]);
    return {
      orderNumber: o.order_number,
      channel: o.channel,
      status: o.status,
      paymentStatus: o.payment_status,
      placedAt: iso(o.placed_at),
      paidAt: iso(o.paid_at),
      shippedAt: iso(o.shipped_at),
      deliveredAt: iso(o.delivered_at),
      cancelledAt: iso(o.cancelled_at),
      paymentDueAt: iso(o.payment_due_at),
      cancelReason: o.cancel_reason,
      customer: user ? { id: Number(user.id), name: `${user.first_name} ${user.last_name}`.trim(), email: user.email, phone: user.phone, status: user.status } : null,
      shipping: {
        recipientName: o.ship_recipient_name, phone: o.ship_phone, address: o.ship_address, province: o.ship_province,
        postalCode: o.ship_postal_code, carrier: o.shipping_carrier, trackingNumber: o.tracking_number,
      },
      customerNote: o.customer_note,
      adminNote: o.admin_note,
      bookingNumber: booking ? booking.booking_number : null,
      totals: {
        subtotal: num(o.subtotal), promotionCode: o.promotion_code, promotionDiscount: num(o.promotion_discount),
        birthdayDiscount: num(o.birthday_discount), shippingFee: num(o.shipping_fee), total: num(o.total_amount), pointsEarned: int(o.points_earned),
      },
      items: items.map((i) => ({
        productName: i.product_name, brandName: i.brand_name, colorName: i.color_name, sizeLabel: i.size_label, sku: i.sku,
        unitPrice: num(i.unit_price), quantity: int(i.quantity), lineTotal: num(i.line_total), slug: i.slug, available: int(i.available),
      })),
      payments: payments.map((p) => ({
        id: Number(p.id), method: p.method, amount: num(p.amount), status: p.status, isDemo: truthy(p.is_demo),
        hasSlip: p.slip_media_id !== null, slipUrl: p.slip_media_id !== null ? `/api/v1/admin/payments/${Number(p.id)}/slip` : null,
        transferReference: p.transfer_reference, transferredAt: iso(p.transferred_at), rejectReason: p.reject_reason,
        reviewedAt: iso(p.reviewed_at), reviewer: p.reviewer_first ? `${p.reviewer_first} ${p.reviewer_last}`.trim() : null,
        createdAt: iso(p.created_at),
      })),
      timeline: hist.map((x) => ({
        from: x.from_status, to: x.to_status, note: x.note, at: iso(x.created_at),
        by: x.role === 'admin' ? `ร้าน (${`${x.first_name} ${x.last_name}`.trim()})` : x.role ? 'ลูกค้า' : 'ระบบ',
      })),
      allowed: allowedFor(o, payments[0]),
    };
  }

  /** ไฟล์สลิปของ payment (ต้องเป็นไฟล์ private context payment_slip เท่านั้น) */
  async function slipFile(paymentId) {
    const r = await db.queryOne(
      `SELECT m.file_path, m.mime_type FROM payments p JOIN media_files m ON m.id = p.slip_media_id
        WHERE p.id = ? AND m.visibility = 'private' AND m.context = 'payment_slip'`, [paymentId]);
    if (!r) throw AppError.notFound('ไม่พบหลักฐานการโอนของรายการนี้', 'SLIP_NOT_FOUND');
    return { filePath: r.file_path, mimeType: r.mime_type };
  }

  // ---------------------------------------------------------------- เปลี่ยนแปลง
  async function approve(orderNumber, { adminId, ip }) {
    await db.withTransaction(async (tx) => {
      const o = await findOrder(tx, orderNumber);
      if (o.status !== 'pending_payment' || o.payment_status !== 'pending_review') {
        throw AppError.conflict('คำสั่งซื้อนี้ไม่ได้รอตรวจสอบหลักฐานการโอน', 'ORDER_STATE');
      }
      const { points } = await checkout.markPaid(tx, o.id, { by: adminId, note: 'ร้านตรวจสอบหลักฐานการโอนแล้ว ยืนยันการชำระเงิน' });
      await audit.log(tx, { adminId, ip, action: 'payment.approve', entityType: 'order', entityId: Number(o.id), details: { orderNumber, total: num(o.total_amount), points } });
    });
    return detail(orderNumber);
  }

  const requireReason = (reason) => {
    if (!reason || String(reason).trim().length < 3) throw AppError.validation([{ field: 'reason', message: 'กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร' }]);
  };

  async function reject(orderNumber, { reason } = {}, { adminId, ip }) {
    requireReason(reason);
    await db.withTransaction(async (tx) => {
      const o = await findOrder(tx, orderNumber);
      if (o.status !== 'pending_payment' || o.payment_status !== 'pending_review') {
        throw AppError.conflict('คำสั่งซื้อนี้ไม่ได้รอตรวจสอบหลักฐานการโอน', 'ORDER_STATE');
      }
      const pay = await tx.queryOne("SELECT id FROM payments WHERE order_id = ? AND status = 'submitted' ORDER BY id DESC LIMIT 1", [o.id]);
      if (!pay) throw AppError.conflict('ไม่พบหลักฐานการโอนที่รอตรวจ', 'ORDER_STATE');
      const at = now();
      const s = await settings();
      const hours = Number(s['order.payment_window_hours']) > 0 ? Number(s['order.payment_window_hours']) : 24;
      const minDue = stamp(time.addMinutes(at, hours * 60));
      const due = o.payment_due_at && time.fromDb(o.payment_due_at, timezone) > minDue ? time.fromDb(o.payment_due_at, timezone) : minDue;
      await tx.query("UPDATE payments SET status = 'rejected', reject_reason = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ? AND status = 'submitted'",
        [reason, adminId, stamp(at), stamp(at), pay.id]);
      const r = await tx.query("UPDATE orders SET payment_status = 'rejected', payment_due_at = ?, updated_at = ? WHERE id = ? AND status = 'pending_payment' AND payment_status = 'pending_review'",
        [due, stamp(at), o.id]);
      if (Number(r.affectedRows) !== 1) throw AppError.conflict('สถานะคำสั่งซื้อเพิ่งเปลี่ยน กรุณาโหลดใหม่', 'ORDER_STATE');
      await history(tx, o.id, 'pending_payment', 'pending_payment', `ร้านปฏิเสธหลักฐานการโอน: ${reason}`.slice(0, 255), adminId);
      await audit.log(tx, { adminId, ip, action: 'payment.reject', entityType: 'order', entityId: Number(o.id), details: { orderNumber, reason, paymentDueAt: due } });
    });
    return detail(orderNumber);
  }

  async function cancel(orderNumber, { reason } = {}, { adminId, ip }) {
    requireReason(reason);
    await db.withTransaction(async (tx) => {
      const o = await findOrder(tx, orderNumber);
      if (o.status !== 'pending_payment') throw AppError.conflict('ยกเลิกได้เฉพาะคำสั่งซื้อที่ยังไม่ชำระเงิน', 'ORDER_STATE');
      await checkout.cancelOrder(tx, o, { by: adminId, reason: `ร้านยกเลิก: ${reason}`.slice(0, 255) });
      await audit.log(tx, { adminId, ip, action: 'order.cancel', entityType: 'order', entityId: Number(o.id), details: { orderNumber, reason } });
    });
    return detail(orderNumber);
  }

  async function setStatus(orderNumber, { to, carrier = null, trackingNumber = null, note = null }, { adminId, ip }) {
    await db.withTransaction(async (tx) => {
      const o = await findOrder(tx, orderNumber);
      const from = o.status;
      if (!(FORWARD[from] || []).includes(to) || !ORDER_TRANSITIONS[from].includes(to)) {
        throw AppError.conflict(`เปลี่ยนสถานะจาก "${from}" เป็น "${to}" ไม่ได้`, 'ORDER_STATE');
      }
      if (to === 'shipped' && (!carrier || !trackingNumber)) {
        throw AppError.validation([
          ...(carrier ? [] : [{ field: 'carrier', message: 'กรุณาระบุบริษัทขนส่ง' }]),
          ...(trackingNumber ? [] : [{ field: 'trackingNumber', message: 'กรุณาระบุเลขพัสดุ' }]),
        ]);
      }
      const at = stamp();
      const sets = ['status = ?', 'updated_at = ?'];
      const params = [to, at];
      if (to === 'shipped') { sets.push('shipping_carrier = ?', 'tracking_number = ?', 'shipped_at = ?'); params.push(carrier, trackingNumber, at); }
      if (to === 'delivered') { sets.push('delivered_at = ?'); params.push(at); }
      const r = await tx.query(`UPDATE orders SET ${sets.join(', ')} WHERE id = ? AND status = ?`, [...params, o.id, from]);
      if (Number(r.affectedRows) !== 1) throw AppError.conflict('สถานะคำสั่งซื้อเพิ่งเปลี่ยน กรุณาโหลดใหม่', 'ORDER_STATE');
      const label = to === 'shipped' ? `จัดส่งแล้ว ${carrier} เลขพัสดุ ${trackingNumber}` : null;
      await history(tx, o.id, from, to, [label, note].filter(Boolean).join(' · ') || null, adminId);
      await audit.log(tx, { adminId, ip, action: 'order.status', entityType: 'order', entityId: Number(o.id), details: { orderNumber, from, to, carrier, trackingNumber, note } });
    });
    return detail(orderNumber);
  }

  /**
   * 11.2 ยกเลิก + คืนเงินคำสั่งซื้อที่ชำระแล้ว (ทั้งจำนวน) — การโอนเงินคืนทำนอกระบบ ระบบบันทึกผลและย้อนสิ่งที่เกิดตอนชำระ:
   *   สถานะ refunded · payment refunded · sold_count ลด · คืนสิทธิ์รหัสส่วนลด/สิทธิ์วันเกิด
   *   สต็อก: ยังไม่ส่ง (paid/processing) ของอยู่ที่ร้าน → คืนเข้าคลังเสมอ · ส่งแล้ว → คืนเมื่อได้ของกลับ (restock = true)
   *   คะแนน: หักคะแนนที่ได้จากคำสั่งซื้อนี้ + โบนัสวันเกิด (ไม่เกินคงเหลือ — ส่วนที่ใช้ไปแล้วบันทึกเป็น shortfall)
   */
  async function refund(orderNumber, { reason, restock = false } = {}, { adminId, ip }) {
    if (!reason || String(reason).trim().length < 3) throw AppError.validation([{ field: 'reason', message: 'กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร' }]);
    let outcome = null;
    await db.withTransaction(async (tx) => {
      const o = await findOrder(tx, orderNumber);
      if (!REFUNDABLE.includes(o.status) || o.payment_status !== 'paid') {
        throw AppError.conflict('คืนเงินได้เฉพาะคำสั่งซื้อที่ชำระเงินแล้วและยังไม่ถูกยกเลิก', 'ORDER_STATE');
      }
      const atHome = ['paid', 'processing'].includes(o.status);
      const back = atHome || restock === true;
      const at = stamp();
      const r = await tx.query(
        "UPDATE orders SET status = 'refunded', payment_status = 'refunded', cancelled_at = ?, cancel_reason = ?, updated_at = ? WHERE id = ? AND status = ? AND payment_status = 'paid'",
        [at, `ร้านคืนเงิน: ${reason}`.slice(0, 255), at, o.id, o.status]);
      if (Number(r.affectedRows) !== 1) throw AppError.conflict('สถานะคำสั่งซื้อเพิ่งเปลี่ยน กรุณาโหลดใหม่', 'ORDER_STATE');

      const lines = (await tx.query('SELECT variant_id, product_id, quantity FROM order_items WHERE order_id = ?', [o.id]))
        .map((l) => ({ variantId: Number(l.variant_id), productId: Number(l.product_id), quantity: Number(l.quantity) }));
      if (back) await inventory.returnStock(tx, lines, { refType: 'order', refId: o.id, by: adminId, note: `คืนเงิน ${orderNumber}` });
      for (const l of lines) {
        await tx.query('UPDATE products SET sold_count = CASE WHEN sold_count >= ? THEN sold_count - ? ELSE 0 END WHERE id = ?', [l.quantity, l.quantity, l.productId]);
      }
      await tx.query("UPDATE payments SET status = 'refunded', updated_at = ? WHERE order_id = ? AND status = 'approved'", [at, o.id]);

      // คืนสิทธิ์รหัสส่วนลด / สิทธิ์ส่วนลดวันเกิด (เหมือนยกเลิกก่อนชำระ)
      const usage = await tx.queryOne('SELECT id, promotion_id FROM promotion_usages WHERE order_id = ? AND is_reverted = 0', [o.id]);
      if (usage) {
        await tx.query('UPDATE promotion_usages SET is_reverted = 1 WHERE id = ?', [usage.id]);
        await tx.query('UPDATE promotions SET used_count = used_count - 1 WHERE id = ? AND used_count > 0', [usage.promotion_id]);
      }
      await tx.query("DELETE FROM birthday_claims WHERE order_id = ? AND benefit_type = 'discount'", [o.id]);

      // หักคะแนนคืน: คะแนนจากคำสั่งซื้อ + โบนัสวันเกิดที่ได้จากคำสั่งซื้อนี้
      const bonus = await tx.queryOne("SELECT id, amount FROM birthday_claims WHERE order_id = ? AND benefit_type = 'bonus_points'", [o.id]);
      const toReverse = int(o.points_earned) + (bonus ? int(bonus.amount) : 0);
      if (bonus) await tx.query('DELETE FROM birthday_claims WHERE id = ?', [bonus.id]); // ได้รับสิทธิ์โบนัสใหม่จากคำสั่งซื้ออื่นในปีนี้
      let taken = 0;
      if (toReverse > 0) {
        const acc = await tx.queryOne('SELECT points_balance FROM loyalty_accounts WHERE user_id = ?', [o.user_id]);
        taken = Math.min(toReverse, acc ? int(acc.points_balance) : 0);
        if (taken > 0) {
          const d = await tx.query(
            `UPDATE loyalty_accounts SET points_balance = points_balance - ?,
                    lifetime_earned = CASE WHEN lifetime_earned >= ? THEN lifetime_earned - ? ELSE 0 END
              WHERE user_id = ? AND points_balance >= ?`, [taken, taken, taken, o.user_id, taken]);
          if (Number(d.affectedRows) !== 1) throw AppError.conflict('คะแนนของสมาชิกเพิ่งเปลี่ยน กรุณาลองใหม่', 'POINTS_CHANGED');
          const { points_balance: left } = await tx.queryOne('SELECT points_balance FROM loyalty_accounts WHERE user_id = ?', [o.user_id]);
          await tx.query(
            `INSERT INTO point_transactions (user_id, type, points, balance_after, reference_type, reference_id, description, created_by, created_at)
             VALUES (?, 'reversal', ?, ?, 'order', ?, ?, ?, ?)`,
            [o.user_id, -taken, left, o.id, `หักคะแนนคืน: คืนเงินคำสั่งซื้อ ${orderNumber}`.slice(0, 255), adminId, at]);
        }
      }
      const note = [`ร้านคืนเงิน ${num(o.total_amount).toLocaleString('th-TH')} บาท: ${reason}`, back ? 'รับสินค้าคืนเข้าสต็อก' : 'ไม่รับสินค้าคืนเข้าสต็อก',
        toReverse ? `หักคะแนน ${taken}/${toReverse}` : null].filter(Boolean).join(' · ');
      await history(tx, o.id, o.status, 'refunded', note.slice(0, 255), adminId);
      outcome = { amount: num(o.total_amount), restocked: back, pointsReversed: taken, pointsShortfall: toReverse - taken };
      await audit.log(tx, { adminId, ip, action: 'order.refund', entityType: 'order', entityId: Number(o.id), details: { orderNumber, reason, from: o.status, ...outcome } });
    });
    return { ...(await detail(orderNumber)), refund: outcome };
  }

  async function setNote(orderNumber, { adminNote }, { adminId, ip }) {
    await db.withTransaction(async (tx) => {
      const o = await findOrder(tx, orderNumber);
      await tx.query('UPDATE orders SET admin_note = ?, updated_at = ? WHERE id = ?', [adminNote || null, stamp(), o.id]);
      await audit.log(tx, { adminId, ip, action: 'order.note', entityType: 'order', entityId: Number(o.id), details: { orderNumber, note: adminNote || null } });
    });
    return detail(orderNumber);
  }

  return { list, detail, slipFile, approve, reject, cancel, refund, setStatus, setNote, FORWARD };
}

module.exports = { createAdminOrdersService, FORWARD, REFUNDABLE };
