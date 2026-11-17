-- FIXTURE: Schema/ข้อมูล v1 (ก่อน PROJECT CONTEXT UPDATE) — ใช้ทดสอบ migration เท่านั้น ห้ามใช้ติดตั้งจริง
-- =============================================================================
--  DEXSIN SNEAKER — Seed Data (ข้อมูลตั้งต้น + แคตตาล็อกตัวอย่าง)
--  File   : database/seed.sql
--  รันหลัง: database/schema.sql
--
--  ⚠️  ข้อมูลในไฟล์นี้เป็น "ข้อมูลตัวอย่าง (SAMPLE)" สำหรับทดสอบระบบบน Localhost
--      - ราคา, จำนวนสต็อก, คำอธิบายสินค้า, ของรางวัล, โปรโมชั่น = ตัวอย่าง ไม่ใช่ข้อมูลจริงของร้าน
--      - ชื่อแบรนด์/รุ่นใช้เพื่อการทดสอบเท่านั้น ไม่มีรูปภาพหรือโลโก้ของแบรนด์แนบมา
--      - ที่อยู่ เบอร์โทร บัญชีธนาคาร ประวัติร้าน ทีมงาน = ยังไม่มีข้อมูลจริง (ใส่เป็น placeholder)
--      ต้องแทนที่ด้วยข้อมูลจริงผ่าน Admin Dashboard ก่อนเปิดใช้งานจริง
--
--  บัญชีทดสอบ (เปลี่ยนรหัสผ่านทันทีหลังติดตั้ง):
--      admin@dexsin.local        / Admin@2026    (role: admin)
--      member@dexsin.local       / Member@2026   (role: member)
--      birthday@dexsin.local     / Member@2026   (role: member, วันเกิด = วันที่ seed → ทดสอบสิทธิ์วันเกิด)
-- =============================================================================

SET NAMES utf8mb4;

-- -----------------------------------------------------------------------------
-- USERS  (password_hash = scrypt, สร้างด้วย server/utils/password.js)
-- -----------------------------------------------------------------------------
INSERT INTO users (id, role, first_name, last_name, email, phone, password_hash, birth_date, birth_date_set_at, status) VALUES
(1, 'admin',  'Dexsin', 'Admin',    'admin@dexsin.local',    '0800000001',
   'scrypt$32768$8$1$nXWPBCtRNG5h_k95fshUEA$KRvQsGduU3IwBfM-aBMQBlRliKKVBdcNxIfh-tTaHVvZz8l9vfQMmyap3pF7axpqhNoZM6uk-_PvWsYXLdco_A',
   NULL, NULL, 'active'),
(2, 'member', 'ทดสอบ',  'สมาชิก',     'member@dexsin.local',   '0800000002',
   'scrypt$32768$8$1$VE8Yrxx3_6bG9pjH-Aj0nw$HOr0D8H1VPG5HN5vmFA12iPEE1BSOv3POk-seR2WUrQe6t9l8hKQzvsvR_heOEHxzrkPexW_EOHOm9rRvPJrOQ',
   '1996-03-15', CURRENT_TIMESTAMP, 'active'),
(3, 'member', 'ทดสอบ',  'วันเกิด',     'birthday@dexsin.local', '0800000003',
   'scrypt$32768$8$1$VE8Yrxx3_6bG9pjH-Aj0nw$HOr0D8H1VPG5HN5vmFA12iPEE1BSOv3POk-seR2WUrQe6t9l8hKQzvsvR_heOEHxzrkPexW_EOHOm9rRvPJrOQ',
   DATE_SUB(CURDATE(), INTERVAL 27 YEAR), CURRENT_TIMESTAMP, 'active');

INSERT INTO loyalty_accounts (user_id, points_balance, lifetime_earned, lifetime_redeemed) VALUES
(2, 0, 0, 0),
(3, 0, 0, 0);

