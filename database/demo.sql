-- =============================================================================
--  DEXSIN SNEAKER — Demo Transactions (ไม่บังคับ)
--  File    : database/demo.sql
--  Version : 2 (อ้างอิง variant = สี x ไซซ์)
--  รันหลัง: schema.sql และ seed.sql   (npm run db:init:demo)
--
--  ⚠️  ธุรกรรมจำลองสำหรับทดสอบ Dashboard / ประวัติคำสั่งซื้อ / คะแนน / การจอง
--      ไม่ใช่ยอดขายจริง — ห้ามโหลดไฟล์นี้บนฐานข้อมูลที่ใช้งานจริง
--      ทุก record ผูกกันครบตามกฎธุรกิจ: สต็อกถูกตัด/กัน, คะแนนตรงกับ ledger, ยอดรวมตรงกับรายการ
-- =============================================================================

SET NAMES utf8mb4;

-- -----------------------------------------------------------------------------
-- ORDER #1  — member@dexsin.local, จัดส่งสำเร็จแล้ว, ใช้โค้ด WELCOME10
--   Nike AF1 '07 [White] EU42  3,900 + Adidas Samba OG [Cloud White / Core Black] EU41  3,400 = 7,300
--   WELCOME10 10% = 730 → เพดาน 500   | ค่าส่ง 0 (ยอดหลังลด ≥ 3,000)   | สุทธิ 6,800
--   คะแนน = floor(6,800 / 25) = 272
-- -----------------------------------------------------------------------------
INSERT INTO orders
(id, order_number, user_id, channel, status, payment_status, subtotal, promotion_id, promotion_code,
 promotion_discount, birthday_discount, shipping_fee, total_amount, points_earned,
 ship_recipient_name, ship_phone, ship_address, ship_province, ship_postal_code,
 shipping_carrier, tracking_number, placed_at, paid_at, shipped_at, delivered_at)
VALUES
(1, 'DX-DEMO-0001', 2, 'online', 'delivered', 'paid', 7300.00, 1, 'WELCOME10',
 500.00, 0.00, 0.00, 6800.00, 272,
 'ทดสอบ สมาชิก', '0800000002', '[ที่อยู่ทดสอบ] 99/9 ถนนตัวอย่าง แขวงตัวอย่าง เขตตัวอย่าง', 'กรุงเทพมหานคร', '10000',
 'DEMO EXPRESS', 'DEMO000000001',
 DATE_SUB(NOW(), INTERVAL 12 DAY), DATE_SUB(NOW(), INTERVAL 12 DAY),
 DATE_SUB(NOW(), INTERVAL 11 DAY), DATE_SUB(NOW(), INTERVAL 9 DAY));

INSERT INTO order_items
(order_id, variant_id, product_id, product_name, brand_name, color_name, size_label, sku, unit_price, quantity, line_total)
SELECT 1, ps.id, p.id, p.name, b.name, pc.color_name, s.label, ps.sku, 3900.00, 1, 3900.00
FROM product_variants ps JOIN products p ON p.id = ps.product_id JOIN product_colors pc ON pc.id = ps.color_id
     JOIN brands b ON b.id = p.brand_id JOIN sizes s ON s.id = ps.size_id
WHERE ps.color_id = 1 AND ps.size_id = 10;

INSERT INTO order_items
(order_id, variant_id, product_id, product_name, brand_name, color_name, size_label, sku, unit_price, quantity, line_total)
SELECT 1, ps.id, p.id, p.name, b.name, pc.color_name, s.label, ps.sku, 3400.00, 1, 3400.00
FROM product_variants ps JOIN products p ON p.id = ps.product_id JOIN product_colors pc ON pc.id = ps.color_id
     JOIN brands b ON b.id = p.brand_id JOIN sizes s ON s.id = ps.size_id
WHERE ps.color_id = 6 AND ps.size_id = 9;

INSERT INTO order_status_history (order_id, from_status, to_status, note, changed_by, created_at) VALUES
(1, NULL,              'pending_payment', 'สร้างคำสั่งซื้อ',        NULL, DATE_SUB(NOW(), INTERVAL 12 DAY)),
(1, 'pending_payment', 'paid',            'ชำระเงินสำเร็จ (Demo)',  1,    DATE_SUB(NOW(), INTERVAL 12 DAY)),
(1, 'paid',            'processing',      'กำลังเตรียมสินค้า',       1,    DATE_SUB(NOW(), INTERVAL 12 DAY)),
(1, 'processing',      'shipped',         'จัดส่งแล้ว',             1,    DATE_SUB(NOW(), INTERVAL 11 DAY)),
(1, 'shipped',         'delivered',       'ลูกค้าได้รับสินค้า',      1,    DATE_SUB(NOW(), INTERVAL 9 DAY));

