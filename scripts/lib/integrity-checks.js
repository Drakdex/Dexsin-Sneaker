'use strict';

/**
 * scripts/lib/integrity-checks.js
 * ---------------------------------------------------------------------------
 * กฎความถูกต้องของข้อมูลธุรกิจที่ต้องเป็นจริงเสมอ (ทุกคิวรีต้องคืน 0 แถว)
 * ใช้โดย scripts/db-check.js (MySQL) และชุดทดสอบ schema
 * เขียนด้วย SQL มาตรฐาน — ใช้ได้ทั้ง MySQL 8, MariaDB 10.4+
 */

const INTEGRITY_CHECKS = Object.freeze([
  {
    name: 'ยอด subtotal ของคำสั่งซื้อ = ผลรวม line_total',
    sql: `SELECT o.order_number FROM orders o
          JOIN (SELECT order_id, SUM(line_total) s FROM order_items GROUP BY order_id) x ON x.order_id = o.id
          WHERE x.s <> o.subtotal`,
  },
  {
    name: 'คะแนนคงเหลือ = ผลรวมสมุดคะแนน (ledger)',
    sql: `SELECT la.user_id FROM loyalty_accounts la
          LEFT JOIN (SELECT user_id, SUM(points) s FROM point_transactions GROUP BY user_id) p ON p.user_id = la.user_id
          WHERE COALESCE(p.s, 0) <> la.points_balance`,
  },
  {
    name: 'คำสั่งซื้อที่ชำระแล้ว: points_earned = คะแนนที่บันทึกใน ledger',
    sql: `SELECT o.order_number FROM orders o
          LEFT JOIN point_transactions pt ON pt.reference_type = 'order' AND pt.reference_id = o.id AND pt.type = 'earn'
          WHERE o.payment_status = 'paid' AND COALESCE(pt.points, 0) <> o.points_earned`,
  },
  {
    name: 'on_hand ของแต่ละ variant = ผลรวมประวัติสต็อก',
    sql: `SELECT i.variant_id FROM inventory i
          LEFT JOIN (SELECT variant_id, SUM(quantity_change) s FROM inventory_movements
                     WHERE movement_type IN ('restock','adjustment','sale','return') GROUP BY variant_id) m
            ON m.variant_id = i.variant_id
          WHERE COALESCE(m.s, 0) <> i.quantity_on_hand`,
  },
  {
    // ขายจริง (inventory.sell) ตัดทั้ง on_hand และ reserved ที่กันไว้ → ต้องนับ sale ด้วย (เดิมไม่นับ: ผ่านเฉพาะข้อมูล demo
    // ที่บันทึก sale โดยไม่มี reserve ก่อน — สั่งซื้อ + อนุมัติจริงครั้งแรกจะฟ้องผิดทันที)
    name: 'reserved ของแต่ละ variant = reserve − release − sale',
    sql: `SELECT i.variant_id FROM inventory i
          LEFT JOIN (SELECT variant_id,
                            SUM(CASE movement_type WHEN 'reserve' THEN quantity_change
                                                   WHEN 'release' THEN -ABS(quantity_change)
                                                   WHEN 'sale' THEN -ABS(quantity_change) ELSE 0 END) s
                     FROM inventory_movements GROUP BY variant_id) m ON m.variant_id = i.variant_id
          WHERE COALESCE(m.s, 0) <> i.quantity_reserved`,
  },
  {
    name: 'reserved = คำสั่งซื้อรอชำระ + การจองที่ยังไม่เสร็จ',
    sql: `SELECT i.variant_id FROM inventory i
          LEFT JOIN (SELECT oi.variant_id v, SUM(oi.quantity) s FROM order_items oi
                     JOIN orders o ON o.id = oi.order_id WHERE o.status = 'pending_payment' GROUP BY oi.variant_id) a
            ON a.v = i.variant_id
          LEFT JOIN (SELECT variant_id v, SUM(quantity) s FROM bookings
                     WHERE status IN ('pending','confirmed','ready') GROUP BY variant_id) b
            ON b.v = i.variant_id
          WHERE COALESCE(a.s, 0) + COALESCE(b.s, 0) <> i.quantity_reserved`,
  },
  {
    name: 'sold_count = จำนวนที่ขายได้จริง (ชำระแล้ว)',
    sql: `SELECT p.id FROM products p
          LEFT JOIN (SELECT oi.product_id, SUM(oi.quantity) s FROM order_items oi
                     JOIN orders o ON o.id = oi.order_id WHERE o.payment_status = 'paid' GROUP BY oi.product_id) x
            ON x.product_id = p.id
          WHERE COALESCE(x.s, 0) <> p.sold_count`,
  },
  {
    name: 'used_count ของโปรโมชั่น = จำนวนการใช้จริง',
    sql: `SELECT pr.code FROM promotions pr
          LEFT JOIN (SELECT promotion_id, COUNT(*) c FROM promotion_usages WHERE is_reverted = 0 GROUP BY promotion_id) u
            ON u.promotion_id = pr.id
          WHERE COALESCE(u.c, 0) <> pr.used_count`,
  },
  {
    name: 'ทุก variant มีแถว inventory',
    sql: `SELECT pv.id FROM product_variants pv LEFT JOIN inventory i ON i.variant_id = pv.id WHERE i.variant_id IS NULL`,
  },
  {
    name: 'สีของ variant เป็นของสินค้าเดียวกัน',
    sql: `SELECT pv.id FROM product_variants pv JOIN product_colors pc ON pc.id = pv.color_id WHERE pc.product_id <> pv.product_id`,
  },
  {
    name: 'order_items.product_id ตรงกับ variant',
    sql: `SELECT oi.id FROM order_items oi JOIN product_variants pv ON pv.id = oi.variant_id WHERE pv.product_id <> oi.product_id`,
  },
  {
    name: 'SKU ไม่ซ้ำ',
    sql: `SELECT sku FROM product_variants GROUP BY sku HAVING COUNT(*) > 1`,
  },
  {
    name: 'สินค้าที่เปิดขายมีอย่างน้อย 1 สี และ 1 variant',
    sql: `SELECT p.id FROM products p WHERE p.status = 'active' AND (
            NOT EXISTS (SELECT 1 FROM product_colors c WHERE c.product_id = p.id)
            OR NOT EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id))`,
  },
  {
    name: 'สต็อกรวมใน v_product_stock = ผลรวมสต็อกราย variant',
    sql: `SELECT s.product_id FROM v_product_stock s
          JOIN (SELECT product_id, SUM(quantity_available) a FROM v_variant_stock
                WHERE is_active = 1 GROUP BY product_id) v ON v.product_id = s.product_id
          WHERE v.a <> s.total_available`,
  },
]);

module.exports = { INTEGRITY_CHECKS };