-- -----------------------------------------------------------------------------
-- BRANDS  (ไม่มีโลโก้ — Admin อัปโหลดเองเมื่อได้รับสิทธิ์ใช้งานจากแบรนด์)
-- -----------------------------------------------------------------------------
INSERT INTO brands (id, name, slug, description, sort_order) VALUES
(1, 'Nike',         'nike',         NULL, 1),
(2, 'Jordan',       'jordan',       NULL, 2),
(3, 'Adidas',       'adidas',       NULL, 3),
(4, 'New Balance',  'new-balance',  NULL, 4),
(5, 'Converse',     'converse',     NULL, 5),
(6, 'Vans',         'vans',         NULL, 6),
(7, 'ASICS',        'asics',        NULL, 7),
(8, 'Puma',         'puma',         NULL, 8);

-- -----------------------------------------------------------------------------
-- CATEGORIES
-- -----------------------------------------------------------------------------
INSERT INTO categories (id, parent_id, name, slug, description, sort_order) VALUES
(1, NULL, 'Lifestyle',      'lifestyle',      'รองเท้าสำหรับใส่ในชีวิตประจำวัน',        1),
(2, NULL, 'Running',        'running',        'รองเท้าวิ่งและรองเท้าเพื่อการออกกำลังกาย', 2),
(3, NULL, 'Basketball',     'basketball',     'รองเท้าบาสเกตบอลและรุ่นที่มีรากฐานจากคอร์ท', 3),
(4, NULL, 'Skateboarding',  'skateboarding',  'รองเท้าสเก็ตบอร์ดและสตรีทแวร์',          4),
(5, NULL, 'Retro Classic',  'retro-classic',  'รุ่นคลาสสิกและรุ่นรีโทร',                5);

-- -----------------------------------------------------------------------------
-- SIZES — ตารางไซซ์อ้างอิงทั่วไป (แต่ละแบรนด์อาจต่างกันเล็กน้อย ให้ Admin ตรวจสอบ)
-- -----------------------------------------------------------------------------
INSERT INTO sizes (id, label, eu_size, us_size, uk_size, cm, sort_order) VALUES
( 1, 'EU 36',   36.0,  4.0,  3.5, 22.5,  1),
( 2, 'EU 36.5', 36.5,  4.5,  4.0, 23.0,  2),
( 3, 'EU 37.5', 37.5,  5.0,  4.5, 23.5,  3),
( 4, 'EU 38',   38.0,  5.5,  5.0, 24.0,  4),
( 5, 'EU 38.5', 38.5,  6.0,  5.5, 24.0,  5),
( 6, 'EU 39',   39.0,  6.5,  6.0, 24.5,  6),
( 7, 'EU 40',   40.0,  7.0,  6.0, 25.0,  7),
( 8, 'EU 40.5', 40.5,  7.5,  6.5, 25.5,  8),
( 9, 'EU 41',   41.0,  8.0,  7.0, 26.0,  9),
(10, 'EU 42',   42.0,  8.5,  7.5, 26.5, 10),
(11, 'EU 42.5', 42.5,  9.0,  8.0, 27.0, 11),
(12, 'EU 43',   43.0,  9.5,  8.5, 27.5, 12),
(13, 'EU 44',   44.0, 10.0,  9.0, 28.0, 13),
(14, 'EU 44.5', 44.5, 10.5,  9.5, 28.5, 14),
(15, 'EU 45',   45.0, 11.0, 10.0, 29.0, 15),
(16, 'EU 46',   46.0, 12.0, 11.0, 30.0, 16);

-- -----------------------------------------------------------------------------
-- PRODUCTS (SAMPLE) — ราคา/คำอธิบายเป็นตัวอย่าง, model_code ว่างไว้ให้ Admin กรอกจากผู้ผลิต
-- -----------------------------------------------------------------------------
INSERT INTO products
(id, brand_id, category_id, name, slug, model_code, color_name, color_hex, material, gender,
 short_description, description, base_price, sale_price, shipping_days_min, shipping_days_max,
 status, is_featured, is_bookable, released_at) VALUES
