'use strict';

/**
 * server/services/admin/overview.service.js — ภาพรวมงานของร้าน + บันทึกการทำงานของผู้ดูแล (Phase 8.1)
 * ---------------------------------------------------------------------------
 *   overview()  ตัวเลขงานที่ต้องทำ (สลิปรอตรวจ, คำสั่งซื้อรอจัดเตรียม/จัดส่ง, การจองวันนี้/รอยืนยัน,
 *               SKU ใกล้หมด/หมด, ข้อความติดต่อใหม่, ของรางวัลรอจัดเตรียม) + รายการสั้นที่ต้องดูก่อน
 *               ยกเลิกคำสั่งซื้อ/การจองที่หมดเวลาก่อนนับ (ตัวเลขตรงกับที่ลูกค้าเห็น)
 *   activity()  admin_activity_logs ใหม่สุดก่อน แบ่งหน้า
 * กราฟและรายงานยอดขาย → Phase 9
 */

const time = require('../../utils/storeTime');

const num = (v) => Number(v) || 0;

function createOverviewService({ db, checkout = null, bookings = null, now = () => new Date(), timezone = '+07:00' }) {
  async function overview() {
    if (checkout) await checkout.expireOverdue();
    if (bookings) await bookings.expireOverdue();
    const today = time.toDb(now(), timezone).slice(0, 10);

    const [[counts], [stock], lowItems, attention] = await Promise.all([
      db.query(
        `SELECT
           (SELECT COUNT(*) FROM orders WHERE status = 'pending_payment' AND payment_status = 'pending_review') AS slips_pending,
           (SELECT COUNT(*) FROM orders WHERE status = 'pending_payment' AND payment_status IN ('unpaid','rejected')) AS awaiting_payment,
           (SELECT COUNT(*) FROM orders WHERE status = 'paid') AS to_process,
           (SELECT COUNT(*) FROM orders WHERE status = 'processing') AS to_ship,
           (SELECT COUNT(*) FROM orders WHERE status = 'shipped') AS in_transit,
           (SELECT COUNT(*) FROM bookings WHERE status = 'pending') AS bookings_pending,
           (SELECT COUNT(*) FROM bookings WHERE pickup_date = ? AND status IN ('pending','confirmed','ready')) AS bookings_today,
           (SELECT COUNT(*) FROM bookings WHERE status = 'ready') AS bookings_ready,
           (SELECT COUNT(*) FROM contacts WHERE status = 'new') AS contacts_new,
           (SELECT COUNT(*) FROM reward_redemptions WHERE status IN ('pending','approved')) AS redemptions_pending`,
        [today],
      ),
      db.query(
        `SELECT SUM(CASE WHEN vs.quantity_available <= 0 THEN 1 ELSE 0 END) AS out_of_stock,
                SUM(CASE WHEN vs.quantity_available > 0 AND vs.quantity_available <= vs.low_stock_threshold THEN 1 ELSE 0 END) AS low_stock
           FROM v_variant_stock vs
           JOIN products p ON p.id = vs.product_id
           JOIN product_colors pc ON pc.id = vs.color_id
          WHERE p.status = 'active' AND vs.is_active = 1 AND pc.is_active = 1`,
      ),
      db.query(
        `SELECT vs.variant_id, vs.sku, vs.color_name, vs.size_label, vs.quantity_available, vs.low_stock_threshold, p.id AS product_id, p.name
           FROM v_variant_stock vs
           JOIN products p ON p.id = vs.product_id
           JOIN product_colors pc ON pc.id = vs.color_id
          WHERE p.status = 'active' AND vs.is_active = 1 AND pc.is_active = 1 AND vs.quantity_available <= vs.low_stock_threshold
          ORDER BY vs.quantity_available, p.name, vs.size_sort
          LIMIT 8`,
      ),
      db.query(
        `SELECT o.order_number, o.status, o.payment_status, o.total_amount, o.placed_at, u.first_name, u.last_name
           FROM orders o JOIN users u ON u.id = o.user_id
          WHERE (o.status = 'pending_payment' AND o.payment_status = 'pending_review') OR o.status IN ('paid','processing')
          ORDER BY CASE WHEN o.payment_status = 'pending_review' THEN 0 WHEN o.status = 'paid' THEN 1 ELSE 2 END, o.placed_at, o.id
          LIMIT 8`,
      ),
    ]);

    return {
      date: today,
      orders: {
        slipsPending: num(counts.slips_pending),
        awaitingPayment: num(counts.awaiting_payment),
        toProcess: num(counts.to_process),
        toShip: num(counts.to_ship),
        inTransit: num(counts.in_transit),
      },
      bookings: { pending: num(counts.bookings_pending), today: num(counts.bookings_today), ready: num(counts.bookings_ready) },
      stock: { lowStock: num(stock && stock.low_stock), outOfStock: num(stock && stock.out_of_stock) },
      contacts: { new: num(counts.contacts_new) },
      redemptions: { pending: num(counts.redemptions_pending) },
      lowStockItems: lowItems.map((r) => ({
        variantId: Number(r.variant_id), productId: Number(r.product_id), product: r.name, sku: r.sku,
        color: r.color_name, size: r.size_label, available: num(r.quantity_available), threshold: num(r.low_stock_threshold),
      })),
      attentionOrders: attention.map((o) => ({
        orderNumber: o.order_number, status: o.status, paymentStatus: o.payment_status, total: num(o.total_amount),
        customer: `${o.first_name} ${o.last_name}`.trim(), placedAt: time.iso(o.placed_at, timezone),
      })),
    };
  }

  async function activity({ page = 1, limit = 30 } = {}) {
    const [{ n }] = await db.query('SELECT COUNT(*) AS n FROM admin_activity_logs');
    const rows = await db.query(
      `SELECT l.id, l.action, l.entity_type, l.entity_id, l.details, l.ip_address, l.created_at, u.first_name, u.last_name, u.email
         FROM admin_activity_logs l LEFT JOIN users u ON u.id = l.admin_id
        ORDER BY l.id DESC LIMIT ? OFFSET ?`,
      [limit, (page - 1) * limit],
    );
    const parse = (s) => { if (!s) return null; try { return JSON.parse(s); } catch { return null; } };
    return {
      items: rows.map((r) => ({
        id: Number(r.id),
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id === null ? null : Number(r.entity_id),
        details: parse(r.details),
        ip: r.ip_address,
        at: time.iso(r.created_at, timezone),
        admin: r.email ? { name: `${r.first_name} ${r.last_name}`.trim(), email: r.email } : null,
      })),
      meta: { page, limit, total: num(n) },
    };
  }

  return { overview, activity };
}

module.exports = { createOverviewService };
