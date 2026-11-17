-- =============================================================================
--  Migration 001 — color_variants  (UP)
--  File : database/migrations/001_color_variants.up.sql
--
--  เปลี่ยน Schema v1 → v2 ตาม PROJECT CONTEXT UPDATE โดยรักษาข้อมูลเดิมทั้งหมด
--    • สร้าง product_colors — ย้าย products.color_name / color_hex มาเป็น "สีแรก" ของแต่ละสินค้า
--    • product_sizes → product_variants (+ color_id)  สต็อกแยกตาม สี x ไซซ์
--    • คอลัมน์ product_size_id → variant_id ใน inventory, inventory_movements,
--      cart_items, order_items, bookings  (ค่า id เดิมไม่เปลี่ยน → คำสั่งซื้อ/การจองเดิมยังอ้างอิงถูกต้อง)
--    • SKU เดิมทุกตัวคงเดิม (ไม่สร้าง SKU ใหม่ให้ variant ที่มีอยู่)
--    • products + model, is_best_seller
--    • product_images + color_id (ผูกรูปกับสี)
--    • สร้าง View ใหม่ v_product_stock, v_variant_stock, v_product_catalog
--
--  รองรับ: MySQL 8.0.16+ และ MariaDB 10.4+ (ไม่ใช้ RENAME COLUMN / RENAME INDEX)
--  รันผ่าน: npm run db:migrate   (scripts/migrate.js — ตรวจเงื่อนไขก่อนรันและบันทึก schema_migrations)
--
--  หมายเหตุ: MySQL ทำ DDL แบบ auto-commit — หากล้มกลางทาง ให้ดูข้อความจาก migrate.js
--            ตารางสำรอง _bak001_* ถูกสร้างไว้ก่อนแก้ไขเพื่อใช้กู้ข้อมูล
--
-- @require-table product_sizes
-- @forbid-table  product_colors
-- @forbid-table  product_variants
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 0) ลบ View ที่อ้างอิงโครงสร้างเดิม
-- ---------------------------------------------------------------------------
DROP VIEW IF EXISTS v_product_catalog;
DROP VIEW IF EXISTS v_product_stock;

-- ---------------------------------------------------------------------------
-- 1) สำรองข้อมูลส่วนที่จะถูกเปลี่ยนรูปแบบ
-- ---------------------------------------------------------------------------
DROP TABLE IF EXISTS _bak001_products;
CREATE TABLE _bak001_products AS
  SELECT id, color_name, color_hex FROM products;

DROP TABLE IF EXISTS _bak001_product_sizes;
CREATE TABLE _bak001_product_sizes AS
  SELECT * FROM product_sizes;