INSERT INTO payments (order_id, method, amount, status, is_demo, reviewed_by, reviewed_at, created_at) VALUES
(1, 'card_demo', 6800.00, 'approved', 1, 1, DATE_SUB(NOW(), INTERVAL 12 DAY), DATE_SUB(NOW(), INTERVAL 12 DAY));

INSERT INTO promotion_usages (promotion_id, user_id, order_id, discount_amount, used_at) VALUES
(1, 2, 1, 500.00, DATE_SUB(NOW(), INTERVAL 12 DAY));
UPDATE promotions SET used_count = used_count + 1 WHERE id = 1;

-- ลำดับเดียวกับระบบจริง: สั่งซื้อ = กันสต็อก (reserve) → ชำระแล้ว = ตัดสต็อก (sale: on_hand และ reserved ลดลง)
UPDATE inventory SET quantity_reserved = quantity_reserved + 1
WHERE variant_id IN (
  (SELECT id FROM product_variants WHERE color_id = 1 AND size_id = 10),
  (SELECT id FROM product_variants WHERE color_id = 6 AND size_id = 9)
);

INSERT INTO inventory_movements
  (variant_id, movement_type, quantity_change, on_hand_after, reserved_after, reference_type, reference_id, note, created_at)
SELECT i.variant_id, 'reserve', 1, i.quantity_on_hand, i.quantity_reserved, 'order', 1, 'DX-DEMO-0001 (demo)', DATE_SUB(NOW(), INTERVAL 12 DAY)
FROM inventory i
WHERE i.variant_id IN (
  (SELECT id FROM product_variants WHERE color_id = 1 AND size_id = 10),
  (SELECT id FROM product_variants WHERE color_id = 6 AND size_id = 9)
);

UPDATE inventory SET quantity_on_hand = quantity_on_hand - 1, quantity_reserved = quantity_reserved - 1
WHERE variant_id = (SELECT id FROM product_variants WHERE color_id = 1 AND size_id = 10);
UPDATE inventory SET quantity_on_hand = quantity_on_hand - 1, quantity_reserved = quantity_reserved - 1
WHERE variant_id = (SELECT id FROM product_variants WHERE color_id = 6 AND size_id = 9);

INSERT INTO inventory_movements
  (variant_id, movement_type, quantity_change, on_hand_after, reserved_after, reference_type, reference_id, note, created_by, created_at)
SELECT i.variant_id, 'sale', -1, i.quantity_on_hand, i.quantity_reserved, 'order', 1, 'DX-DEMO-0001 (demo)', 1, DATE_SUB(NOW(), INTERVAL 12 DAY)
FROM inventory i
WHERE i.variant_id IN (
  (SELECT id FROM product_variants WHERE color_id = 1 AND size_id = 10),
  (SELECT id FROM product_variants WHERE color_id = 6 AND size_id = 9)
);

UPDATE products SET sold_count = sold_count + 1 WHERE id IN (1, 4);

-- -----------------------------------------------------------------------------
-- ORDER #2  — member@dexsin.local, รอชำระเงิน (สต็อกถูก "กัน" ไว้ ยังไม่ตัด)
--   ASICS GEL-KAYANO 14 [Silver / White] EU42.5  5,800  | ค่าส่ง 0  | สุทธิ 5,800
-- -----------------------------------------------------------------------------
INSERT INTO orders
(id, order_number, user_id, channel, status, payment_status, subtotal, promotion_discount, birthday_discount,
 shipping_fee, total_amount, points_earned,
 ship_recipient_name, ship_phone, ship_address, ship_province, ship_postal_code,
 payment_due_at, placed_at)
VALUES
(2, 'DX-DEMO-0002', 2, 'online', 'pending_payment', 'unpaid', 5800.00, 0.00, 0.00,
 0.00, 5800.00, 0,
 'ทดสอบ สมาชิก', '0800000002', '[ที่อยู่ทดสอบ] 99/9 ถนนตัวอย่าง แขวงตัวอย่าง เขตตัวอย่าง', 'กรุงเทพมหานคร', '10000',
 DATE_ADD(NOW(), INTERVAL 20 HOUR), DATE_SUB(NOW(), INTERVAL 4 HOUR));

INSERT INTO order_items
(order_id, variant_id, product_id, product_name, brand_name, color_name, size_label, sku, unit_price, quantity, line_total)
SELECT 2, ps.id, p.id, p.name, b.name, pc.color_name, s.label, ps.sku, 5800.00, 1, 5800.00
FROM product_variants ps JOIN products p ON p.id = ps.product_id JOIN product_colors pc ON pc.id = ps.color_id
     JOIN brands b ON b.id = p.brand_id JOIN sizes s ON s.id = ps.size_id
