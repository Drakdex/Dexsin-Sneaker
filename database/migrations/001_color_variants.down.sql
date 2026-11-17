-- =============================================================================
--  Migration 001 — color_variants  (DOWN / ROLLBACK)
--  File : database/migrations/001_color_variants.down.sql
--
--  ย้อน Schema v2 → v1 "เท่าที่ทำได้โดยไม่ทำลายข้อมูลธุรกิจ"
--
--  ข้อจำกัดของ v1: 1 สินค้ามีได้เพียง 1 สี  →  เก็บไว้เฉพาะ "สีหลัก" (sort_order ต่ำสุด) ของแต่ละสินค้า
--
--  GUARD — rollback จะหยุดทันที (ก่อนแก้ไขโครงสร้างใด ๆ) ถ้า:
--    1) variant ของสีรอง ถูกอ้างอิงโดย order_items / bookings / cart_items
--    2) variant ของสีรอง ยังมีสต็อก (on_hand หรือ reserved > 0)
--    3) มีสินค้าที่ไม่มีสีเลย (คืนค่า color_name ที่เป็น NOT NULL ไม่ได้)
--  กรณีผ่าน guard: variant/สต็อก/ประวัติสต็อกของสีรอง (ซึ่งไม่มีการใช้งาน) จะถูกลบ
--  ข้อมูลที่หายเมื่อ rollback: products.model, is_best_seller, product_images.color_id,
--                            สีรองที่ไม่มีการใช้งาน, color_code/color_family
--
--  รันผ่าน: npm run db:migrate:down -- 001
--
-- @require-table product_variants
-- @require-table product_colors
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 0) GUARD — INSERT ค่า ok = 0 จะชน CHECK แล้วหยุด migration ทันที
-- ---------------------------------------------------------------------------
DROP TEMPORARY TABLE IF EXISTS _mig001_primary;
CREATE TEMPORARY TABLE _mig001_primary (
  product_id INT UNSIGNED NOT NULL,
  color_id   INT UNSIGNED NOT NULL,
  PRIMARY KEY (product_id)
) ENGINE=InnoDB;

INSERT INTO _mig001_primary (product_id, color_id)
SELECT p.id,
       (SELECT pc.id FROM product_colors pc WHERE pc.product_id = p.id ORDER BY pc.sort_order, pc.id LIMIT 1)
FROM products p
WHERE EXISTS (SELECT 1 FROM product_colors pc2 WHERE pc2.product_id = p.id);

DROP TEMPORARY TABLE IF EXISTS _mig001_guard;
CREATE TEMPORARY TABLE _mig001_guard (
  reason VARCHAR(120) NOT NULL,
  ok     TINYINT      NOT NULL,
  CONSTRAINT chk_mig001_guard CHECK (ok = 1)
) ENGINE=InnoDB;

INSERT INTO _mig001_guard (reason, ok)
SELECT 'ROLLBACK BLOCKED: secondary-color variants are referenced by orders/bookings/carts',
       CASE WHEN COUNT(*) = 0 THEN 1 ELSE 0 END
FROM product_variants pv
WHERE pv.color_id NOT IN (SELECT mp.color_id FROM _mig001_primary mp)
  AND (   EXISTS (SELECT 1 FROM order_items oi WHERE oi.variant_id = pv.id)
       OR EXISTS (SELECT 1 FROM bookings bk    WHERE bk.variant_id = pv.id)
       OR EXISTS (SELECT 1 FROM cart_items ci  WHERE ci.variant_id = pv.id));

INSERT INTO _mig001_guard (reason, ok)
SELECT 'ROLLBACK BLOCKED: secondary-color variants still hold stock',
       CASE WHEN COUNT(*) = 0 THEN 1 ELSE 0 END
FROM inventory i
JOIN product_variants pv ON pv.id = i.variant_id
WHERE (i.quantity_on_hand > 0 OR i.quantity_reserved > 0)
  AND pv.color_id NOT IN (SELECT mp.color_id FROM _mig001_primary mp);

INSERT INTO _mig001_guard (reason, ok)
SELECT 'ROLLBACK BLOCKED: some products have no color',
       CASE WHEN COUNT(*) = 0 THEN 1 ELSE 0 END
