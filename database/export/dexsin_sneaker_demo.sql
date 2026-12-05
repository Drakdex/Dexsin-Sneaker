-- =============================================================================
--  DEXSIN SNEAKER — ไฟล์ฐานข้อมูลรวม: โครงสร้าง + ข้อมูลเริ่มต้น + ธุรกรรมตัวอย่าง (demo)
--  สร้างจาก database/schema.sql + database/seed.sql + database/demo.sql ด้วย npm run db:bundle (อย่าแก้ไฟล์นี้โดยตรง)
--  รองรับ: MySQL 8.0.16+ · MariaDB 10.4+ · TiDB 7.5+ (TiDB Cloud Starter)
--
--  ⚠ นำเข้าใน "ฐานข้อมูลว่าง" เท่านั้น — ไฟล์นี้ DROP ตารางเดิมที่ชื่อซ้ำทั้งหมด
--  ⚠ ข้อมูลสินค้า ราคา สต็อก บัญชีธนาคาร และธุรกรรมเป็นข้อมูลตัวอย่าง (ห้ามอ้างว่าเป็นของจริง)
--  ⚠ บัญชีทดสอบ admin@dexsin.local / Admin@2026 — เปลี่ยนรหัสผ่านทันทีถ้าเปิดเว็บให้คนอื่นเข้า
--
--  วิธีนำเข้า
--    phpMyAdmin : สร้างฐานข้อมูล (utf8mb4_unicode_ci) → เลือกฐานข้อมูล → Import → เลือกไฟล์นี้ → Go
--    mysql CLI  : mysql -h <host> -P <port> -u <user> -p <database> < dexsin_sneaker_demo.sql
--    (ทางที่แนะนำ: ตั้ง .env แล้วใช้ npm run db:init:demo — ผลเหมือนกัน และตรวจเวอร์ชันให้)
-- =============================================================================

SET NAMES utf8mb4;
SET time_zone = '+07:00';
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION,ONLY_FULL_GROUP_BY';

-- #############################################################################
-- ##  schema.sql
-- #############################################################################

-- =============================================================================
--  DEXSIN SNEAKER — MySQL Database Schema
--  File     : database/schema.sql
--  Target   : MySQL 8.0.16+  หรือ  MariaDB 10.4+ (XAMPP)
--  Charset  : utf8mb4 / utf8mb4_unicode_ci (รองรับภาษาไทยและ Emoji)
--  Engine   : InnoDB (รองรับ Transaction + Foreign Key)
--
--  ลำดับการสร้างตารางเรียงตาม dependency (ตารางแม่ก่อนตารางลูก)
--  Version  : 2 (รวม migration 001_color_variants และ 003_live_chat แล้ว)
--
--  ไฟล์นี้ใช้ "ติดตั้งใหม่" เท่านั้น — DROP แล้วสร้างใหม่ทั้งหมด
--  ฐานข้อมูลเดิมที่มีข้อมูลอยู่แล้ว ให้ใช้  npm run db:migrate  (database/migrations/)
-- =============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- -----------------------------------------------------------------------------
-- DROP (ลบจากตารางลูกไปตารางแม่)
-- -----------------------------------------------------------------------------
DROP VIEW  IF EXISTS v_sales_daily;
DROP VIEW  IF EXISTS v_product_catalog;
DROP VIEW  IF EXISTS v_variant_stock;
DROP VIEW  IF EXISTS v_product_stock;

DROP TABLE IF EXISTS schema_migrations;
DROP TABLE IF EXISTS admin_activity_logs;
DROP TABLE IF EXISTS page_sections;
DROP TABLE IF EXISTS team_members;
DROP TABLE IF EXISTS store_settings;
DROP TABLE IF EXISTS chat_admin_presence;
DROP TABLE IF EXISTS chat_messages;
DROP TABLE IF EXISTS chat_conversations;
DROP TABLE IF EXISTS contacts;
DROP TABLE IF EXISTS birthday_claims;
DROP TABLE IF EXISTS birthday_privileges;
DROP TABLE IF EXISTS reward_redemptions;
DROP TABLE IF EXISTS rewards;
DROP TABLE IF EXISTS point_transactions;
DROP TABLE IF EXISTS loyalty_accounts;
DROP TABLE IF EXISTS loyalty_rules;
DROP TABLE IF EXISTS bookings;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS order_status_history;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS promotion_usages;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS banners;
DROP TABLE IF EXISTS promotion_targets;
DROP TABLE IF EXISTS promotions;
DROP TABLE IF EXISTS wishlists;
DROP TABLE IF EXISTS cart_items;
DROP TABLE IF EXISTS product_images;
DROP TABLE IF EXISTS inventory_movements;
DROP TABLE IF EXISTS inventory;
DROP TABLE IF EXISTS product_variants;
DROP TABLE IF EXISTS product_colors;
DROP TABLE IF EXISTS sizes;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS brands;
DROP TABLE IF EXISTS media_files;
DROP TABLE IF EXISTS addresses;
DROP TABLE IF EXISTS password_resets;
DROP TABLE IF EXISTS users;

SET FOREIGN_KEY_CHECKS = 1;

-- =============================================================================
-- 1) USERS & AUTHENTICATION
-- =============================================================================