(1, 1, 1, 'Nike Air Force 1 ''07', 'nike-air-force-1-07-white', NULL, 'White', '#F5F5F5',
 'Upper หนัง, พื้นยาง', 'unisex',
 'ไอคอนสีขาวล้วนที่เข้ากับทุกลุค',
 '[ข้อมูลตัวอย่าง] รองเท้าทรงคอร์ทสีขาวล้วน ส่วนบนเป็นหนัง พื้นยางหนา ใส่ได้ทุกวัน', 3900.00, NULL, 1, 3,
 'active', 1, 1, '2026-01-10'),
(2, 1, 1, 'Nike Dunk Low Retro', 'nike-dunk-low-retro-black-white', NULL, 'Black / White', '#111111',
 'Upper หนัง, พื้นยาง', 'unisex',
 'คู่สีขาวดำคลาสสิก ใส่ง่ายทุกสไตล์',
 '[ข้อมูลตัวอย่าง] รองเท้าข้อต่ำคู่สีขาว-ดำ ส่วนบนหนัง พื้นยางกันลื่น', 3900.00, NULL, 1, 3,
 'active', 1, 1, '2026-02-14'),
(3, 2, 3, 'Air Jordan 1 Retro High OG', 'air-jordan-1-retro-high-og-black-red', NULL, 'Black / Red', '#B91C1C',
 'Upper หนัง, พื้นยาง', 'men',
 'ทรงหุ้มข้อสูง ตำนานจากคอร์ทบาส',
 '[ข้อมูลตัวอย่าง] รองเท้าหุ้มข้อทรงสูง คู่สีดำ-แดง ส่วนบนหนัง', 6500.00, NULL, 2, 4,
 'active', 1, 1, '2026-09-05'),
(4, 3, 1, 'Adidas Samba OG', 'adidas-samba-og-white-black', NULL, 'Cloud White / Core Black', '#FAFAFA',
 'Upper หนัง, ปลายเท้าหนังกลับ, พื้นยางกัม', 'unisex',
 'ทรงเตี้ยเพรียว ใส่ได้ทั้งลำลองและแต่งตัว',
 '[ข้อมูลตัวอย่าง] รองเท้าทรงเตี้ยคลาสสิก ส่วนบนหนัง พื้นยางสีกัม', 3800.00, 3400.00, 1, 3,
 'active', 0, 1, '2026-03-20'),
(5, 3, 2, 'Adidas Ultraboost Light', 'adidas-ultraboost-light-core-black', NULL, 'Core Black', '#0A0A0A',
 'Upper ผ้าถัก, พื้นโฟม', 'unisex',
 'เบา นุ่ม เด้ง สำหรับวิ่งทุกวัน',
 '[ข้อมูลตัวอย่าง] รองเท้าวิ่งน้ำหนักเบา ส่วนบนผ้าถักระบายอากาศ', 6800.00, 5900.00, 1, 3,
 'active', 0, 1, '2026-05-01'),
(6, 4, 5, 'New Balance 550', 'new-balance-550-white-green', NULL, 'White / Green', '#1F7A4D',
 'Upper หนัง, พื้นยาง', 'unisex',
 'บาสเกตบอลรีโทรยุค 80s กลับมาในลุคใหม่',
 '[ข้อมูลตัวอย่าง] รองเท้าทรงรีโทร คู่สีขาว-เขียว ส่วนบนหนัง', 4500.00, NULL, 2, 4,
 'active', 1, 1, '2026-06-18'),
(7, 4, 1, 'New Balance 2002R', 'new-balance-2002r-grey', NULL, 'Grey', '#8E8E93',
 'Upper หนังกลับ + ตาข่าย, พื้นโฟม', 'unisex',
 'ทรงรันนิ่งยุค 2000s ใส่สบายทั้งวัน',
 '[ข้อมูลตัวอย่าง] รองเท้าทรงรันนิ่งสีเทา ส่วนบนหนังกลับผสมตาข่าย', 5600.00, NULL, 2, 4,
 'active', 0, 1, '2026-10-02'),