-- ---------------------------------------------------------------------------
-- 2) ตารางสีของสินค้า
-- ---------------------------------------------------------------------------
CREATE TABLE product_colors (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id    INT UNSIGNED NOT NULL,
  color_name    VARCHAR(100) NOT NULL COMMENT 'ชื่อคู่สีที่แสดง เช่น Cloud White / Core Black',
  color_code    VARCHAR(10)  NOT NULL COMMENT 'รหัสสั้นใช้ใน SKU เช่น WHT, BLKWHT',
  color_hex     CHAR(7)      NULL     COMMENT 'สีหลักสำหรับ swatch เช่น #FFFFFF',
  color_family  ENUM('black','white','grey','brown','beige','red','pink','orange',
                     'yellow','green','blue','purple','multi') NOT NULL,
  sort_order    SMALLINT     NOT NULL DEFAULT 0,
  is_active     TINYINT(1)   NOT NULL DEFAULT 1,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_colors_code (product_id, color_code),
  UNIQUE KEY uq_product_colors_id_product (id, product_id) COMMENT 'รองรับ composite FK จาก product_variants',
  KEY idx_product_colors_family (color_family),
  CONSTRAINT fk_product_colors_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ย้ายสีเดิม (1 สินค้า = 1 สี) → product_colors
--   color_code  = ตัวอักษร A-Z/0-9 จากชื่อสี ไม่เกิน 10 ตัว (ว่าง → C1)
--   color_family = เดาจากคำแรกของชื่อสี (ไม่ตรงกลุ่มใด → multi) — Admin แก้ภายหลังได้
INSERT INTO product_colors (product_id, color_name, color_code, color_hex, color_family, sort_order)
SELECT
  p.id,
  p.color_name,
  COALESCE(NULLIF(UPPER(LEFT(REGEXP_REPLACE(p.color_name, '[^A-Za-z0-9]', ''), 10)), ''), 'C1'),
  p.color_hex,
  CASE
    WHEN LOWER(p.color_name) LIKE 'black%'  OR LOWER(p.color_name) LIKE 'core black%' THEN 'black'
    WHEN LOWER(p.color_name) LIKE 'white%'  OR LOWER(p.color_name) LIKE 'cloud white%' THEN 'white'
    WHEN LOWER(p.color_name) LIKE 'grey%'   OR LOWER(p.color_name) LIKE 'gray%'
      OR LOWER(p.color_name) LIKE 'silver%'                                             THEN 'grey'
    WHEN LOWER(p.color_name) LIKE 'brown%'  OR LOWER(p.color_name) LIKE 'wheat%'
      OR LOWER(p.color_name) LIKE 'tan%'                                                THEN 'brown'
    WHEN LOWER(p.color_name) LIKE 'beige%'  OR LOWER(p.color_name) LIKE 'cream%'
      OR LOWER(p.color_name) LIKE 'parchment%'                                          THEN 'beige'
    WHEN LOWER(p.color_name) LIKE 'red%'                                                THEN 'red'
    WHEN LOWER(p.color_name) LIKE 'pink%'                                               THEN 'pink'
    WHEN LOWER(p.color_name) LIKE 'orange%'                                             THEN 'orange'
    WHEN LOWER(p.color_name) LIKE 'yellow%'                                             THEN 'yellow'
    WHEN LOWER(p.color_name) LIKE 'green%'                                              THEN 'green'
    WHEN LOWER(p.color_name) LIKE 'blue%'   OR LOWER(p.color_name) LIKE 'navy%'          THEN 'blue'
    WHEN LOWER(p.color_name) LIKE 'purple%'                                             THEN 'purple'
    ELSE 'multi'
  END,
  1
FROM products p
ORDER BY p.id;

-- ---------------------------------------------------------------------------
-- 3) products: เพิ่ม model / is_best_seller และย้ายสีออก
-- ---------------------------------------------------------------------------
ALTER TABLE products
  ADD COLUMN model VARCHAR(100) NULL COMMENT 'Model / ซีรีส์ ใช้ค้นหาและกรอง เช่น Air Force 1, Samba, 550' AFTER slug,
  ADD COLUMN is_best_seller TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Best Seller badge ที่ Admin ปักหมุดเอง (นอกเหนือจากการจัดอันดับด้วย sold_count)' AFTER is_featured;

-- model เริ่มต้น = ชื่อสินค้าที่ตัดชื่อแบรนด์ด้านหน้าออก (Admin ปรับให้ถูกต้องภายหลังได้)
UPDATE products
SET model = (
  SELECT CASE
           WHEN products.name LIKE CONCAT(b.name, ' %')
             THEN LEFT(TRIM(SUBSTRING(products.name, CHAR_LENGTH(b.name) + 2)), 100)
           ELSE LEFT(products.name, 100)
         END
  FROM brands b
  WHERE b.id = products.brand_id
);

ALTER TABLE products
  MODIFY COLUMN model VARCHAR(100) NOT NULL COMMENT 'Model / ซีรีส์ ใช้ค้นหาและกรอง เช่น Air Force 1, Samba, 550',
  ADD KEY idx_products_brand_model (brand_id, model),
  ADD KEY idx_products_model (model),
  ADD KEY idx_products_best_seller (is_best_seller, status);

-- idx_products_brand ถูกแทนด้วย idx_products_brand_model (ครอบคลุม FK brand_id แล้ว)
ALTER TABLE products DROP INDEX idx_products_brand;

