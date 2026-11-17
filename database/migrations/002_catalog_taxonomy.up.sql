-- =============================================================================
--  Migration 002 — catalog_taxonomy  (UP)  — Data migration
--  File : database/migrations/002_catalog_taxonomy.up.sql
--
--  เพิ่มแบรนด์และหมวดหมู่ตาม PROJECT CONTEXT UPDATE ให้ฐานข้อมูลเดิม
--    • แบรนด์: Timberland
--    • หมวด  : Sportstyle Sneakers, Streetwear Sneakers, Boots & Outdoor Shoes
--  ไม่แก้ไข / ไม่ลบ / ไม่ย้ายหมวดของสินค้าเดิม (การจัดหมวดสินค้าเดิมเป็นการตัดสินใจของร้าน)
--  บันทึกเฉพาะ record ที่ migration นี้สร้างจริงไว้ใน _mig002_created เพื่อให้ rollback ลบได้ถูกตัว
--
-- @require-table brands
-- @require-table categories
-- =============================================================================

CREATE TABLE IF NOT EXISTS _mig002_created (
  entity  VARCHAR(20)  NOT NULL,
  slug    VARCHAR(120) NOT NULL,
  PRIMARY KEY (entity, slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- บันทึกก่อนว่าตัวไหนยังไม่มี (จะถูกสร้างโดย migration นี้)
INSERT INTO _mig002_created (entity, slug)
SELECT 'brand', 'timberland' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM brands WHERE slug = 'timberland' OR name = 'Timberland');

INSERT INTO _mig002_created (entity, slug)
SELECT 'category', 'sportstyle' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE slug = 'sportstyle');

INSERT INTO _mig002_created (entity, slug)
SELECT 'category', 'streetwear' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE slug = 'streetwear');

INSERT INTO _mig002_created (entity, slug)
SELECT 'category', 'boots-outdoor' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE slug = 'boots-outdoor');

-- สร้างจริง
INSERT INTO brands (name, slug, description, sort_order)
SELECT 'Timberland', 'timberland', NULL, 9 FROM DUAL
WHERE EXISTS (SELECT 1 FROM _mig002_created WHERE entity = 'brand' AND slug = 'timberland');

INSERT INTO categories (parent_id, name, slug, description, sort_order)
SELECT NULL, 'Sportstyle Sneakers', 'sportstyle', 'รุ่นที่ได้แรงบันดาลใจจากกีฬา ปรับมาเพื่อแฟชั่น', 4 FROM DUAL
WHERE EXISTS (SELECT 1 FROM _mig002_created WHERE entity = 'category' AND slug = 'sportstyle');

INSERT INTO categories (parent_id, name, slug, description, sort_order)
SELECT NULL, 'Streetwear Sneakers', 'streetwear', 'รองเท้าสายสตรีท สเก็ต และวัฒนธรรมเมือง', 5 FROM DUAL
WHERE EXISTS (SELECT 1 FROM _mig002_created WHERE entity = 'category' AND slug = 'streetwear');

INSERT INTO categories (parent_id, name, slug, description, sort_order)
SELECT NULL, 'Boots & Outdoor Shoes', 'boots-outdoor', 'บูทและรองเท้าสำหรับกิจกรรมกลางแจ้ง', 6 FROM DUAL
WHERE EXISTS (SELECT 1 FROM _mig002_created WHERE entity = 'category' AND slug = 'boots-outdoor');