(8, 5, 5, 'Converse Chuck 70 Hi', 'converse-chuck-70-hi-black', NULL, 'Black', '#18181B',
 'Upper ผ้าแคนวาส, พื้นยาง', 'unisex',
 'แคนวาสหุ้มข้อสุดคลาสสิก',
 '[ข้อมูลตัวอย่าง] รองเท้าผ้าใบหุ้มข้อ ส่วนบนผ้าแคนวาส พื้นยาง', 2900.00, NULL, 1, 3,
 'active', 0, 1, '2026-04-11'),
(9, 6, 4, 'Vans Old Skool', 'vans-old-skool-black-white', NULL, 'Black / White', '#000000',
 'Upper หนังกลับ + ผ้าแคนวาส, พื้นยางวาฟเฟิล', 'unisex',
 'รองเท้าสเก็ตทรงข้อต่ำ ลายแถบข้างเอกลักษณ์',
 '[ข้อมูลตัวอย่าง] รองเท้าสเก็ตข้อต่ำ ส่วนบนหนังกลับผสมแคนวาส', 2800.00, NULL, 1, 3,
 'active', 0, 1, '2026-02-01'),
(10, 7, 2, 'ASICS GEL-KAYANO 14', 'asics-gel-kayano-14-silver', NULL, 'Silver / White', '#C0C0C0',
 'Upper ตาข่าย + หนังสังเคราะห์, พื้นโฟม', 'unisex',
 'ดีไซน์รันนิ่งยุค Y2K สายสตรีทต้องมี',
 '[ข้อมูลตัวอย่าง] รองเท้าทรงรันนิ่งคู่สีเงิน-ขาว', 5800.00, NULL, 2, 5,
 'active', 1, 1, '2026-11-01'),
(11, 8, 5, 'Puma Suede Classic', 'puma-suede-classic-black', NULL, 'Black', '#1C1C1C',
 'Upper หนังกลับ, พื้นยาง', 'unisex',
 'หนังกลับคลาสสิกตั้งแต่ยุค 60s',
 '[ข้อมูลตัวอย่าง] รองเท้าหนังกลับข้อต่ำ สีดำ', 2900.00, 2490.00, 1, 3,
 'active', 0, 1, '2026-07-07'),
(12, 1, 2, 'Nike Air Max 90', 'nike-air-max-90-white-grey', NULL, 'White / Grey', '#E4E4E7',
 'Upper หนัง + ตาข่าย, พื้นแอร์', 'unisex',
 'ไอคอนแห่งการรับแรงกระแทก',
 '[ข้อมูลตัวอย่าง] รองเท้าทรงรันนิ่งคู่สีขาว-เทา พร้อมหน่วยรับแรงกระแทกที่ส้นเท้า', 5000.00, NULL, 1, 3,
 'active', 0, 1, '2026-08-15');

-- -----------------------------------------------------------------------------
-- PRODUCT SIZES (SKU) — สร้างจากช่วงไซซ์ของแต่ละสินค้า
--   รูปแบบ SKU: DX-<product id 4 หลัก>-<EU size ×10>  เช่น DX-0001-420
-- -----------------------------------------------------------------------------
INSERT INTO product_sizes (product_id, size_id, sku)
SELECT p.id, s.id, CONCAT('DX-', LPAD(p.id, 4, '0'), '-', CAST(s.eu_size * 10 AS UNSIGNED))
FROM products p
JOIN sizes s ON (
     (p.gender = 'men'    AND s.eu_size BETWEEN 40.0 AND 46.0)
  OR (p.gender = 'unisex' AND s.eu_size BETWEEN 36.5 AND 45.0)
  OR (p.gender = 'women'  AND s.eu_size BETWEEN 36.0 AND 41.0)
)
ORDER BY p.id, s.sort_order;

