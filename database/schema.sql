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
