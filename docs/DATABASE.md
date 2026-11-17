# DEXSIN SNEAKER — Database Design (Schema v2)

> ไฟล์: `docs/DATABASE.md` · โครงสร้างจริงอยู่ที่ `database/schema.sql`
> รองรับ **MySQL 8.0.16+** และ **MariaDB 10.4+ (XAMPP)** · InnoDB · utf8mb4_unicode_ci · strict mode

## 1. สรุปตัวเลข

| รายการ | จำนวน |
|---|---|
| ตาราง (Base tables) | **37** |
| วิว (Views) | **4** — `v_product_stock`, `v_variant_stock`, `v_product_catalog`, `v_sales_daily` |
| Primary Keys | 37 |
| Foreign Keys | **67** (composite 1: `product_variants (color_id, product_id) → product_colors (id, product_id)`) |
| UNIQUE constraints | **22** |
| CHECK constraints | **24** |
| Indexes ทั้งหมด (รวม PK และ index อัตโนมัติของ FK 30 ตัว) | 147 |
| คอลัมน์ ENUM | 30 |

ER Diagram: `docs/er-diagram.mmd` (ทั้งระบบ 37 ตาราง สร้างอัตโนมัติจาก schema) และ `docs/er-diagram-core.svg` (แกนสินค้า–สี–ไซซ์–สต็อก–คำสั่งซื้อ)

## 2. ตารางทั้งหมด

| กลุ่ม | ตาราง |
|---|---|
| ผู้ใช้ & ยืนยันตัวตน | `users`, `password_resets`, `addresses` |
| รูปภาพ | `media_files` (ทะเบียนไฟล์อัปโหลดทุกไฟล์) |
| แคตตาล็อก | `brands`, `categories`, `products`, `product_colors`, `sizes`, `product_variants`, `product_images` |
| สต็อก | `inventory` (1:1 กับ variant), `inventory_movements` (audit trail) |
| ตะกร้า & รายการโปรด | `cart_items` (อ้างอิง variant), `wishlists` (อ้างอิง product) |
| โปรโมชั่น | `promotions`, `promotion_targets`, `promotion_usages`, `banners` |
| คำสั่งซื้อ & ชำระเงิน | `orders`, `order_items` (อ้างอิง variant + snapshot), `order_status_history`, `payments` |
| จอง/นัดรับ | `bookings` (อ้างอิง variant) |
| สมาชิก | `loyalty_rules`, `loyalty_accounts`, `point_transactions`, `rewards`, `reward_redemptions`, `birthday_privileges`, `birthday_claims` |
| ติดต่อ & เนื้อหา | `contacts`, `store_settings`, `team_members`, `page_sections` |
| ระบบ | `admin_activity_logs`, `schema_migrations` |

## 3. โมเดลสินค้า: Product → Color → Variant (SKU) → Inventory

```
products (1 รุ่น เช่น Nike Air Force 1 '07, model = "Air Force 1")
 └─ product_colors (Available Colors: White, Black …  + color_family สำหรับตัวกรอง)
     └─ product_variants  = สี × ไซซ์ = 1 SKU   ← cart_items / order_items / bookings อ้างอิงที่นี่
         └─ inventory (on_hand, reserved)        ← สต็อกแยกตามสีและไซซ์ 100%
product_images.color_id → รูปของสีนั้น (NULL = ใช้ได้ทุกสี)
```

กฎที่ฐานข้อมูลบังคับเอง (ไม่ต้องพึ่งโค้ด):

| กฎ | บังคับด้วย |
|---|---|
| SKU ไม่ซ้ำทั้งระบบ | `UNIQUE uq_product_variants_sku` |
| 1 สี + 1 ไซซ์ = 1 SKU เท่านั้น | `UNIQUE uq_product_variants_color_size (color_id, size_id)` |
| สีของ variant ต้องเป็นของสินค้าเดียวกัน | composite FK `fk_product_variants_color (color_id, product_id)` |
| รหัสสีไม่ซ้ำในสินค้าเดียวกัน | `UNIQUE uq_product_colors_code (product_id, color_code)` |
| 1 variant มีสต็อกได้ 1 แถว | `inventory.variant_id` เป็น PK |
| กันสต็อกเกินของที่มีไม่ได้ | `CHECK chk_inventory_reserved (quantity_reserved <= quantity_on_hand)` + `UNSIGNED` |
| ลบสี/สินค้าที่เคยขายแล้วไม่ได้ | FK `order_items → product_variants` (RESTRICT) |
| ลบสีที่ไม่เคยขาย → variant + สต็อกหายตาม | `ON DELETE CASCADE` |

รูปแบบ SKU ของข้อมูลตัวอย่าง: `DX-<product 4 หลัก>-<color_code>-<EU×10>` เช่น `DX-0001-WHT-420`
(SKU ที่ migrate มาจาก v1 คงค่าเดิม เช่น `DX-0001-420` — ไม่เปลี่ยนเพื่อไม่ให้ป้ายสินค้า/บันทึกเดิมเสีย)

## 4. สัญญาการตัดสต็อก (Service Layer ใน Phase 7 ต้องทำตาม)

ทุกการเปลี่ยนสต็อกต้องอยู่ใน `withTransaction()` (`server/config/database.js`) และบันทึก `inventory_movements` ใน transaction เดียวกัน

