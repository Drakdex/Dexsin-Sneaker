-- =============================================================================
--  DEXSIN SNEAKER — Seed Data (ข้อมูลตั้งต้น + แคตตาล็อกตัวอย่าง)
--  File    : database/seed.sql
--  Version : 2 (Multi-brand / Multi-color variants)
--  รันหลัง : database/schema.sql
--
--  ⚠️  ข้อมูลในไฟล์นี้เป็น "ข้อมูลตัวอย่าง (SAMPLE)" สำหรับทดสอบระบบบน Localhost
--      - ราคา, จำนวนสต็อก, คำอธิบาย, ชื่อคู่สี, ของรางวัล, โปรโมชั่น = ตัวอย่าง ไม่ใช่ข้อมูลจริงของร้าน
--      - ชื่อแบรนด์/รุ่นใช้เพื่อการทดสอบ ไม่มีรูปภาพหรือโลโก้ของแบรนด์แนบมา (ต้องอัปโหลดภาพจริงผ่าน Admin)
--      - model_code (Style code) ว่างไว้ ให้ Admin กรอกจากผู้ผลิต
--      - ที่อยู่ เบอร์โทร บัญชีธนาคาร ประวัติร้าน ทีมงาน = placeholder รอข้อมูลจริง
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
-- BRANDS — 9 แบรนด์ตาม PROJECT CONTEXT UPDATE (ไม่มีโลโก้ ให้ Admin อัปโหลดเมื่อได้รับสิทธิ์ใช้งาน)
-- -----------------------------------------------------------------------------
INSERT INTO brands (id, name, slug, description, sort_order) VALUES
(1, 'Nike',         'nike',         NULL, 1),
(2, 'Adidas',       'adidas',       NULL, 2),
(3, 'Jordan',       'jordan',       NULL, 3),
(4, 'New Balance',  'new-balance',  NULL, 4),
(5, 'ASICS',        'asics',        NULL, 5),
(6, 'Puma',         'puma',         NULL, 6),
(7, 'Converse',     'converse',     NULL, 7),
(8, 'Vans',         'vans',         NULL, 8),
(9, 'Timberland',   'timberland',   NULL, 9);

-- -----------------------------------------------------------------------------
-- CATEGORIES — 6 หมวดตาม PROJECT CONTEXT UPDATE
-- -----------------------------------------------------------------------------
INSERT INTO categories (id, parent_id, name, slug, description, sort_order) VALUES
(1, NULL, 'Lifestyle Sneakers',      'lifestyle',     'รองเท้าผ้าใบสำหรับใส่ในชีวิตประจำวัน',          1),
(2, NULL, 'Basketball Sneakers',     'basketball',    'รองเท้าบาสเกตบอลและรุ่นที่มีรากฐานจากคอร์ท',     2),
(3, NULL, 'Running Sneakers',        'running',       'รองเท้าวิ่งและรองเท้าเพื่อการออกกำลังกาย',      3),
(4, NULL, 'Sportstyle Sneakers',     'sportstyle',    'รุ่นที่ได้แรงบันดาลใจจากกีฬา ปรับมาเพื่อแฟชั่น',  4),
(5, NULL, 'Streetwear Sneakers',     'streetwear',    'รองเท้าสายสตรีท สเก็ต และวัฒนธรรมเมือง',       5),
(6, NULL, 'Boots & Outdoor Shoes',   'boots-outdoor', 'บูทและรองเท้าสำหรับกิจกรรมกลางแจ้ง',           6);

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
-- PRODUCTS (SAMPLE) — 1 record = 1 รุ่น, สีอยู่ใน product_colors
-- -----------------------------------------------------------------------------
INSERT INTO products
(id, brand_id, category_id, name, slug, model, model_code, material, gender,
 short_description, description, base_price, sale_price, shipping_days_min, shipping_days_max,
 status, is_featured, is_best_seller, is_bookable, released_at) VALUES
(1, 1, 1, 'Nike Air Force 1 ''07', 'nike-air-force-1-07', 'Air Force 1', NULL,
 'Upper หนัง, พื้นยาง', 'unisex',
 'ไอคอนทรงคอร์ทที่เข้ากับทุกลุค',
 '[ข้อมูลตัวอย่าง] รองเท้าทรงคอร์ทข้อต่ำ ส่วนบนเป็นหนัง พื้นยางหนา ใส่ได้ทุกวัน', 3900.00, NULL, 1, 3,
 'active', 1, 1, 1, '2026-01-10'),