WHERE ps.color_id = 16 AND ps.size_id = 11;

INSERT INTO order_status_history (order_id, from_status, to_status, note, changed_by, created_at) VALUES
(2, NULL, 'pending_payment', 'สร้างคำสั่งซื้อ', NULL, DATE_SUB(NOW(), INTERVAL 4 HOUR));

UPDATE inventory SET quantity_reserved = quantity_reserved + 1
WHERE variant_id = (SELECT id FROM product_variants WHERE color_id = 16 AND size_id = 11);

INSERT INTO inventory_movements
  (variant_id, movement_type, quantity_change, on_hand_after, reserved_after, reference_type, reference_id, note, created_at)
SELECT i.variant_id, 'reserve', 1, i.quantity_on_hand, i.quantity_reserved, 'order', 2, 'DX-DEMO-0002 (demo)', DATE_SUB(NOW(), INTERVAL 4 HOUR)
FROM inventory i
WHERE i.variant_id = (SELECT id FROM product_variants WHERE color_id = 16 AND size_id = 11);

-- -----------------------------------------------------------------------------
-- ORDER #3  — birthday@dexsin.local, ชำระแล้ว กำลังเตรียมสินค้า
--   New Balance 550 [White / Green] EU43  4,500  | ค่าส่ง 0  | สุทธิ 4,500  | คะแนน 180
--   (ไม่ใช้สิทธิ์วันเกิด เพื่อให้ผู้ทดสอบลองใช้สิทธิ์เองได้)
-- -----------------------------------------------------------------------------
INSERT INTO orders
(id, order_number, user_id, channel, status, payment_status, subtotal, promotion_discount, birthday_discount,
 shipping_fee, total_amount, points_earned,
 ship_recipient_name, ship_phone, ship_address, ship_province, ship_postal_code, placed_at, paid_at)
VALUES
(3, 'DX-DEMO-0003', 3, 'online', 'processing', 'paid', 4500.00, 0.00, 0.00,
 0.00, 4500.00, 180,
 'ทดสอบ วันเกิด', '0800000003', '[ที่อยู่ทดสอบ] 1 ถนนตัวอย่าง', 'เชียงใหม่', '50000',
 DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 3 DAY));

INSERT INTO order_items
(order_id, variant_id, product_id, product_name, brand_name, color_name, size_label, sku, unit_price, quantity, line_total)
SELECT 3, ps.id, p.id, p.name, b.name, pc.color_name, s.label, ps.sku, 4500.00, 1, 4500.00
FROM product_variants ps JOIN products p ON p.id = ps.product_id JOIN product_colors pc ON pc.id = ps.color_id
     JOIN brands b ON b.id = p.brand_id JOIN sizes s ON s.id = ps.size_id
WHERE ps.color_id = 10 AND ps.size_id = 12;

INSERT INTO order_status_history (order_id, from_status, to_status, note, changed_by, created_at) VALUES
(3, NULL,              'pending_payment', 'สร้างคำสั่งซื้อ',       NULL, DATE_SUB(NOW(), INTERVAL 3 DAY)),
(3, 'pending_payment', 'paid',            'ชำระเงินสำเร็จ (Demo)', 1,    DATE_SUB(NOW(), INTERVAL 3 DAY)),
(3, 'paid',            'processing',      'กำลังเตรียมสินค้า',      1,    DATE_SUB(NOW(), INTERVAL 3 DAY));

INSERT INTO payments (order_id, method, amount, status, is_demo, reviewed_by, reviewed_at, created_at) VALUES
(3, 'card_demo', 4500.00, 'approved', 1, 1, DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 3 DAY));

UPDATE inventory SET quantity_reserved = quantity_reserved + 1
WHERE variant_id = (SELECT id FROM product_variants WHERE color_id = 10 AND size_id = 12);

INSERT INTO inventory_movements
  (variant_id, movement_type, quantity_change, on_hand_after, reserved_after, reference_type, reference_id, note, created_at)
SELECT i.variant_id, 'reserve', 1, i.quantity_on_hand, i.quantity_reserved, 'order', 3, 'DX-DEMO-0003 (demo)', DATE_SUB(NOW(), INTERVAL 3 DAY)
FROM inventory i
WHERE i.variant_id = (SELECT id FROM product_variants WHERE color_id = 10 AND size_id = 12);

UPDATE inventory SET quantity_on_hand = quantity_on_hand - 1, quantity_reserved = quantity_reserved - 1
WHERE variant_id = (SELECT id FROM product_variants WHERE color_id = 10 AND size_id = 12);