| เหตุการณ์ | SQL (atomic — ใช้ affectedRows ตรวจผล) |
|---|---|
| สร้างคำสั่งซื้อ / จอง → **กันสต็อก** | `UPDATE inventory SET quantity_reserved = quantity_reserved + ? WHERE variant_id = ? AND quantity_on_hand - quantity_reserved >= ?` |
| อนุมัติชำระเงิน → **ตัดสต็อกจริง** | `UPDATE inventory SET quantity_on_hand = quantity_on_hand - ?, quantity_reserved = quantity_reserved - ? WHERE variant_id = ? AND quantity_reserved >= ? AND quantity_on_hand >= ?` |
| ยกเลิก / หมดเวลาชำระ → **คืนสต็อกที่กัน** | `UPDATE inventory SET quantity_reserved = quantity_reserved - ? WHERE variant_id = ? AND quantity_reserved >= ?` |

- `affectedRows = 0` → สต็อกไม่พอ → `ROLLBACK` ทั้งคำสั่งซื้อ (ไม่มีการขายบางส่วน)
- คำสั่งซื้อหลายรายการ: เรียง `variant_id` จากน้อยไปมากก่อน UPDATE เพื่อลดโอกาส deadlock (`withTransaction` retry deadlock ให้ 2 ครั้ง)
- ห้ามเขียนแบบ "SELECT แล้วค่อย UPDATE" โดยไม่มี `FOR UPDATE` — ถ้าเผลอเขียนผิด CHECK constraint จะปฏิเสธการขายเกินเป็นชั้นสุดท้าย
- พิสูจน์บน MySQL จริงด้วย `npm run test:stock-race` (ลูกค้า 25 คนแย่งของ 3 คู่)

## 5. Migration (อัปเกรดฐานข้อมูลเดิมโดยรักษาข้อมูล)

| ไฟล์ | หน้าที่ |
|---|---|
| `database/migrations/001_color_variants.up.sql` | v1 → v2: สร้าง `product_colors`, ย้ายสีเดิมเป็นสีแรก, `product_sizes` → `product_variants` (+`color_id`), `product_size_id` → `variant_id` ใน 5 ตาราง (ค่า id เดิมคงเดิม), เพิ่ม `model` / `is_best_seller`, `product_images.color_id`, view ใหม่, ตารางสำรอง `_bak001_*` |
| `database/migrations/001_color_variants.down.sql` | ย้อนกลับ v1 พร้อม **guard** |
| `database/migrations/002_catalog_taxonomy.up.sql` | เพิ่ม Timberland + หมวด Sportstyle / Streetwear / Boots & Outdoor (ไม่ย้ายหมวดสินค้าเดิม) |
| `database/migrations/002_catalog_taxonomy.down.sql` | ลบเฉพาะที่ 002 สร้าง พร้อม guard |

```bash
npm run db:migrate:status          # ดูสถานะ
npm run db:migrate -- --backup     # สำรองด้วย mysqldump แล้ว migrate (แนะนำ)
npm run db:migrate:down -- 002     # ย้อนทีละขั้น (002 ก่อน แล้วค่อย 001)
```

**Guard ของ rollback 001** — หยุดก่อนแก้โครงสร้างใด ๆ ถ้า: สีที่ 2 ขึ้นไปถูกใช้ในคำสั่งซื้อ/การจอง/ตะกร้า, สีที่ 2 ยังมีสต็อก, หรือมีสินค้าที่ไม่มีสี (เพราะ v1 เก็บได้แค่ 1 สีต่อสินค้า)
ข้อมูลที่หายเมื่อ rollback 001: `model`, `is_best_seller`, `product_images.color_id`, สีรองที่ไม่ถูกใช้งาน

**ข้อจำกัดของ MySQL:** DDL เป็น auto-commit จึงย้อนอัตโนมัติไม่ได้ถ้าล้มกลางทาง → runner ตรวจเงื่อนไข (`@require-table` / `@forbid-table`) ก่อนเริ่ม, แนะนำ `--backup`, และบอกว่าคำสั่งที่เท่าไรล้ม เพื่อกู้จาก backup

## 6. การทดสอบ

| คำสั่ง | ต้องมี MySQL | ตรวจอะไร |
|---|---|---|
| `npm run test:schema` | ไม่ | 132 checks: ติดตั้งใหม่, migrate v1→v2 บนข้อมูลจริง, rollback กลับ v1 ทุกแถว, guard, integrity, negative tests |
| `npm test` | ไม่ | unit tests 40 ข้อ (ENUM ตรงกับ constants, SQL splitter, validator, password, file type) |
| `npm run db:check` | ใช่ | ตาราง/วิว/FK/UNIQUE/CHECK ครบตามชื่อใน schema.sql, InnoDB, utf8mb4, schema version, integrity 14 ข้อ |
| `npm run test:stock-race` | ใช่ | race condition ด้วย connection จริง 25 ตัว (pattern A, B และชั้นป้องกัน C) |

`test:schema` ใช้ SQLite จำลอง: บังคับ FK/CHECK/UNIQUE ได้จริง แต่ไม่บังคับ `UNSIGNED` และไม่จำลอง lock ของ InnoDB จึงต้องรัน `db:check` และ `test:stock-race` บน MySQL จริงเสริมเสมอ

## 7. ข้อมูลตัวอย่าง (ไม่ใช่ข้อมูลจริงของร้าน)

`seed.sql`: 9 แบรนด์, 6 หมวด, 13 สินค้า, 20 สี, 272 SKU, ราคาและสต็อกเป็นตัวอย่าง, ไม่มีรูปสินค้าหรือโลโก้ (ต้องอัปโหลดภาพจริงผ่าน Admin)
`demo.sql` (ไม่บังคับ): คำสั่งซื้อ 3, การจอง 1, คะแนน, ข้อความติดต่อ — ยอดเงิน/คะแนน/สต็อกสอดคล้องกันทุกจุด
ที่อยู่ เบอร์โทร บัญชีธนาคาร ประวัติร้าน ทีมงาน = placeholder รอข้อมูลจริง