(2, 1, 5, 'Nike Dunk Low Retro', 'nike-dunk-low-retro', 'Dunk Low', NULL,
 'Upper หนัง, พื้นยาง', 'unisex',
 'ข้อต่ำสายสตรีท ใส่ง่ายทุกสไตล์',
 '[ข้อมูลตัวอย่าง] รองเท้าข้อต่ำ ส่วนบนหนัง พื้นยางกันลื่น', 3900.00, NULL, 1, 3,
 'active', 1, 1, 1, '2026-02-14'),
(3, 3, 2, 'Air Jordan 1 Retro High OG', 'air-jordan-1-retro-high-og', 'Air Jordan 1', NULL,
 'Upper หนัง, พื้นยาง', 'men',
 'ทรงหุ้มข้อสูง ตำนานจากคอร์ทบาส',
 '[ข้อมูลตัวอย่าง] รองเท้าหุ้มข้อทรงสูง ส่วนบนหนัง', 6500.00, NULL, 2, 4,
 'active', 1, 0, 1, '2026-09-05'),
(4, 2, 1, 'Adidas Samba OG', 'adidas-samba-og', 'Samba', NULL,
 'Upper หนัง, ปลายเท้าหนังกลับ, พื้นยางกัม', 'unisex',
 'ทรงเตี้ยเพรียว ใส่ได้ทั้งลำลองและแต่งตัว',
 '[ข้อมูลตัวอย่าง] รองเท้าทรงเตี้ยคลาสสิก ส่วนบนหนัง พื้นยางสีกัม', 3800.00, 3400.00, 1, 3,
 'active', 0, 1, 1, '2026-03-20'),
(5, 2, 3, 'Adidas Ultraboost Light', 'adidas-ultraboost-light', 'Ultraboost', NULL,
 'Upper ผ้าถัก, พื้นโฟม', 'unisex',
 'เบา นุ่ม เด้ง สำหรับวิ่งทุกวัน',
 '[ข้อมูลตัวอย่าง] รองเท้าวิ่งน้ำหนักเบา ส่วนบนผ้าถักระบายอากาศ', 6800.00, 5900.00, 1, 3,
 'active', 0, 0, 1, '2026-05-01'),
(6, 4, 4, 'New Balance 550', 'new-balance-550', '550', NULL,
 'Upper หนัง, พื้นยาง', 'unisex',
 'บาสเกตบอลรีโทรยุค 80s ในลุคใหม่',
 '[ข้อมูลตัวอย่าง] รองเท้าทรงรีโทร ส่วนบนหนัง', 4500.00, NULL, 2, 4,
 'active', 1, 0, 1, '2026-06-18'),
(7, 4, 1, 'New Balance 2002R', 'new-balance-2002r', '2002R', NULL,
 'Upper หนังกลับ + ตาข่าย, พื้นโฟม', 'unisex',
 'ทรงรันนิ่งยุค 2000s ใส่สบายทั้งวัน',
 '[ข้อมูลตัวอย่าง] รองเท้าทรงรันนิ่ง ส่วนบนหนังกลับผสมตาข่าย', 5600.00, NULL, 2, 4,
 'active', 0, 0, 1, '2026-10-02'),
(8, 7, 5, 'Converse Chuck 70 Hi', 'converse-chuck-70-hi', 'Chuck 70', NULL,
 'Upper ผ้าแคนวาส, พื้นยาง', 'unisex',
 'แคนวาสหุ้มข้อสุดคลาสสิก',
 '[ข้อมูลตัวอย่าง] รองเท้าผ้าใบหุ้มข้อ ส่วนบนผ้าแคนวาส พื้นยาง', 2900.00, NULL, 1, 3,
 'active', 0, 0, 1, '2026-04-11'),
(9, 8, 5, 'Vans Old Skool', 'vans-old-skool', 'Old Skool', NULL,
 'Upper หนังกลับ + ผ้าแคนวาส, พื้นยางวาฟเฟิล', 'unisex',
 'รองเท้าสเก็ตข้อต่ำ ลายแถบข้างเอกลักษณ์',
 '[ข้อมูลตัวอย่าง] รองเท้าสเก็ตข้อต่ำ ส่วนบนหนังกลับผสมแคนวาส', 2800.00, NULL, 1, 3,
 'active', 0, 1, 1, '2026-02-01'),
