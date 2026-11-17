-- =============================================================================
--  Migration 002 — catalog_taxonomy  (DOWN / ROLLBACK)
--  File : database/migrations/002_catalog_taxonomy.down.sql
--
--  ลบเฉพาะแบรนด์/หมวดที่ migration 002 สร้างขึ้น (ตาม _mig002_created)
--  GUARD: หยุดทันทีถ้ามีสินค้าหรือโปรโมชั่นอ้างอิงแบรนด์/หมวดเหล่านั้นแล้ว
--
-- @require-table _mig002_created
-- =============================================================================

DROP TEMPORARY TABLE IF EXISTS _mig002_guard;
CREATE TEMPORARY TABLE _mig002_guard (
  reason VARCHAR(120) NOT NULL,
  ok     TINYINT      NOT NULL,
  CONSTRAINT chk_mig002_guard CHECK (ok = 1)
) ENGINE=InnoDB;

INSERT INTO _mig002_guard (reason, ok)
SELECT 'ROLLBACK BLOCKED: brand created by 002 is used by products/promotions',
       CASE WHEN COUNT(*) = 0 THEN 1 ELSE 0 END
FROM brands b
WHERE b.slug IN (SELECT slug FROM _mig002_created WHERE entity = 'brand')
  AND (   EXISTS (SELECT 1 FROM products p WHERE p.brand_id = b.id)
       OR EXISTS (SELECT 1 FROM promotion_targets t WHERE t.brand_id = b.id));

INSERT INTO _mig002_guard (reason, ok)
SELECT 'ROLLBACK BLOCKED: category created by 002 is used by products/promotions/sub-categories',
       CASE WHEN COUNT(*) = 0 THEN 1 ELSE 0 END
FROM categories c
WHERE c.slug IN (SELECT slug FROM _mig002_created WHERE entity = 'category')
  AND (   EXISTS (SELECT 1 FROM products p WHERE p.category_id = c.id)
       OR EXISTS (SELECT 1 FROM promotion_targets t WHERE t.category_id = c.id)
       OR EXISTS (SELECT 1 FROM categories child WHERE child.parent_id = c.id));

DROP TEMPORARY TABLE IF EXISTS _mig002_guard;

DELETE FROM brands
WHERE slug IN (SELECT slug FROM _mig002_created WHERE entity = 'brand');

DELETE FROM categories
WHERE slug IN (SELECT slug FROM _mig002_created WHERE entity = 'category');

DROP TABLE _mig002_created;