-- -----------------------------------------------------------------------------
-- INVENTORY (SAMPLE) — จำนวนตัวอย่างแบบกำหนดสูตร (0–8 คู่/ไซซ์) เพื่อให้มีทั้งของหมด/ใกล้หมด/พร้อมขาย
-- -----------------------------------------------------------------------------
INSERT INTO inventory (product_size_id, quantity_on_hand, quantity_reserved, low_stock_threshold)
SELECT ps.id, ((ps.product_id * 7 + ps.size_id * 3) % 9), 0, 2
FROM product_sizes ps;

-- บันทึกการรับสินค้าเข้าครั้งแรก (เฉพาะ SKU ที่มีสต็อก)
INSERT INTO inventory_movements
  (product_size_id, movement_type, quantity_change, on_hand_after, reserved_after, reference_type, reference_id, note, created_by)
SELECT i.product_size_id, 'restock', i.quantity_on_hand, i.quantity_on_hand, 0, 'admin', NULL,
       'Initial stock (sample data)', 1
FROM inventory i
WHERE i.quantity_on_hand > 0;

-- -----------------------------------------------------------------------------
-- PROMOTIONS (SAMPLE)
-- -----------------------------------------------------------------------------
INSERT INTO promotions
(id, name, description, code, discount_type, discount_value, max_discount_amount, min_order_amount,
 applies_to, starts_at, ends_at, usage_limit_total, usage_limit_per_user, show_on_homepage, is_active, created_by) VALUES
(1, 'Welcome Drop 10%', 'ส่วนลด 10% สำหรับคำสั่งซื้อแรก (สูงสุด 500 บาท)', 'WELCOME10',
 'percent', 10.00, 500.00, 2000.00, 'all',
 '2026-01-01 00:00:00', '2027-12-31 23:59:59', NULL, 1, 1, 1, 1),
(2, 'Future Five Hundred', 'ลดทันที 500 บาท เมื่อช้อปครบ 5,000 บาท (จำกัด 100 สิทธิ์)', 'DEX500',
 'fixed', 500.00, NULL, 5000.00, 'all',
 '2026-01-01 00:00:00', '2027-12-31 23:59:59', 100, 1, 1, 1, 1),
(3, 'Running Week', 'ลด 15% เฉพาะหมวด Running (สูงสุด 1,000 บาท)', 'RUN15',
 'percent', 15.00, 1000.00, 0.00, 'targets',
 '2026-01-01 00:00:00', '2027-12-31 23:59:59', NULL, 2, 0, 1, 1);

INSERT INTO promotion_targets (promotion_id, category_id, brand_id, product_id) VALUES
(3, 2, NULL, NULL);

-- -----------------------------------------------------------------------------
-- LOYALTY RULE (SAMPLE) — ทุก 25 บาท = 1 คะแนน คิดจากยอดสินค้าหลังหักส่วนลด (ไม่รวมค่าส่ง)
-- -----------------------------------------------------------------------------
INSERT INTO loyalty_rules (id, name, amount_per_point, multiplier, min_order_amount, points_expiry_days, is_active) VALUES
(1, 'Standard Earn Rate', 25.00, 1.00, 0.00, 365, 1);

-- -----------------------------------------------------------------------------
-- BIRTHDAY PRIVILEGE (SAMPLE)
-- -----------------------------------------------------------------------------
INSERT INTO birthday_privileges
(id, name, description, valid_scope, discount_type, discount_value, max_discount_amount, min_order_amount,
 bonus_points, stackable_with_promo, is_active) VALUES
(1, 'Birthday Month Privilege', 'ส่วนลด 15% (สูงสุด 1,500 บาท) ใช้ได้ 1 ครั้งในเดือนเกิด + รับโบนัส 200 คะแนน',
 'birth_month', 'percent', 15.00, 1500.00, 1000.00, 200, 0, 1);