INSERT INTO inventory_movements
  (variant_id, movement_type, quantity_change, on_hand_after, reserved_after, reference_type, reference_id, note, created_by, created_at)
SELECT i.variant_id, 'sale', -1, i.quantity_on_hand, i.quantity_reserved, 'order', 3, 'DX-DEMO-0003 (demo)', 1, DATE_SUB(NOW(), INTERVAL 3 DAY)
FROM inventory i
WHERE i.variant_id = (SELECT id FROM product_variants WHERE color_id = 10 AND size_id = 12);

UPDATE products SET sold_count = sold_count + 1 WHERE id = 6;

-- -----------------------------------------------------------------------------
-- LOYALTY LEDGER — ต้องตรงกับ points_earned ของคำสั่งซื้อที่ชำระแล้ว
-- -----------------------------------------------------------------------------
INSERT INTO point_transactions
(user_id, type, points, balance_after, reference_type, reference_id, description, expires_at, created_by, created_at) VALUES
(2, 'earn',   272, 272, 'order', 1, 'คะแนนจากคำสั่งซื้อ DX-DEMO-0001',
 DATE_ADD(DATE_SUB(NOW(), INTERVAL 12 DAY), INTERVAL 365 DAY), NULL, DATE_SUB(NOW(), INTERVAL 12 DAY)),
(2, 'adjust', 300, 572, 'admin', NULL, 'คะแนนเริ่มต้นสำหรับทดสอบการแลกรางวัล (demo)',
 NULL, 1, DATE_SUB(NOW(), INTERVAL 1 DAY)),
(3, 'earn',   180, 180, 'order', 3, 'คะแนนจากคำสั่งซื้อ DX-DEMO-0003',
 DATE_ADD(DATE_SUB(NOW(), INTERVAL 3 DAY), INTERVAL 365 DAY), NULL, DATE_SUB(NOW(), INTERVAL 3 DAY));

UPDATE loyalty_accounts SET points_balance = 572, lifetime_earned = 572 WHERE user_id = 2;
UPDATE loyalty_accounts SET points_balance = 180, lifetime_earned = 180 WHERE user_id = 3;

-- -----------------------------------------------------------------------------
-- BOOKING #1 — member@dexsin.local จอง Air Jordan 1 [Black / Red] EU42 นัดรับอีก 2 วัน 15:00 (ยืนยันแล้ว)
-- -----------------------------------------------------------------------------
INSERT INTO bookings
(booking_number, user_id, variant_id, quantity, unit_price, pickup_date, pickup_time, status,
 customer_note, handled_by, confirmed_at, created_at)
SELECT 'BK-DEMO-0001', 2, ps.id, 1, 6500.00, DATE_ADD(CURDATE(), INTERVAL 2 DAY), '15:00:00', 'confirmed',
       'ขอลองไซซ์ 42.5 เทียบด้วย', 1, DATE_SUB(NOW(), INTERVAL 1 HOUR), DATE_SUB(NOW(), INTERVAL 2 HOUR)
FROM product_variants ps WHERE ps.color_id = 5 AND ps.size_id = 10;

UPDATE inventory SET quantity_reserved = quantity_reserved + 1
WHERE variant_id = (SELECT id FROM product_variants WHERE color_id = 5 AND size_id = 10);

INSERT INTO inventory_movements
  (variant_id, movement_type, quantity_change, on_hand_after, reserved_after, reference_type, reference_id, note, created_at)
SELECT i.variant_id, 'reserve', 1, i.quantity_on_hand, i.quantity_reserved, 'booking',
       (SELECT id FROM bookings WHERE booking_number = 'BK-DEMO-0001'), 'BK-DEMO-0001 (demo)', DATE_SUB(NOW(), INTERVAL 2 HOUR)
FROM inventory i
WHERE i.variant_id = (SELECT id FROM product_variants WHERE color_id = 5 AND size_id = 10);

-- -----------------------------------------------------------------------------
-- CONTACT — ข้อความทดสอบจาก Guest
-- -----------------------------------------------------------------------------
INSERT INTO contacts (ticket_number, user_id, name, email, phone, topic, subject, message, status, ip_address) VALUES
('CT-DEMO-0001', NULL, 'ผู้ทดสอบ (Guest)', 'guest@example.com', NULL, 'product',
 'สอบถามไซซ์ New Balance 550', '[ข้อความทดสอบ] อยากทราบว่า NB 550 ไซซ์ตรงหรือควรเผื่อครึ่งไซซ์ครับ', 'new', '127.0.0.1');