ALTER TABLE products
  DROP COLUMN color_name,
  DROP COLUMN color_hex;

-- ---------------------------------------------------------------------------
-- 4) product_sizes → product_variants
-- ---------------------------------------------------------------------------
ALTER TABLE inventory           DROP FOREIGN KEY fk_inventory_product_size;
ALTER TABLE inventory_movements DROP FOREIGN KEY fk_inventory_movements_ps;
ALTER TABLE cart_items          DROP FOREIGN KEY fk_cart_items_ps;
ALTER TABLE order_items         DROP FOREIGN KEY fk_order_items_ps;
ALTER TABLE bookings            DROP FOREIGN KEY fk_bookings_ps;
ALTER TABLE product_sizes
  DROP FOREIGN KEY fk_product_sizes_product,
  DROP FOREIGN KEY fk_product_sizes_size;

RENAME TABLE product_sizes TO product_variants;

ALTER TABLE product_variants
  ADD COLUMN color_id INT UNSIGNED NULL AFTER product_id;

-- variant เดิมทั้งหมดเป็นของสีแรก (สีเดียว) ของสินค้านั้น
UPDATE product_variants
SET color_id = (
  SELECT pc.id
  FROM product_colors pc
  WHERE pc.product_id = product_variants.product_id
  ORDER BY pc.sort_order, pc.id
  LIMIT 1
);

ALTER TABLE product_variants
  MODIFY COLUMN color_id INT UNSIGNED NOT NULL,
  DROP INDEX uq_product_sizes_sku,
  DROP INDEX uq_product_sizes_product_size,
  DROP INDEX idx_product_sizes_size,
  ADD UNIQUE KEY uq_product_variants_sku (sku),
  ADD UNIQUE KEY uq_product_variants_color_size (color_id, size_id),
  ADD KEY idx_product_variants_product (product_id),
  ADD KEY idx_product_variants_size (size_id);

ALTER TABLE product_variants
  ADD CONSTRAINT fk_product_variants_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE,
  ADD CONSTRAINT fk_product_variants_color   FOREIGN KEY (color_id, product_id) REFERENCES product_colors (id, product_id) ON DELETE CASCADE,
  ADD CONSTRAINT fk_product_variants_size    FOREIGN KEY (size_id) REFERENCES sizes (id);

-- ---------------------------------------------------------------------------
-- 5) เปลี่ยนชื่อคอลัมน์อ้างอิง product_size_id → variant_id (ค่าเดิมคงเดิม)
-- ---------------------------------------------------------------------------
ALTER TABLE inventory           CHANGE COLUMN product_size_id variant_id INT UNSIGNED NOT NULL;
ALTER TABLE inventory_movements CHANGE COLUMN product_size_id variant_id INT UNSIGNED NOT NULL;
ALTER TABLE cart_items          CHANGE COLUMN product_size_id variant_id INT UNSIGNED NOT NULL;
ALTER TABLE order_items         CHANGE COLUMN product_size_id variant_id INT UNSIGNED NOT NULL;
ALTER TABLE bookings            CHANGE COLUMN product_size_id variant_id INT UNSIGNED NOT NULL;

ALTER TABLE inventory
  ADD CONSTRAINT fk_inventory_variant FOREIGN KEY (variant_id) REFERENCES product_variants (id) ON DELETE CASCADE;
ALTER TABLE inventory_movements
  ADD CONSTRAINT fk_inventory_movements_ps FOREIGN KEY (variant_id) REFERENCES product_variants (id) ON DELETE CASCADE;
ALTER TABLE cart_items
  ADD CONSTRAINT fk_cart_items_ps FOREIGN KEY (variant_id) REFERENCES product_variants (id) ON DELETE CASCADE;
ALTER TABLE order_items
  ADD CONSTRAINT fk_order_items_ps FOREIGN KEY (variant_id) REFERENCES product_variants (id);
ALTER TABLE bookings
  ADD CONSTRAINT fk_bookings_ps FOREIGN KEY (variant_id) REFERENCES product_variants (id);