-- -----------------------------------------------------------------------------
-- REWARDS (SAMPLE) — ของรางวัลตัวอย่าง ให้ร้านกำหนดของจริง
-- -----------------------------------------------------------------------------
INSERT INTO rewards
(id, name, description, reward_type, points_required, coupon_discount_type, coupon_discount_value,
 coupon_valid_days, coupon_min_order, stock_quantity, per_user_limit, sort_order) VALUES
(1, 'คูปองส่วนลด 300 บาท', '[ตัวอย่าง] คูปองลด 300 บาท สำหรับคำสั่งซื้อขั้นต่ำ 2,000 บาท อายุ 30 วัน',
 'coupon', 500, 'fixed', 300.00, 30, 2000.00, NULL, NULL, 1),
(2, 'คูปองส่วนลด 10%', '[ตัวอย่าง] คูปองลด 10% อายุ 30 วัน',
 'coupon', 1200, 'percent', 10.00, 30, 0.00, NULL, 3, 2),
(3, 'ชุดทำความสะอาดรองเท้า', '[ตัวอย่าง] ของรางวัล — รับที่หน้าร้าน',
 'item', 800, NULL, NULL, NULL, NULL, 20, 1, 3);

-- -----------------------------------------------------------------------------
-- STORE SETTINGS
--   ค่าที่ขึ้นต้นด้วย "[ตั้งค่า" = ยังไม่มีข้อมูลจริง ต้องแก้ใน Admin › Settings
-- -----------------------------------------------------------------------------
INSERT INTO store_settings (setting_key, setting_value, value_type, group_name, is_public, description) VALUES
('store.name',                 'Dexsin Sneaker',                                    'string',  'store',    1, 'ชื่อร้าน'),
('store.tagline',              'Welcome to the Future of Sneakers',                 'string',  'store',    1, 'สโลแกน'),
('store.address',              '[ตั้งค่าที่อยู่ร้านใน Admin › Settings]',            'string',  'store',    1, 'ที่อยู่ร้าน'),
('store.phone',                '[ตั้งค่าเบอร์โทร]',                                  'string',  'store',    1, 'เบอร์โทรศัพท์'),
('store.email',                '[ตั้งค่าอีเมลร้าน]',                                 'string',  'store',    1, 'อีเมลร้าน'),
('store.line_id',              NULL,                                                'string',  'store',    1, 'LINE Official Account'),
('store.map_embed_url',        NULL,                                                'string',  'store',    1, 'Google Maps embed URL (https://www.google.com/maps/embed?...)'),
('store.business_hours',       '{"mon":["11:00","20:00"],"tue":["11:00","20:00"],"wed":["11:00","20:00"],"thu":["11:00","20:00"],"fri":["11:00","21:00"],"sat":["10:00","21:00"],"sun":["10:00","20:00"]}',
                                                                                    'json',    'store',    1, 'เวลาเปิด-ปิด (ตัวอย่าง)'),
('social.facebook',            NULL,                                                'string',  'social',   1, 'Facebook URL'),
('social.instagram',           NULL,                                                'string',  'social',   1, 'Instagram URL'),
('social.tiktok',              NULL,                                                'string',  'social',   1, 'TikTok URL'),
('shipping.flat_fee',          '60',                                                'number',  'shipping', 1, 'ค่าจัดส่งแบบเหมา (บาท)'),
('shipping.free_threshold',    '3000',                                              'number',  'shipping', 1, 'ยอดสินค้าขั้นต่ำสำหรับส่งฟรี (บาท)'),
('order.payment_window_hours', '24',                                                'number',  'order',    0, 'ระยะเวลาชำระเงินก่อนยกเลิกอัตโนมัติ'),
('order.max_qty_per_item',     '5',                                                 'number',  'order',    1, 'จำนวนสูงสุดต่อ SKU ต่อคำสั่งซื้อ'),
('payment.bank_accounts',      '[{"bank":"DEMO BANK","account_name":"[ตั้งค่าชื่อบัญชี]","account_no":"000-0-00000-0"}]',
                                                                                    'json',    'payment',  1, 'บัญชีรับโอน (ตัวอย่าง — ห้ามใช้จริง)'),