-- ผู้ใช้งานทั้งหมด (Member และ Admin) — Guest ไม่มี record
CREATE TABLE users (
  id                 INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  role               ENUM('member','admin') NOT NULL DEFAULT 'member',
  first_name         VARCHAR(100)      NOT NULL,
  last_name          VARCHAR(100)      NOT NULL,
  email              VARCHAR(191)      NOT NULL,
  phone              VARCHAR(20)       NULL,
  password_hash      VARCHAR(255)      NOT NULL COMMENT 'scrypt hash: scrypt$N$r$p$salt$hash',
  birth_date         DATE              NULL,
  birth_date_set_at  DATETIME          NULL COMMENT 'ล็อกวันเกิดหลังตั้งค่า ป้องกันเปลี่ยนเพื่อรับสิทธิ์ซ้ำ',
  avatar_media_id    INT UNSIGNED      NULL,
  status             ENUM('active','suspended') NOT NULL DEFAULT 'active',
  token_version      INT UNSIGNED      NOT NULL DEFAULT 0 COMMENT 'เพิ่มค่าเมื่อเปลี่ยนรหัสผ่าน เพื่อยกเลิก JWT เดิมทั้งหมด',
  last_login_at      DATETIME          NULL,
  created_at         DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role_status (role, status),
  KEY idx_users_birth_date (birth_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- โทเค็นรีเซ็ตรหัสผ่าน (เก็บเฉพาะ SHA-256 hash ของ token ไม่เก็บ token จริง)
CREATE TABLE password_resets (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  token_hash  CHAR(64)     NOT NULL,
  expires_at  DATETIME     NOT NULL,
  used_at     DATETIME     NULL,
  request_ip  VARCHAR(45)  NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_password_resets_token (token_hash),
  KEY idx_password_resets_user (user_id),
  CONSTRAINT fk_password_resets_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ที่อยู่จัดส่งของสมาชิก (1 user : N addresses)
CREATE TABLE addresses (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id         INT UNSIGNED NOT NULL,
  label           VARCHAR(50)  NULL COMMENT 'เช่น บ้าน, ที่ทำงาน',
  recipient_name  VARCHAR(150) NOT NULL,
  phone           VARCHAR(20)  NOT NULL,
  address_line1   VARCHAR(255) NOT NULL,
  address_line2   VARCHAR(255) NULL,
  subdistrict     VARCHAR(100) NOT NULL,
  district        VARCHAR(100) NOT NULL,
  province        VARCHAR(100) NOT NULL,
  postal_code     CHAR(5)      NOT NULL,
  is_default      TINYINT(1)   NOT NULL DEFAULT 0,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_addresses_user (user_id),
  CONSTRAINT fk_addresses_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 2) MEDIA / IMAGE MANAGEMENT  (ฟังก์ชัน 16)
--    ทะเบียนไฟล์ที่อัปโหลดทั้งหมด — ใช้ตรวจสอบไฟล์, หาไฟล์ที่ไม่ถูกใช้งาน, ลบไฟล์
-- =============================================================================
CREATE TABLE media_files (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  context        ENUM('product','banner','promotion','reward','brand','category',
                      'team','gallery','avatar','payment_slip','page') NOT NULL,
  visibility     ENUM('public','private') NOT NULL DEFAULT 'public' COMMENT 'private = สลิปโอนเงิน ไม่เปิดผ่าน static',
  file_path      VARCHAR(255) NOT NULL COMMENT 'path สัมพัทธ์ เช่น products/2026/11/abc.webp',
  original_name  VARCHAR(255) NOT NULL,
  mime_type      VARCHAR(50)  NOT NULL,
  size_bytes     INT UNSIGNED NOT NULL,
  width          SMALLINT UNSIGNED NULL,
  height         SMALLINT UNSIGNED NULL,
  checksum_sha256 CHAR(64)    NULL COMMENT 'ตรวจไฟล์ซ้ำ',
  uploaded_by    INT UNSIGNED NULL,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_media_files_path (file_path),
  KEY idx_media_files_context (context),
  KEY idx_media_files_checksum (checksum_sha256),
  CONSTRAINT fk_media_files_uploader FOREIGN KEY (uploaded_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_media_files_mime CHECK (mime_type IN ('image/jpeg','image/png','image/webp','image/gif','image/svg+xml'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- FK วงกลม users <-> media_files เพิ่มภายหลัง
ALTER TABLE users
  ADD CONSTRAINT fk_users_avatar FOREIGN KEY (avatar_media_id) REFERENCES media_files (id) ON DELETE SET NULL;

-- =============================================================================
-- 3) CATALOG — BRANDS / CATEGORIES / PRODUCTS / SIZES / INVENTORY
-- =============================================================================
CREATE TABLE brands (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name           VARCHAR(100) NOT NULL,
  slug           VARCHAR(120) NOT NULL,
  description    TEXT         NULL,
  logo_media_id  INT UNSIGNED NULL,
  is_active      TINYINT(1)   NOT NULL DEFAULT 1,
  sort_order     SMALLINT     NOT NULL DEFAULT 0,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_brands_name (name),
  UNIQUE KEY uq_brands_slug (slug),
  CONSTRAINT fk_brands_logo FOREIGN KEY (logo_media_id) REFERENCES media_files (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- หมวดหมู่ รองรับหมวดย่อย (self-reference)
CREATE TABLE categories (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  parent_id       INT UNSIGNED NULL,
  name            VARCHAR(100) NOT NULL,
  slug            VARCHAR(120) NOT NULL,
  description     TEXT         NULL,
  image_media_id  INT UNSIGNED NULL,
  sort_order      SMALLINT     NOT NULL DEFAULT 0,
  is_active       TINYINT(1)   NOT NULL DEFAULT 1,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_categories_slug (slug),
  KEY idx_categories_parent (parent_id),
  CONSTRAINT fk_categories_parent FOREIGN KEY (parent_id) REFERENCES categories (id) ON DELETE SET NULL,
  CONSTRAINT fk_categories_image  FOREIGN KEY (image_media_id) REFERENCES media_files (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- สินค้า (1 record = 1 รุ่น) — สีอยู่ใน product_colors, สี x ไซซ์ (SKU) อยู่ใน product_variants
CREATE TABLE products (
  id                  INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  brand_id            INT UNSIGNED  NOT NULL,
  category_id         INT UNSIGNED  NOT NULL,
  name                VARCHAR(200)  NOT NULL COMMENT 'Product Name เช่น Nike Air Force 1 ''07',
  slug                VARCHAR(220)  NOT NULL,
  model               VARCHAR(100)  NOT NULL COMMENT 'Model / ซีรีส์ ใช้ค้นหาและกรอง เช่น Air Force 1, Samba, 550',
  model_code          VARCHAR(60)   NULL COMMENT 'รหัสรุ่นจากผู้ผลิต (Style code)',
  material            VARCHAR(255)  NULL,
  gender              ENUM('men','women','unisex','kids') NOT NULL DEFAULT 'unisex',
  short_description   VARCHAR(300)  NULL,
  description         TEXT          NULL,
  base_price          DECIMAL(10,2) NOT NULL COMMENT 'Original Price',
  sale_price          DECIMAL(10,2) NULL     COMMENT 'Sale Price (NULL = ไม่ลดราคา)',
  shipping_days_min   TINYINT UNSIGNED NOT NULL DEFAULT 1,
  shipping_days_max   TINYINT UNSIGNED NOT NULL DEFAULT 3,
  status              ENUM('draft','active','archived') NOT NULL DEFAULT 'draft',
  is_featured         TINYINT(1)    NOT NULL DEFAULT 0 COMMENT 'Featured Product — รองเท้าแนะนำบนหน้าแรก',
  is_best_seller      TINYINT(1)    NOT NULL DEFAULT 0 COMMENT 'Best Seller badge ที่ Admin ปักหมุดเอง (นอกเหนือจากการจัดอันดับด้วย sold_count)',
  is_bookable         TINYINT(1)    NOT NULL DEFAULT 1 COMMENT 'อนุญาตให้จอง/นัดรับที่ร้าน',
  released_at         DATE          NULL COMMENT 'วันวางจำหน่าย ใช้จัดลำดับ New Arrivals',
  sold_count          INT UNSIGNED  NOT NULL DEFAULT 0 COMMENT 'cache ยอดขาย อัปเดตเมื่อชำระเงินสำเร็จ',
  view_count          INT UNSIGNED  NOT NULL DEFAULT 0,
  created_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_products_slug (slug),
  KEY idx_products_status_category (status, category_id),
  KEY idx_products_brand_model (brand_id, model),
  KEY idx_products_model (model),
  KEY idx_products_featured (is_featured, status),
  KEY idx_products_best_seller (is_best_seller, status),
  KEY idx_products_sold (sold_count),
  KEY idx_products_released (released_at),
  KEY idx_products_name (name),
  CONSTRAINT fk_products_brand    FOREIGN KEY (brand_id)    REFERENCES brands (id),
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories (id),
  CONSTRAINT chk_products_price    CHECK (base_price >= 0),
  CONSTRAINT chk_products_sale     CHECK (sale_price IS NULL OR (sale_price >= 0 AND sale_price < base_price)),
  CONSTRAINT chk_products_shipping CHECK (shipping_days_max >= shipping_days_min)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- สีของสินค้า (Available Colors) — 1 product : N colors
--   color_family = กลุ่มสีมาตรฐานสำหรับตัวกรอง (ชื่อสีจริงของผู้ผลิตหลากหลายเกินกว่าจะใช้กรองตรง ๆ)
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

-- ตารางไซซ์มาตรฐาน (Size chart อ้างอิง EU/US/UK/CM)
CREATE TABLE sizes (
  id          SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  label       VARCHAR(20)  NOT NULL COMMENT 'ข้อความที่แสดง เช่น EU 42',
  eu_size     DECIMAL(4,1) NOT NULL,
  us_size     DECIMAL(4,1) NULL,
  uk_size     DECIMAL(4,1) NULL,
  cm          DECIMAL(4,1) NULL,
  sort_order  SMALLINT     NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sizes_eu (eu_size)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Product Variants = SKU (สินค้า x สี x ไซซ์) — ระดับที่ใช้เก็บสต็อก, ตะกร้า, คำสั่งซื้อ, การจอง
--   composite FK (color_id, product_id) บังคับให้สีต้องเป็นของสินค้าเดียวกันเสมอ
CREATE TABLE product_variants (
  id          INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  product_id  INT UNSIGNED      NOT NULL,
  color_id    INT UNSIGNED      NOT NULL,
  size_id     SMALLINT UNSIGNED NOT NULL,
  sku         VARCHAR(64)       NOT NULL,
  is_active   TINYINT(1)        NOT NULL DEFAULT 1,
  created_at  DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_variants_sku (sku),
  UNIQUE KEY uq_product_variants_color_size (color_id, size_id),
  KEY idx_product_variants_product (product_id),
  KEY idx_product_variants_size (size_id),
  CONSTRAINT fk_product_variants_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE,
  CONSTRAINT fk_product_variants_color   FOREIGN KEY (color_id, product_id) REFERENCES product_colors (id, product_id) ON DELETE CASCADE,
  CONSTRAINT fk_product_variants_size    FOREIGN KEY (size_id)    REFERENCES sizes (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Inventory (1:1 กับ product_variants)
--   available = quantity_on_hand - quantity_reserved
--   reserved  = จำนวนที่ถูกกันไว้ให้คำสั่งซื้อที่รอชำระ / การจองที่ยังไม่รับสินค้า
CREATE TABLE inventory (
  variant_id           INT UNSIGNED NOT NULL,
  quantity_on_hand     INT UNSIGNED NOT NULL DEFAULT 0,
  quantity_reserved    INT UNSIGNED NOT NULL DEFAULT 0,
  low_stock_threshold  SMALLINT UNSIGNED NOT NULL DEFAULT 3,
  updated_at           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (variant_id),
  CONSTRAINT fk_inventory_variant FOREIGN KEY (variant_id) REFERENCES product_variants (id) ON DELETE CASCADE,
  CONSTRAINT chk_inventory_reserved CHECK (quantity_reserved <= quantity_on_hand)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ประวัติการเคลื่อนไหวสต็อก (Audit trail)
CREATE TABLE inventory_movements (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  variant_id       INT UNSIGNED    NOT NULL,
  movement_type    ENUM('restock','adjustment','reserve','release','sale','return') NOT NULL,
  quantity_change  INT             NOT NULL COMMENT 'บวก = เพิ่ม, ลบ = ลด (ของ on_hand หรือ reserved ตามประเภท)',
  on_hand_after    INT UNSIGNED    NOT NULL,
  reserved_after   INT UNSIGNED    NOT NULL,
  reference_type   ENUM('order','booking','admin','system') NOT NULL,
  reference_id     INT UNSIGNED    NULL,
  note             VARCHAR(255)    NULL,
  created_by       INT UNSIGNED    NULL,
  created_at       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_inventory_movements_ps (variant_id, created_at),
  KEY idx_inventory_movements_ref (reference_type, reference_id),
  CONSTRAINT fk_inventory_movements_ps   FOREIGN KEY (variant_id) REFERENCES product_variants (id) ON DELETE CASCADE,
  CONSTRAINT fk_inventory_movements_user FOREIGN KEY (created_by)      REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- รูปภาพสินค้า (1 product : N images) — color_id ระบุว่าเป็นรูปของสีใด (NULL = ใช้ได้ทุกสี)
CREATE TABLE product_images (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id  INT UNSIGNED NOT NULL,
  color_id    INT UNSIGNED NULL,
  media_id    INT UNSIGNED NOT NULL,
  alt_text    VARCHAR(200) NULL,
  is_primary  TINYINT(1)   NOT NULL DEFAULT 0,
  sort_order  SMALLINT     NOT NULL DEFAULT 0,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_images_media (product_id, media_id),
  KEY idx_product_images_product (product_id, sort_order),
  CONSTRAINT fk_product_images_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE,
  KEY idx_product_images_color (color_id),
  CONSTRAINT fk_product_images_color   FOREIGN KEY (color_id)   REFERENCES product_colors (id) ON DELETE SET NULL,
  CONSTRAINT fk_product_images_media   FOREIGN KEY (media_id)   REFERENCES media_files (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 4) CART & WISHLIST
-- =============================================================================
-- ตะกร้าสินค้าของสมาชิก (ผูกกับ SKU/ไซซ์) — Guest เก็บใน localStorage แล้ว merge ตอน login
CREATE TABLE cart_items (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id          INT UNSIGNED NOT NULL,
  variant_id       INT UNSIGNED NOT NULL,
  quantity         SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_cart_items_user_ps (user_id, variant_id),
  KEY idx_cart_items_ps (variant_id),
  CONSTRAINT fk_cart_items_user FOREIGN KEY (user_id)         REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_cart_items_ps   FOREIGN KEY (variant_id) REFERENCES product_variants (id) ON DELETE CASCADE,
  CONSTRAINT chk_cart_items_qty CHECK (quantity BETWEEN 1 AND 10)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- รายการโปรด (ระดับสินค้า — เลือกไซซ์ตอนย้ายไปตะกร้า)
CREATE TABLE wishlists (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  product_id  INT UNSIGNED NOT NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wishlists_user_product (user_id, product_id),
  KEY idx_wishlists_product (product_id),
  CONSTRAINT fk_wishlists_user    FOREIGN KEY (user_id)    REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_wishlists_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 5) PROMOTIONS & BANNERS  (ฟังก์ชัน 19)
-- =============================================================================
CREATE TABLE promotions (
  id                    INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  name                  VARCHAR(150)  NOT NULL,
  description           TEXT          NULL,
  code                  VARCHAR(40)   NULL COMMENT 'รหัสส่วนลด (เก็บเป็นตัวพิมพ์ใหญ่) — NULL = โปรโมชั่นแสดงผลอย่างเดียว',
  discount_type         ENUM('percent','fixed') NOT NULL,
  discount_value        DECIMAL(10,2) NOT NULL,
  max_discount_amount   DECIMAL(10,2) NULL COMMENT 'เพดานส่วนลดสำหรับแบบเปอร์เซ็นต์',
  min_order_amount      DECIMAL(10,2) NOT NULL DEFAULT 0,
  applies_to            ENUM('all','targets') NOT NULL DEFAULT 'all' COMMENT 'targets = ใช้กับสินค้า/แบรนด์/หมวดใน promotion_targets',
  starts_at             DATETIME      NOT NULL,
  ends_at               DATETIME      NOT NULL,
  usage_limit_total     INT UNSIGNED  NULL COMMENT 'NULL = ไม่จำกัด',
  usage_limit_per_user  INT UNSIGNED  NULL COMMENT 'NULL = ไม่จำกัด',
  used_count            INT UNSIGNED  NOT NULL DEFAULT 0,
  assigned_user_id      INT UNSIGNED  NULL COMMENT 'คูปองส่วนตัว (เช่น ได้จากการแลกรางวัล)',
  banner_media_id       INT UNSIGNED  NULL,
  show_on_homepage      TINYINT(1)    NOT NULL DEFAULT 0,
  is_active             TINYINT(1)    NOT NULL DEFAULT 1,
  created_by            INT UNSIGNED  NULL,
  created_at            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at            DATETIME      NULL COMMENT 'soft delete — โปรที่เคยถูกใช้แล้วห้ามลบจริง',
  PRIMARY KEY (id),
  UNIQUE KEY uq_promotions_code (code),
  KEY idx_promotions_active_period (is_active, starts_at, ends_at),
  KEY idx_promotions_assigned (assigned_user_id),
  CONSTRAINT fk_promotions_assigned_user FOREIGN KEY (assigned_user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_promotions_banner        FOREIGN KEY (banner_media_id)  REFERENCES media_files (id) ON DELETE SET NULL,
  CONSTRAINT fk_promotions_created_by    FOREIGN KEY (created_by)       REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_promotions_value   CHECK (discount_value > 0),
  CONSTRAINT chk_promotions_percent CHECK (discount_type <> 'percent' OR discount_value <= 100),
  CONSTRAINT chk_promotions_period  CHECK (ends_at > starts_at),
  CONSTRAINT chk_promotions_used    CHECK (usage_limit_total IS NULL OR used_count <= usage_limit_total)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- เป้าหมายของโปรโมชั่น — ต้องระบุอย่างใดอย่างหนึ่งเท่านั้น (หมวด / แบรนด์ / สินค้า)
CREATE TABLE promotion_targets (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  promotion_id  INT UNSIGNED NOT NULL,
  category_id   INT UNSIGNED NULL,
  brand_id      INT UNSIGNED NULL,
  product_id    INT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY idx_promotion_targets_promo (promotion_id),
  KEY idx_promotion_targets_category (category_id),
  KEY idx_promotion_targets_brand (brand_id),
  KEY idx_promotion_targets_product (product_id),
  CONSTRAINT fk_promotion_targets_promo    FOREIGN KEY (promotion_id) REFERENCES promotions (id) ON DELETE CASCADE,
  CONSTRAINT fk_promotion_targets_category FOREIGN KEY (category_id)  REFERENCES categories (id),
  CONSTRAINT fk_promotion_targets_brand    FOREIGN KEY (brand_id)     REFERENCES brands (id),
  CONSTRAINT fk_promotion_targets_product  FOREIGN KEY (product_id)   REFERENCES products (id),
  CONSTRAINT chk_promotion_targets_one CHECK (
    (category_id IS NOT NULL) + (brand_id IS NOT NULL) + (product_id IS NOT NULL) = 1
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- แบนเนอร์ประชาสัมพันธ์หน้าแรก
CREATE TABLE banners (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title         VARCHAR(150) NOT NULL,
  subtitle      VARCHAR(255) NULL,
  cta_label     VARCHAR(50)  NULL,
  link_url      VARCHAR(255) NULL COMMENT 'ลิงก์ภายในเว็บเท่านั้น (ตรวจสอบใน backend)',
  media_id      INT UNSIGNED NOT NULL,
  placement     ENUM('hero','promo_strip','category') NOT NULL DEFAULT 'hero',
  promotion_id  INT UNSIGNED NULL,
  sort_order    SMALLINT     NOT NULL DEFAULT 0,
  is_active     TINYINT(1)   NOT NULL DEFAULT 1,
  starts_at     DATETIME     NULL,
  ends_at       DATETIME     NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_banners_placement (placement, is_active, sort_order),
  CONSTRAINT fk_banners_media     FOREIGN KEY (media_id)     REFERENCES media_files (id),
  CONSTRAINT fk_banners_promotion FOREIGN KEY (promotion_id) REFERENCES promotions (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 6) ORDERS & PAYMENTS  (ฟังก์ชัน 7, 9)
-- =============================================================================
CREATE TABLE orders (
  id                     INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  order_number           VARCHAR(20)   NOT NULL COMMENT 'เช่น DX2611150001',
  user_id                INT UNSIGNED  NOT NULL,
  channel                ENUM('online','store_pickup') NOT NULL DEFAULT 'online' COMMENT 'store_pickup = แปลงจากการจอง',
  status                 ENUM('pending_payment','paid','processing','shipped','delivered',
                              'completed','cancelled','refunded') NOT NULL DEFAULT 'pending_payment',
  payment_status         ENUM('unpaid','pending_review','paid','rejected','refunded') NOT NULL DEFAULT 'unpaid',
  subtotal               DECIMAL(10,2) NOT NULL COMMENT 'ผลรวมราคาสินค้า',
  promotion_id           INT UNSIGNED  NULL,
  promotion_code         VARCHAR(40)   NULL COMMENT 'snapshot รหัสที่ใช้',
  promotion_discount     DECIMAL(10,2) NOT NULL DEFAULT 0,
  birthday_discount      DECIMAL(10,2) NOT NULL DEFAULT 0,
  shipping_fee           DECIMAL(10,2) NOT NULL DEFAULT 0,
  total_amount           DECIMAL(10,2) NOT NULL COMMENT 'ยอดสุทธิ = subtotal - ส่วนลด + ค่าส่ง',
  points_earned          INT UNSIGNED  NOT NULL DEFAULT 0,
  -- snapshot ที่อยู่จัดส่ง (คงค่าไว้แม้สมาชิกแก้ไขที่อยู่ภายหลัง)
  ship_recipient_name    VARCHAR(150)  NULL,
  ship_phone             VARCHAR(20)   NULL,
  ship_address           VARCHAR(500)  NULL,
  ship_province          VARCHAR(100)  NULL,
  ship_postal_code       CHAR(5)       NULL,
  shipping_carrier       VARCHAR(50)   NULL,
  tracking_number        VARCHAR(60)   NULL,
  customer_note          VARCHAR(500)  NULL,
  admin_note             VARCHAR(500)  NULL,
  cancel_reason          VARCHAR(255)  NULL,
  payment_due_at         DATETIME      NULL COMMENT 'เกินเวลานี้ยังไม่ชำระ ระบบยกเลิกและคืนสต็อก',
  placed_at              DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  paid_at                DATETIME      NULL,
  shipped_at             DATETIME      NULL,
  delivered_at           DATETIME      NULL,
  cancelled_at           DATETIME      NULL,
  updated_at             DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_orders_number (order_number),
  KEY idx_orders_user (user_id, placed_at),
  KEY idx_orders_status (status, placed_at),
  KEY idx_orders_payment_status (payment_status),
  KEY idx_orders_paid_at (paid_at),
  KEY idx_orders_due (status, payment_due_at),
  CONSTRAINT fk_orders_user      FOREIGN KEY (user_id)      REFERENCES users (id),
  CONSTRAINT fk_orders_promotion FOREIGN KEY (promotion_id) REFERENCES promotions (id) ON DELETE SET NULL,
  CONSTRAINT chk_orders_amounts CHECK (
    subtotal >= 0 AND promotion_discount >= 0 AND birthday_discount >= 0
    AND shipping_fee >= 0 AND total_amount >= 0
  ),
  CONSTRAINT chk_orders_total CHECK (
    total_amount = subtotal - promotion_discount - birthday_discount + shipping_fee
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- รายการสินค้าในคำสั่งซื้อ (เก็บ snapshot ชื่อ/ราคา ณ เวลาที่สั่ง)
CREATE TABLE order_items (
  id               INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  order_id         INT UNSIGNED  NOT NULL,
  variant_id       INT UNSIGNED  NOT NULL,
  product_id       INT UNSIGNED  NOT NULL COMMENT 'denormalized เพื่อรายงานสินค้าขายดี',
  product_name     VARCHAR(200)  NOT NULL,
  brand_name       VARCHAR(100)  NOT NULL,
  color_name       VARCHAR(100)  NOT NULL,
  size_label       VARCHAR(20)   NOT NULL,
  sku              VARCHAR(64)   NOT NULL,
  unit_price       DECIMAL(10,2) NOT NULL,
  quantity         SMALLINT UNSIGNED NOT NULL,
  line_total       DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_order_items_order (order_id),
  KEY idx_order_items_product (product_id),
  KEY idx_order_items_ps (variant_id),
  CONSTRAINT fk_order_items_order   FOREIGN KEY (order_id)        REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_order_items_ps      FOREIGN KEY (variant_id) REFERENCES product_variants (id),
  CONSTRAINT fk_order_items_product FOREIGN KEY (product_id)      REFERENCES products (id),
  CONSTRAINT chk_order_items_qty   CHECK (quantity >= 1),
  CONSTRAINT chk_order_items_total CHECK (line_total = unit_price * quantity)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ไทม์ไลน์สถานะคำสั่งซื้อ
CREATE TABLE order_status_history (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id     INT UNSIGNED NOT NULL,
  from_status  VARCHAR(30)  NULL,
  to_status    VARCHAR(30)  NOT NULL,
  note         VARCHAR(255) NULL,
  changed_by   INT UNSIGNED NULL COMMENT 'NULL = ระบบ',
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_order_status_history_order (order_id, created_at),
  CONSTRAINT fk_osh_order FOREIGN KEY (order_id)   REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_osh_user  FOREIGN KEY (changed_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- บันทึกการใช้โปรโมชั่น (ใช้ตรวจสิทธิ์ต่อผู้ใช้)
CREATE TABLE promotion_usages (
  id               INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  promotion_id     INT UNSIGNED  NOT NULL,
  user_id          INT UNSIGNED  NOT NULL,
  order_id         INT UNSIGNED  NOT NULL,
  discount_amount  DECIMAL(10,2) NOT NULL,
  is_reverted      TINYINT(1)    NOT NULL DEFAULT 0 COMMENT '1 = คำสั่งซื้อถูกยกเลิก คืนสิทธิ์แล้ว',
  used_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_promotion_usages_order (order_id),
  KEY idx_promotion_usages_promo_user (promotion_id, user_id),
  CONSTRAINT fk_promotion_usages_promo FOREIGN KEY (promotion_id) REFERENCES promotions (id),
  CONSTRAINT fk_promotion_usages_user  FOREIGN KEY (user_id)      REFERENCES users (id),
  CONSTRAINT fk_promotion_usages_order FOREIGN KEY (order_id)     REFERENCES orders (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- การชำระเงิน (1 order : N payment attempts) — ระยะแรกเป็น Demo Payment
CREATE TABLE payments (
  id                  INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  order_id            INT UNSIGNED  NOT NULL,
  method              ENUM('bank_transfer','promptpay','card_demo','pay_at_store') NOT NULL,
  amount              DECIMAL(10,2) NOT NULL,
  status              ENUM('pending','submitted','approved','rejected','refunded') NOT NULL DEFAULT 'pending',
  slip_media_id       INT UNSIGNED  NULL COMMENT 'หลักฐานการโอน (private file)',
  transfer_reference  VARCHAR(100)  NULL,
  transferred_at      DATETIME      NULL COMMENT 'เวลาโอนตามที่ลูกค้าแจ้ง',
  is_demo             TINYINT(1)    NOT NULL DEFAULT 1 COMMENT '1 = จำลอง ไม่ใช่ Payment Gateway จริง',
  reviewed_by         INT UNSIGNED  NULL,
  reviewed_at         DATETIME      NULL,
  reject_reason       VARCHAR(255)  NULL,
  created_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_payments_order (order_id),
  KEY idx_payments_status (status, created_at),
  CONSTRAINT fk_payments_order    FOREIGN KEY (order_id)      REFERENCES orders (id),
  CONSTRAINT fk_payments_slip     FOREIGN KEY (slip_media_id) REFERENCES media_files (id),
  CONSTRAINT fk_payments_reviewer FOREIGN KEY (reviewed_by)   REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_payments_amount CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 7) BOOKING — จองสินค้าและนัดรับที่ร้าน  (ฟังก์ชัน 8)
-- =============================================================================
CREATE TABLE bookings (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  booking_number   VARCHAR(20)  NOT NULL COMMENT 'เช่น BK2611150001',
  user_id          INT UNSIGNED NOT NULL,
  variant_id       INT UNSIGNED NOT NULL,
  quantity         TINYINT UNSIGNED NOT NULL DEFAULT 1,
  unit_price       DECIMAL(10,2) NOT NULL COMMENT 'ราคา ณ วันที่จอง',
  pickup_date      DATE         NOT NULL,
  pickup_time      TIME         NOT NULL COMMENT 'เวลาเริ่มของช่วงนัดรับ',
  status           ENUM('pending','confirmed','ready','completed','cancelled','expired','no_show')
                   NOT NULL DEFAULT 'pending',
  customer_note    VARCHAR(500) NULL,
  admin_note       VARCHAR(500) NULL,
  cancel_reason    VARCHAR(255) NULL,
  order_id         INT UNSIGNED NULL COMMENT 'คำสั่งซื้อที่สร้างเมื่อมารับสินค้า (completed)',
  handled_by       INT UNSIGNED NULL,
  confirmed_at     DATETIME     NULL,
  completed_at     DATETIME     NULL,
  cancelled_at     DATETIME     NULL,
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_bookings_number (booking_number),
  KEY idx_bookings_user (user_id, created_at),
  KEY idx_bookings_pickup (pickup_date, pickup_time, status),
  KEY idx_bookings_status (status),
  CONSTRAINT fk_bookings_user    FOREIGN KEY (user_id)         REFERENCES users (id),
  CONSTRAINT fk_bookings_ps      FOREIGN KEY (variant_id) REFERENCES product_variants (id),
  CONSTRAINT fk_bookings_order   FOREIGN KEY (order_id)        REFERENCES orders (id) ON DELETE SET NULL,
  CONSTRAINT fk_bookings_handler FOREIGN KEY (handled_by)      REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_bookings_qty CHECK (quantity BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 8) LOYALTY / BIRTHDAY / REWARDS  (ฟังก์ชัน 10, 11, 12)
-- =============================================================================
-- เงื่อนไขการสะสมคะแนน (Admin ตั้งค่า, ใช้ rule ที่ active และอยู่ในช่วงเวลา)
CREATE TABLE loyalty_rules (
  id                  INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  name                VARCHAR(100)  NOT NULL,
  amount_per_point    DECIMAL(10,2) NOT NULL COMMENT 'ยอดซื้อกี่บาทได้ 1 คะแนน',
  multiplier          DECIMAL(4,2)  NOT NULL DEFAULT 1.00 COMMENT 'ตัวคูณคะแนน (แคมเปญพิเศษ)',
  min_order_amount    DECIMAL(10,2) NOT NULL DEFAULT 0,
  points_expiry_days  SMALLINT UNSIGNED NULL COMMENT 'NULL = ไม่หมดอายุ',
  is_active           TINYINT(1)    NOT NULL DEFAULT 1,
  starts_at           DATETIME      NULL,
  ends_at             DATETIME      NULL,
  created_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT chk_loyalty_rules_amount CHECK (amount_per_point > 0),
  CONSTRAINT chk_loyalty_rules_mult   CHECK (multiplier > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- บัญชีคะแนนสะสม (1:1 กับ users)
CREATE TABLE loyalty_accounts (
  user_id           INT UNSIGNED NOT NULL,
  points_balance    INT UNSIGNED NOT NULL DEFAULT 0,
  lifetime_earned   INT UNSIGNED NOT NULL DEFAULT 0,
  lifetime_redeemed INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_loyalty_accounts_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- สมุดบัญชีคะแนน (Ledger) — ทุกการเปลี่ยนแปลงคะแนนต้องมี record
CREATE TABLE point_transactions (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id         INT UNSIGNED    NOT NULL,
  type            ENUM('earn','redeem','birthday_bonus','adjust','expire','reversal') NOT NULL,
  points          INT             NOT NULL COMMENT 'บวก = ได้รับ, ลบ = ใช้/หัก',
  balance_after   INT UNSIGNED    NOT NULL,
  reference_type  ENUM('order','reward_redemption','birthday_claim','admin','system') NOT NULL,
  reference_id    INT UNSIGNED    NULL,
  description     VARCHAR(255)    NOT NULL,
  expires_at      DATETIME        NULL,
  created_by      INT UNSIGNED    NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_point_transactions_user (user_id, created_at),
  KEY idx_point_transactions_ref (reference_type, reference_id),
  CONSTRAINT fk_point_transactions_user    FOREIGN KEY (user_id)    REFERENCES users (id),
  CONSTRAINT fk_point_transactions_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_point_transactions_nonzero CHECK (points <> 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ของรางวัลสำหรับแลกคะแนน
CREATE TABLE rewards (
  id                     INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  name                   VARCHAR(150)  NOT NULL,
  description            TEXT          NULL,
  reward_type            ENUM('item','coupon') NOT NULL COMMENT 'item = ของจริง, coupon = สร้างคูปองส่วนลดส่วนตัว',
  points_required        INT UNSIGNED  NOT NULL,
  coupon_discount_type   ENUM('percent','fixed') NULL,
  coupon_discount_value  DECIMAL(10,2) NULL,
  coupon_valid_days      SMALLINT UNSIGNED NULL,
  coupon_min_order       DECIMAL(10,2) NULL,
  stock_quantity         INT UNSIGNED  NULL COMMENT 'NULL = ไม่จำกัด',
  per_user_limit         INT UNSIGNED  NULL COMMENT 'NULL = ไม่จำกัด',
  image_media_id         INT UNSIGNED  NULL,
  is_active              TINYINT(1)    NOT NULL DEFAULT 1,
  starts_at              DATETIME      NULL,
  ends_at                DATETIME      NULL,
  sort_order             SMALLINT      NOT NULL DEFAULT 0,
  created_at             DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_rewards_active (is_active, sort_order),
  CONSTRAINT fk_rewards_image FOREIGN KEY (image_media_id) REFERENCES media_files (id) ON DELETE SET NULL,
  CONSTRAINT chk_rewards_points CHECK (points_required > 0),
  CONSTRAINT chk_rewards_coupon CHECK (
    reward_type = 'item'
    OR (coupon_discount_type IS NOT NULL AND coupon_discount_value > 0 AND coupon_valid_days > 0)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ประวัติการแลกของรางวัล
CREATE TABLE reward_redemptions (
  id                 INT UNSIGNED NOT NULL AUTO_INCREMENT,
  redemption_code    VARCHAR(20)  NOT NULL,
  user_id            INT UNSIGNED NOT NULL,
  reward_id          INT UNSIGNED NOT NULL,
  points_spent       INT UNSIGNED NOT NULL,
  status             ENUM('pending','approved','fulfilled','cancelled') NOT NULL DEFAULT 'pending',
  promotion_id       INT UNSIGNED NULL COMMENT 'คูปองที่สร้างให้ (reward_type = coupon)',
  handled_by         INT UNSIGNED NULL,
  note               VARCHAR(255) NULL,
  fulfilled_at       DATETIME     NULL,
  cancelled_at       DATETIME     NULL,
  created_at         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reward_redemptions_code (redemption_code),
  KEY idx_reward_redemptions_user (user_id, created_at),
  KEY idx_reward_redemptions_reward (reward_id),
  CONSTRAINT fk_reward_redemptions_user      FOREIGN KEY (user_id)      REFERENCES users (id),
  CONSTRAINT fk_reward_redemptions_reward    FOREIGN KEY (reward_id)    REFERENCES rewards (id),
  CONSTRAINT fk_reward_redemptions_promotion FOREIGN KEY (promotion_id) REFERENCES promotions (id) ON DELETE SET NULL,
  CONSTRAINT fk_reward_redemptions_handler   FOREIGN KEY (handled_by)   REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- เงื่อนไขสิทธิพิเศษวันเกิด
CREATE TABLE birthday_privileges (
  id                   INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  name                 VARCHAR(150)  NOT NULL,
  description          VARCHAR(500)  NULL,
  valid_scope          ENUM('birth_day','birth_week','birth_month') NOT NULL DEFAULT 'birth_month',
  discount_type        ENUM('percent','fixed') NULL COMMENT 'NULL = ไม่มีส่วนลด (ให้คะแนนอย่างเดียว)',
  discount_value       DECIMAL(10,2) NULL,
  max_discount_amount  DECIMAL(10,2) NULL,
  min_order_amount     DECIMAL(10,2) NOT NULL DEFAULT 0,
  bonus_points         INT UNSIGNED  NOT NULL DEFAULT 0,
  stackable_with_promo TINYINT(1)    NOT NULL DEFAULT 0 COMMENT '0 = ใช้ร่วมกับรหัสส่วนลดไม่ได้',
  is_active            TINYINT(1)    NOT NULL DEFAULT 1,
  created_at           DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT chk_birthday_privileges_benefit CHECK (
    (discount_type IS NOT NULL AND discount_value > 0) OR bonus_points > 0
  ),
  CONSTRAINT chk_birthday_privileges_percent CHECK (discount_type IS NULL OR discount_type <> 'percent' OR discount_value <= 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- การใช้สิทธิ์วันเกิด — UNIQUE ต่อปี ป้องกันการใช้สิทธิ์ซ้ำ
CREATE TABLE birthday_claims (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       INT UNSIGNED NOT NULL,
  privilege_id  INT UNSIGNED NOT NULL,
  claim_year    SMALLINT UNSIGNED NOT NULL,
  benefit_type  ENUM('discount','bonus_points') NOT NULL,
  order_id      INT UNSIGNED NULL,
  amount        DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT 'ส่วนลด (บาท) หรือ คะแนนที่ได้',
  claimed_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_birthday_claims_once (user_id, privilege_id, claim_year, benefit_type),
  KEY idx_birthday_claims_order (order_id),
  CONSTRAINT fk_birthday_claims_user      FOREIGN KEY (user_id)      REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_birthday_claims_privilege FOREIGN KEY (privilege_id) REFERENCES birthday_privileges (id),
  CONSTRAINT fk_birthday_claims_order     FOREIGN KEY (order_id)     REFERENCES orders (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 9) CONTACT & INQUIRY  (ฟังก์ชัน 13, 20)
-- =============================================================================
CREATE TABLE contacts (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  ticket_number VARCHAR(20) NOT NULL,
  user_id      INT UNSIGNED NULL COMMENT 'NULL = ส่งโดย Guest',
  name         VARCHAR(150) NOT NULL,
  email        VARCHAR(191) NOT NULL,
  phone        VARCHAR(20)  NULL,
  topic        ENUM('general','product','order','booking','payment','partnership','other') NOT NULL DEFAULT 'general',
  subject      VARCHAR(200) NOT NULL,
  message      TEXT         NOT NULL,
  status       ENUM('new','in_progress','replied','closed') NOT NULL DEFAULT 'new',
  admin_reply  TEXT         NULL,
  replied_by   INT UNSIGNED NULL,
  replied_at   DATETIME     NULL,
  ip_address   VARCHAR(45)  NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_contacts_ticket (ticket_number),
  KEY idx_contacts_status (status, created_at),
  KEY idx_contacts_user (user_id),
  CONSTRAINT fk_contacts_user    FOREIGN KEY (user_id)    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_contacts_replier FOREIGN KEY (replied_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- แชทกับร้าน (Phase 13 Live Chat) — ลูกค้า 1 คน = 1 ห้อง (สมาชิกผูก user_id · Guest ผูก hash ของ token ใน cookie dx_chat)
-- สถานะ: unanswered (รอร้านตอบ) → active (ร้านตอบแล้ว) → closed (ปิดเรื่อง) · ลูกค้าพิมพ์หลังปิด = unanswered อีกครั้ง
-- อ่านแล้ว: เก็บ id ข้อความล่าสุดที่แต่ละฝั่งอ่าน · จำนวนยังไม่อ่านคิดจากข้อความที่ id มากกว่านั้น
CREATE TABLE chat_conversations (
  id                    INT UNSIGNED    NOT NULL AUTO_INCREMENT,
  user_id               INT UNSIGNED    NULL COMMENT 'NULL = Guest',
  guest_name            VARCHAR(150)    NULL,
  guest_email           VARCHAR(191)    NULL,
  guest_token_hash      CHAR(64)        NULL COMMENT 'SHA-256 ของ token ใน cookie dx_chat (ไม่เก็บ token จริง)',
  status                ENUM('unanswered','active','closed') NOT NULL DEFAULT 'unanswered',
  customer_last_read_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
  admin_last_read_id    BIGINT UNSIGNED NOT NULL DEFAULT 0,
  last_message_at       DATETIME        NULL,
  closed_by             INT UNSIGNED    NULL,
  closed_at             DATETIME        NULL,
  ip_address            VARCHAR(45)     NULL,
  created_at            DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_chat_conv_user (user_id),
  UNIQUE KEY uq_chat_conv_guest (guest_token_hash),
  KEY idx_chat_conv_status (status, last_message_at),
  CONSTRAINT fk_chat_conv_user   FOREIGN KEY (user_id)   REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_conv_closer FOREIGN KEY (closed_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE chat_messages (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  conversation_id  INT UNSIGNED    NOT NULL,
  sender_type      ENUM('customer','admin') NOT NULL,
  sender_id        INT UNSIGNED    NULL COMMENT 'ผู้ดูแลที่ตอบ (ฝั่งลูกค้าเห็นเป็น DEXSIN Support)',
  body             VARCHAR(1000)   NOT NULL,
  client_msg_id    VARCHAR(36)     NULL COMMENT 'กันข้อความซ้ำเมื่อส่งซ้ำตอนเน็ตหลุด',
  created_at       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_chat_msg_client (conversation_id, client_msg_id),
  KEY idx_chat_msg_conv (conversation_id, id),
  CONSTRAINT fk_chat_msg_conv   FOREIGN KEY (conversation_id) REFERENCES chat_conversations (id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_msg_sender FOREIGN KEY (sender_id)       REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ผู้ดูแลออนไลน์ = เปิดหน้า Live Chat ภายใน 60 วินาทีล่าสุด (ใช้ได้ทั้งเครื่องที่รันค้างและ Vercel)
CREATE TABLE chat_admin_presence (
  admin_id      INT UNSIGNED NOT NULL,
  last_seen_at  DATETIME     NOT NULL,
  PRIMARY KEY (admin_id),
  CONSTRAINT fk_chat_presence_admin FOREIGN KEY (admin_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 10) SITE CONTENT & SETTINGS  (About Us / Contact Us / ค่าระบบ)
-- =============================================================================
-- ค่าตั้งค่าร้าน (key-value) เช่น ที่อยู่, เบอร์โทร, ค่าส่ง, เวลาเปิดร้าน
CREATE TABLE store_settings (
  setting_key    VARCHAR(80)  NOT NULL,
  setting_value  TEXT         NULL,
  value_type     ENUM('string','number','boolean','json') NOT NULL DEFAULT 'string',
  group_name     VARCHAR(40)  NOT NULL DEFAULT 'general',
  is_public      TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '1 = ส่งให้ frontend ได้',
  description    VARCHAR(255) NULL,
  updated_by     INT UNSIGNED NULL,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (setting_key),
  KEY idx_store_settings_group (group_name),
  CONSTRAINT fk_store_settings_user FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ทีมงาน (About Us)
CREATE TABLE team_members (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name            VARCHAR(150) NOT NULL,
  role_title      VARCHAR(100) NOT NULL,
  bio             VARCHAR(500) NULL,
  photo_media_id  INT UNSIGNED NULL,
  sort_order      SMALLINT     NOT NULL DEFAULT 0,
  is_active       TINYINT(1)   NOT NULL DEFAULT 1,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_team_members_photo FOREIGN KEY (photo_media_id) REFERENCES media_files (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- เนื้อหาหน้าเว็บที่ Admin แก้ไขได้ (About: ประวัติ, จุดเด่น, ที่มา, แนวคิด, แกลเลอรี)
CREATE TABLE page_sections (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  page         ENUM('about','contact','home') NOT NULL,
  section_key  VARCHAR(60)  NOT NULL,
  title        VARCHAR(200) NULL,
  body         TEXT         NULL,
  media_id     INT UNSIGNED NULL,
  sort_order   SMALLINT     NOT NULL DEFAULT 0,
  is_active    TINYINT(1)   NOT NULL DEFAULT 1,
  updated_by   INT UNSIGNED NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_page_sections_page (page, section_key, sort_order),
  CONSTRAINT fk_page_sections_media FOREIGN KEY (media_id)   REFERENCES media_files (id) ON DELETE SET NULL,
  CONSTRAINT fk_page_sections_user  FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- บันทึกการกระทำของ Admin (Security audit)
CREATE TABLE admin_activity_logs (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  admin_id     INT UNSIGNED NULL,
  action       VARCHAR(60)  NOT NULL COMMENT 'เช่น product.update, payment.approve',
  entity_type  VARCHAR(40)  NOT NULL,
  entity_id    INT UNSIGNED NULL,
  details      TEXT         NULL COMMENT 'JSON string',
  ip_address   VARCHAR(45)  NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_admin_activity_admin (admin_id, created_at),
  KEY idx_admin_activity_entity (entity_type, entity_id),
  CONSTRAINT fk_admin_activity_admin FOREIGN KEY (admin_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ประวัติการ migrate โครงสร้างฐานข้อมูล (จัดการโดย scripts/migrate.js)
CREATE TABLE schema_migrations (
  version     VARCHAR(50)  NOT NULL,
  name        VARCHAR(150) NOT NULL,
  checksum    CHAR(64)     NULL COMMENT 'SHA-256 ของไฟล์ .up.sql',
  applied_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 11) VIEWS — ใช้ใน API แคตตาล็อกและรายงาน
-- =============================================================================

-- สต็อกรวมต่อสินค้า (นับเฉพาะ variant และสีที่เปิดขาย)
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

-- สต็อกราย SKU (สี x ไซซ์) พร้อมข้อมูลแสดงผล — ใช้ในหน้าสินค้า, ตัวกรองไซซ์/สี, Admin สต็อก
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

-- แคตตาล็อกพร้อมข้อมูลที่หน้าร้านต้องใช้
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

-- ยอดขายรายวัน (นับเฉพาะคำสั่งซื้อที่ชำระเงินแล้ว)
CREATE VIEW v_sales_daily AS
SELECT
  DATE(o.paid_at)               AS sale_date,
  COUNT(*)                      AS order_count,
  SUM(o.subtotal)               AS gross_sales,
  SUM(o.promotion_discount + o.birthday_discount) AS total_discount,
  SUM(o.shipping_fee)           AS shipping_income,
  SUM(o.total_amount)           AS net_revenue
FROM orders o
WHERE o.payment_status = 'paid'
  AND o.paid_at IS NOT NULL
GROUP BY DATE(o.paid_at);

-- schema นี้รวมโครงสร้างของ migration 001 และ 003 แล้ว (checksum NULL = มาจากการติดตั้งใหม่)
INSERT INTO schema_migrations (version, name, checksum) VALUES
('001', 'color_variants', NULL),
('003', 'live_chat', NULL);

-- =============================================================================
-- END OF SCHEMA
-- =============================================================================


-- #############################################################################
-- ##  seed.sql
-- #############################################################################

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


-- #############################################################################
-- ##  demo.sql
-- #############################################################################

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