FROM products p
WHERE NOT EXISTS (SELECT 1 FROM product_colors pc WHERE pc.product_id = p.id);

DROP TEMPORARY TABLE IF EXISTS _mig001_guard;

-- ---------------------------------------------------------------------------
-- 1) Views
-- ---------------------------------------------------------------------------
DROP VIEW IF EXISTS v_product_catalog;
DROP VIEW IF EXISTS v_variant_stock;
DROP VIEW IF EXISTS v_product_stock;

-- ---------------------------------------------------------------------------
-- 2) ลบข้อมูลของสีรอง (ผ่าน guard แล้ว = ไม่มีการใช้งานและไม่มีสต็อก)
-- ---------------------------------------------------------------------------
DELETE FROM inventory_movements
WHERE variant_id IN (
  SELECT pv.id FROM product_variants pv
  WHERE pv.color_id NOT IN (SELECT mp.color_id FROM _mig001_primary mp)
);

DELETE FROM inventory
WHERE variant_id IN (
  SELECT pv.id FROM product_variants pv
  WHERE pv.color_id NOT IN (SELECT mp.color_id FROM _mig001_primary mp)
);

DELETE FROM product_variants
WHERE color_id NOT IN (SELECT mp.color_id FROM _mig001_primary mp);

-- ---------------------------------------------------------------------------
-- 3) ถอด FK ที่อ้างอิง variant
-- ---------------------------------------------------------------------------
ALTER TABLE inventory           DROP FOREIGN KEY fk_inventory_variant;
ALTER TABLE inventory_movements DROP FOREIGN KEY fk_inventory_movements_ps;
ALTER TABLE cart_items          DROP FOREIGN KEY fk_cart_items_ps;
ALTER TABLE order_items         DROP FOREIGN KEY fk_order_items_ps;
ALTER TABLE bookings            DROP FOREIGN KEY fk_bookings_ps;

ALTER TABLE product_images DROP FOREIGN KEY fk_product_images_color;
ALTER TABLE product_images
  DROP INDEX idx_product_images_color,
  DROP COLUMN color_id;

-- ---------------------------------------------------------------------------
-- 4) product_variants → product_sizes
-- ---------------------------------------------------------------------------
ALTER TABLE product_variants
  DROP FOREIGN KEY fk_product_variants_product,
  DROP FOREIGN KEY fk_product_variants_color,
  DROP FOREIGN KEY fk_product_variants_size;

-- index ที่ InnoDB สร้างอัตโนมัติให้ composite FK (color_id, product_id)
ALTER TABLE product_variants DROP INDEX fk_product_variants_color;

ALTER TABLE product_variants
  DROP INDEX uq_product_variants_sku,
  DROP INDEX uq_product_variants_color_size,
  DROP INDEX idx_product_variants_product,
  DROP INDEX idx_product_variants_size,
  DROP COLUMN color_id,
  ADD UNIQUE KEY uq_product_sizes_sku (sku),
  ADD UNIQUE KEY uq_product_sizes_product_size (product_id, size_id),
  ADD KEY idx_product_sizes_size (size_id);

RENAME TABLE product_variants TO product_sizes;

ALTER TABLE product_sizes
  ADD CONSTRAINT fk_product_sizes_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE,
  ADD CONSTRAINT fk_product_sizes_size    FOREIGN KEY (size_id)    REFERENCES sizes (id);

-- ---------------------------------------------------------------------------
-- 5) variant_id → product_size_id
-- ---------------------------------------------------------------------------
ALTER TABLE inventory           CHANGE COLUMN variant_id product_size_id INT UNSIGNED NOT NULL;
ALTER TABLE inventory_movements CHANGE COLUMN variant_id product_size_id INT UNSIGNED NOT NULL;
ALTER TABLE cart_items          CHANGE COLUMN variant_id product_size_id INT UNSIGNED NOT NULL;
ALTER TABLE order_items         CHANGE COLUMN variant_id product_size_id INT UNSIGNED NOT NULL;
ALTER TABLE bookings            CHANGE COLUMN variant_id product_size_id INT UNSIGNED NOT NULL;

ALTER TABLE inventory
  ADD CONSTRAINT fk_inventory_product_size FOREIGN KEY (product_size_id) REFERENCES product_sizes (id) ON DELETE CASCADE;