('payment.promptpay_id',       NULL,                                                'string',  'payment',  1, 'PromptPay ID'),
('payment.demo_mode',          'true',                                              'boolean', 'payment',  1, 'true = ระบบชำระเงินจำลอง'),
('booking.max_days_ahead',     '14',                                                'number',  'booking',  1, 'จองล่วงหน้าได้สูงสุดกี่วัน'),
('booking.min_hours_ahead',    '3',                                                 'number',  'booking',  1, 'ต้องจองล่วงหน้าอย่างน้อยกี่ชั่วโมง'),
('booking.slot_minutes',       '60',                                                'number',  'booking',  1, 'ความยาวช่วงเวลานัดรับ (นาที)'),
('booking.max_per_slot',       '6',                                                 'number',  'booking',  0, 'จำนวนการจองสูงสุดต่อช่วงเวลา'),
('booking.max_active_per_user','3',                                                 'number',  'booking',  1, 'จำนวนการจองที่ยังไม่เสร็จสิ้นต่อสมาชิก'),
('booking.max_qty',            '2',                                                 'number',  'booking',  1, 'จำนวนคู่สูงสุดต่อการจอง'),
('booking.grace_hours',        '2',                                                 'number',  'booking',  0, 'เลยเวลานัดกี่ชั่วโมงจึงถือว่าไม่มารับ'),
('intro.enabled',              'true',                                              'boolean', 'site',     1, 'เปิด/ปิด Cinematic Intro');

-- -----------------------------------------------------------------------------
-- ABOUT US — เนื้อหาร่าง (Draft)
--   ประวัติร้าน/ที่มา ต้องได้จากเจ้าของร้าน จึงใส่เป็น placeholder ไม่แต่งข้อเท็จจริงขึ้นเอง
-- -----------------------------------------------------------------------------
INSERT INTO page_sections (page, section_key, title, body, sort_order) VALUES
('about', 'history',   'ประวัติร้าน',
 '[รอข้อมูลจริงจากเจ้าของร้าน: ปีที่ก่อตั้ง, จุดเริ่มต้น, เหตุการณ์สำคัญ]', 1),
('about', 'origin',    'ที่มาของ Dexsin',
 '[รอข้อมูลจริงจากเจ้าของร้าน: ที่มาของชื่อและแรงบันดาลใจ]', 2),
('about', 'concept',   'แนวคิดของเรา',
 '[ร่าง] Dexsin Sneaker เชื่อว่ารองเท้าหนึ่งคู่คือจุดตัดระหว่างงานออกแบบ วัฒนธรรมสตรีท และอนาคต เราคัดสรรรุ่นที่มีเรื่องราว และนำเสนอผ่านประสบการณ์ที่ล้ำสมัย', 3),
('about', 'highlight', 'คัดสรรอย่างพิถีพิถัน',
 '[ร่าง] ทุกคู่ผ่านการคัดเลือกและตรวจสอบสภาพก่อนส่งถึงมือลูกค้า', 4),
('about', 'highlight', 'จองและนัดรับที่ร้าน',
 '[ร่าง] จองไซซ์ที่ต้องการล่วงหน้า แล้วมาลองและรับที่ร้านในเวลาที่สะดวก', 5),
('about', 'highlight', 'สมาชิกได้มากกว่า',
 '[ร่าง] สะสมคะแนนทุกการซื้อ แลกของรางวัล และรับสิทธิพิเศษในเดือนเกิด', 6);

-- team_members และรูปบรรยากาศร้าน: ยังไม่มีข้อมูลจริง → ไม่ seed (Admin เพิ่มเองผ่าน Dashboard)