(10, 5, 4, 'ASICS GEL-KAYANO 14', 'asics-gel-kayano-14', 'GEL-KAYANO 14', NULL,
 'Upper ตาข่าย + หนังสังเคราะห์, พื้นโฟม', 'unisex',
 'ดีไซน์รันนิ่งยุค Y2K สายสตรีทต้องมี',
 '[ข้อมูลตัวอย่าง] รองเท้าทรงรันนิ่งสไตล์ Y2K', 5800.00, NULL, 2, 5,
 'active', 1, 0, 1, '2026-11-01'),
(11, 6, 1, 'Puma Suede Classic', 'puma-suede-classic', 'Suede', NULL,
 'Upper หนังกลับ, พื้นยาง', 'unisex',
 'หนังกลับคลาสสิกตั้งแต่ยุค 60s',
 '[ข้อมูลตัวอย่าง] รองเท้าหนังกลับข้อต่ำ', 2900.00, 2490.00, 1, 3,
 'active', 0, 0, 1, '2026-07-07'),
(12, 1, 4, 'Nike Air Max 90', 'nike-air-max-90', 'Air Max 90', NULL,
 'Upper หนัง + ตาข่าย, พื้นแอร์', 'unisex',
 'ไอคอนแห่งการรับแรงกระแทก',
 '[ข้อมูลตัวอย่าง] รองเท้าทรงรันนิ่งพร้อมหน่วยรับแรงกระแทกที่ส้นเท้า', 5000.00, NULL, 1, 3,
 'active', 0, 0, 1, '2026-08-15'),
(13, 9, 6, 'Timberland 6-Inch Premium Boot', 'timberland-6-inch-premium-boot', '6-Inch Premium', NULL,
 'Upper หนังนูบัค, พื้นยางลายดอก', 'men',
 'บูทหุ้มข้อสำหรับลุคสตรีทและกิจกรรมกลางแจ้ง',
 '[ข้อมูลตัวอย่าง] บูทหุ้มข้อ 6 นิ้ว ส่วนบนหนังนูบัค พื้นยางยึดเกาะ', 7900.00, NULL, 2, 5,
 'active', 0, 0, 1, '2026-10-20');

-- -----------------------------------------------------------------------------
-- PRODUCT COLORS (SAMPLE) — Available Colors ของแต่ละรุ่น
-- -----------------------------------------------------------------------------
INSERT INTO product_colors (id, product_id, color_name, color_code, color_hex, color_family, sort_order) VALUES
( 1,  1, 'White',                    'WHT',    '#F5F5F5', 'white', 1),
( 2,  1, 'Black',                    'BLK',    '#111111', 'black', 2),
( 3,  2, 'Black / White',            'BLKWHT', '#111111', 'black', 1),
( 4,  2, 'Grey Fog / White',         'GRYWHT', '#D4D4D8', 'grey',  2),
( 5,  3, 'Black / Red',              'BLKRED', '#B91C1C', 'red',   1),
( 6,  4, 'Cloud White / Core Black', 'WHTBLK', '#FAFAFA', 'white', 1),
( 7,  4, 'Core Black / Cloud White', 'BLKWHT', '#0A0A0A', 'black', 2),
( 8,  5, 'Core Black',               'BLK',    '#0A0A0A', 'black', 1),
( 9,  5, 'Cloud White',              'WHT',    '#FAFAFA', 'white', 2),
(10,  6, 'White / Green',            'WHTGRN', '#1F7A4D', 'green', 1),
(11,  6, 'White / Navy',             'WHTNVY', '#1E3A8A', 'blue',  2),
(12,  7, 'Grey',                     'GRY',    '#8E8E93', 'grey',  1),
(13,  8, 'Black',                    'BLK',    '#18181B', 'black', 1),
(14,  8, 'Parchment',                'PRCH',   '#EFE7D6', 'beige', 2),
(15,  9, 'Black / White',            'BLKWHT', '#000000', 'black', 1),
(16, 10, 'Silver / White',           'SLVWHT', '#C0C0C0', 'grey',  1),
(17, 11, 'Black / White',            'BLKWHT', '#1C1C1C', 'black', 1),
(18, 11, 'Red / White',              'REDWHT', '#DC2626', 'red',   2),
(19, 12, 'White / Grey',             'WHTGRY', '#E4E4E7', 'white', 1),
(20, 13, 'Wheat Nubuck',             'WHEAT',  '#C68E3F', 'brown', 1);