-- ---------------------------------------------------------------------------
-- 6) product_images: ผูกรูปกับสี (NULL = ใช้ได้ทุกสี)
-- ---------------------------------------------------------------------------
ALTER TABLE product_images
  ADD COLUMN color_id INT UNSIGNED NULL AFTER product_id,
  ADD KEY idx_product_images_color (color_id),
  ADD CONSTRAINT fk_product_images_color FOREIGN KEY (color_id) REFERENCES product_colors (id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------------
-- 7) Views ใหม่ (เหมือน database/schema.sql v2)
-- ---------------------------------------------------------------------------
CREATE VIEW v_product_stock AS
SELECT
  pv.product_id                                                   AS product_id,
  COUNT(pv.id)                                                    AS variant_count,
  COALESCE(SUM(i.quantity_on_hand), 0)                            AS total_on_hand,
  COALESCE(SUM(i.quantity_reserved), 0)                           AS total_reserved,
  COALESCE(SUM(i.quantity_on_hand - i.quantity_reserved), 0)      AS total_available,
  SUM(CASE WHEN i.quantity_on_hand - i.quantity_reserved > 0 THEN 1 ELSE 0 END) AS variants_in_stock
FROM product_variants pv
JOIN product_colors pc ON pc.id = pv.color_id AND pc.is_active = 1
LEFT JOIN inventory i  ON i.variant_id = pv.id
WHERE pv.is_active = 1
GROUP BY pv.product_id;

CREATE VIEW v_variant_stock AS
SELECT
  pv.id AS variant_id, pv.sku, pv.product_id, pv.is_active,
  pc.id AS color_id, pc.color_name, pc.color_code, pc.color_hex, pc.color_family,
  s.id  AS size_id,  s.label AS size_label, s.eu_size, s.us_size, s.uk_size, s.cm, s.sort_order AS size_sort,
  COALESCE(i.quantity_on_hand, 0)                              AS quantity_on_hand,
  COALESCE(i.quantity_reserved, 0)                             AS quantity_reserved,
  COALESCE(i.quantity_on_hand - i.quantity_reserved, 0)        AS quantity_available,
  COALESCE(i.low_stock_threshold, 0)                           AS low_stock_threshold
FROM product_variants pv
JOIN product_colors pc ON pc.id = pv.color_id
JOIN sizes s           ON s.id = pv.size_id
LEFT JOIN inventory i  ON i.variant_id = pv.id;

CREATE VIEW v_product_catalog AS
SELECT
  p.id, p.slug, p.name, p.model, p.model_code, p.material, p.gender,
  p.short_description, p.base_price, p.sale_price,
  COALESCE(p.sale_price, p.base_price)                      AS effective_price,
  p.shipping_days_min, p.shipping_days_max,
  p.status, p.is_featured, p.is_best_seller, p.is_bookable, p.released_at, p.sold_count, p.created_at,
  b.id   AS brand_id,    b.name AS brand_name,    b.slug AS brand_slug,
  c.id   AS category_id, c.name AS category_name, c.slug AS category_slug,
  COALESCE(s.total_available, 0)                            AS total_available,
  COALESCE(s.variants_in_stock, 0)                          AS variants_in_stock,
  CASE
    WHEN COALESCE(s.total_available, 0) = 0 THEN 'out_of_stock'
    WHEN s.total_available <= 5             THEN 'low_stock'
    ELSE 'in_stock'
  END                                                       AS stock_status,
  (SELECT COUNT(*) FROM product_colors pc
    WHERE pc.product_id = p.id AND pc.is_active = 1)        AS color_count,
  (SELECT mf.file_path
     FROM product_images pi
     JOIN media_files mf ON mf.id = pi.media_id
    WHERE pi.product_id = p.id
    ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.id ASC
    LIMIT 1)                                                AS primary_image
FROM products p
JOIN brands b      ON b.id = p.brand_id
JOIN categories c  ON c.id = p.category_id
LEFT JOIN v_product_stock s ON s.product_id = p.id;