ALTER TABLE inventory_movements
  ADD CONSTRAINT fk_inventory_movements_ps FOREIGN KEY (product_size_id) REFERENCES product_sizes (id) ON DELETE CASCADE;
ALTER TABLE cart_items
  ADD CONSTRAINT fk_cart_items_ps FOREIGN KEY (product_size_id) REFERENCES product_sizes (id) ON DELETE CASCADE;
ALTER TABLE order_items
  ADD CONSTRAINT fk_order_items_ps FOREIGN KEY (product_size_id) REFERENCES product_sizes (id);
ALTER TABLE bookings
  ADD CONSTRAINT fk_bookings_ps FOREIGN KEY (product_size_id) REFERENCES product_sizes (id);

-- ---------------------------------------------------------------------------
-- 6) products: คืน color_name / color_hex จากสีหลัก แล้วถอด model / is_best_seller
-- ---------------------------------------------------------------------------
ALTER TABLE products
  ADD COLUMN color_name VARCHAR(100) NULL AFTER model_code,
  ADD COLUMN color_hex  CHAR(7)      NULL AFTER color_name;

UPDATE products
SET color_name = (SELECT pc.color_name FROM product_colors pc
                  WHERE pc.product_id = products.id ORDER BY pc.sort_order, pc.id LIMIT 1),
    color_hex  = (SELECT pc.color_hex FROM product_colors pc
                  WHERE pc.product_id = products.id ORDER BY pc.sort_order, pc.id LIMIT 1);

ALTER TABLE products
  MODIFY COLUMN color_name VARCHAR(100) NOT NULL,
  ADD KEY idx_products_brand (brand_id);

ALTER TABLE products
  DROP INDEX idx_products_brand_model,
  DROP INDEX idx_products_model,
  DROP INDEX idx_products_best_seller,
  DROP COLUMN model,
  DROP COLUMN is_best_seller;

-- ---------------------------------------------------------------------------
-- 7) ลบตารางสี และตารางสำรองของ migration
-- ---------------------------------------------------------------------------
DROP TABLE product_colors;
DROP TABLE IF EXISTS _bak001_products;
DROP TABLE IF EXISTS _bak001_product_sizes;
DROP TEMPORARY TABLE IF EXISTS _mig001_primary;

-- ---------------------------------------------------------------------------
-- 8) Views ของ v1
-- ---------------------------------------------------------------------------
CREATE VIEW v_product_stock AS
SELECT
  ps.product_id                                                   AS product_id,
  COUNT(ps.id)                                                    AS size_count,
  COALESCE(SUM(i.quantity_on_hand), 0)                            AS total_on_hand,
  COALESCE(SUM(i.quantity_reserved), 0)                           AS total_reserved,
  COALESCE(SUM(i.quantity_on_hand - i.quantity_reserved), 0)      AS total_available,
  SUM(CASE WHEN i.quantity_on_hand - i.quantity_reserved > 0 THEN 1 ELSE 0 END) AS sizes_in_stock
FROM product_sizes ps
LEFT JOIN inventory i ON i.product_size_id = ps.id
WHERE ps.is_active = 1
GROUP BY ps.product_id;

CREATE VIEW v_product_catalog AS
SELECT
  p.id, p.slug, p.name, p.model_code, p.color_name, p.color_hex, p.material, p.gender,
  p.short_description, p.base_price, p.sale_price,
  COALESCE(p.sale_price, p.base_price)                      AS effective_price,
  p.shipping_days_min, p.shipping_days_max,
  p.status, p.is_featured, p.is_bookable, p.released_at, p.sold_count, p.created_at,
  b.id   AS brand_id,    b.name AS brand_name,    b.slug AS brand_slug,
  c.id   AS category_id, c.name AS category_name, c.slug AS category_slug,
  COALESCE(s.total_available, 0)                            AS total_available,
  COALESCE(s.sizes_in_stock, 0)                             AS sizes_in_stock,
  CASE
    WHEN COALESCE(s.total_available, 0) = 0 THEN 'out_of_stock'
    WHEN s.total_available <= 5             THEN 'low_stock'
    ELSE 'in_stock'
  END                                                       AS stock_status,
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