-- -----------------------------------------------------------------------------
-- PRODUCT VARIANTS (SKU) — สี x ไซซ์ ตามช่วงไซซ์ของแต่ละสินค้า
--   รูปแบบ SKU: DX-<product id 4 หลัก>-<color code>-<EU size x10>   เช่น DX-0001-WHT-420
--   ไม่ซ้ำกันเพราะ (product_id, color_code) และ (color_id, size_id) เป็น UNIQUE และ sku เป็น UNIQUE
-- -----------------------------------------------------------------------------
INSERT INTO product_variants (product_id, color_id, size_id, sku)
SELECT p.id, pc.id, s.id,
       CONCAT('DX-', LPAD(p.id, 4, '0'), '-', pc.color_code, '-', CAST(s.eu_size * 10 AS UNSIGNED))
FROM products p
JOIN product_colors pc ON pc.product_id = p.id
JOIN sizes s ON (
     (p.gender = 'men'    AND s.eu_size BETWEEN 40.0 AND 46.0)
  OR (p.gender = 'unisex' AND s.eu_size BETWEEN 36.5 AND 45.0)
  OR (p.gender = 'women'  AND s.eu_size BETWEEN 36.0 AND 41.0)
)
ORDER BY p.id, pc.sort_order, s.sort_order;

-- -----------------------------------------------------------------------------
-- INVENTORY (SAMPLE) — สต็อกแยกราย สี x ไซซ์ (0–8 คู่) ให้มีทั้งของหมด / ใกล้หมด / พร้อมขาย
-- -----------------------------------------------------------------------------
INSERT INTO inventory (variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold)
SELECT pv.id, ((pv.color_id * 7 + pv.size_id * 3) % 9), 0, 2
FROM product_variants pv;

-- บันทึกการรับสินค้าเข้าครั้งแรก (เฉพาะ SKU ที่มีสต็อก)
INSERT INTO inventory_movements
  (variant_id, movement_type, quantity_change, on_hand_after, reserved_after, reference_type, reference_id, note, created_by)
SELECT i.variant_id, 'restock', i.quantity_on_hand, i.quantity_on_hand, 0, 'admin', NULL,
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
(3, 'Running Week', 'ลด 15% เฉพาะหมวด Running Sneakers (สูงสุด 1,000 บาท)', 'RUN15',
 'percent', 15.00, 1000.00, 0.00, 'targets',
 '2026-01-01 00:00:00', '2027-12-31 23:59:59', NULL, 2, 0, 1, 1);

INSERT INTO promotion_targets (promotion_id, category_id, brand_id, product_id) VALUES
(3, 3, NULL, NULL);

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
('store.business_type',        'Multi-brand Sneaker Store',                         'string',  'store',    1, 'ประเภทธุรกิจ'),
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
('catalog.best_seller_top_n',  '8',                                                 'number',  'catalog',  1, 'จำนวนอันดับยอดขายสูงสุดที่ถือเป็น Best Seller อัตโนมัติ'),
('catalog.new_arrival_days',   '60',                                                'number',  'catalog',  1, 'สินค้าที่วางจำหน่ายภายในกี่วันถือเป็น New Arrival'),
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
 '[ร่าง] Dexsin Sneaker คือร้านรองเท้าหลายแบรนด์ที่เชื่อว่ารองเท้าหนึ่งคู่คือจุดตัดระหว่างงานออกแบบ วัฒนธรรมสตรีท และอนาคต เราคัดสรรรุ่นที่มีเรื่องราว และนำเสนอผ่านประสบการณ์ที่ล้ำสมัย', 3),
('about', 'highlight', 'หลายแบรนด์ในที่เดียว',
 '[ร่าง] รวมรองเท้าจากแบรนด์ชั้นนำ ทั้ง Lifestyle, Basketball, Running, Sportstyle, Streetwear และ Boots', 4),
('about', 'highlight', 'จองและนัดรับที่ร้าน',
 '[ร่าง] จองสี ไซซ์ที่ต้องการล่วงหน้า แล้วมาลองและรับที่ร้านในเวลาที่สะดวก', 5),
('about', 'highlight', 'สมาชิกได้มากกว่า',
 '[ร่าง] สะสมคะแนนทุกการซื้อ แลกของรางวัล และรับสิทธิพิเศษในเดือนเกิด', 6);

-- team_members และรูปบรรยากาศร้าน: ยังไม่มีข้อมูลจริง → ไม่ seed (Admin เพิ่มเองผ่าน Dashboard)

-- ข้อมูลหมวด/แบรนด์ในไฟล์นี้ครอบคลุม migration 002 แล้ว
INSERT INTO schema_migrations (version, name, checksum) VALUES
('002', 'catalog_taxonomy', NULL);
