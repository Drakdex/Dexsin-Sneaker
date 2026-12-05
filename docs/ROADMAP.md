# DEXSIN SNEAKER — Development Roadmap

อัปเดต: 5 ธ.ค. 2026 · เวอร์ชัน **0.8.0** · ย้ายจาก Claude (เว็บ) มาพัฒนาต่อด้วย Claude Code
Design: **v3 Aura โทนม่วงดำ** ทั้งหน้าร้าน + Intro (`docs/DESIGN_SYSTEM_V3.md`) — เจ้าของอนุมัติรอบที่ 1 แล้ว · หลังร้านแบบ "การ์ดม่วงดำ" (18 พ.ย.) · unit **467/467 ผ่าน** (19 พ.ย. หลัง V3) · **Phase 1–11 เสร็จครบ** · ขึ้นออนไลน์ V1–V4 แล้ว (19 พ.ย.) · **Phase 12 เสร็จ 12.1–12.4 (5 ธ.ค.) — รอเจ้าของดูหน้าจริง** · **Phase 13 Live Chat เสร็จ 13.1–13.5 (5 ธ.ค.) — รอ integration 13.4**
ข้อกำหนดต้นฉบับ: `docs/context/` · แนวทางโค้ด: `CLAUDE.md`

## สถานะ Phase

| Phase | งาน | สถานะ | ยืนยันบนเครื่องเจ้าของ (MySQL/XAMPP) |
|---|---|---|---|
| 1 | Project Architecture — Express, security middleware, config, health | ✅ เสร็จ | ✅ ผ่าน |
| 2 | Database Design v2 — 37 ตาราง + 4 view, migration 001–002, seed/demo | ✅ เสร็จ | ✅ db:check + test:stock-race ผ่าน (MariaDB 10.11.16) |
| 3 | Frontend Design System (v1) → เปลี่ยนเป็น **v2 Editorial** ตามที่เจ้าของอนุมัติ | ✅ เสร็จ | ✅ |
| 4 | Cinematic Intro (Layered Visual, skip, loading, ปิดได้จาก setting) | ✅ เสร็จ | ✅ "ใช้งานได้ปกติ" |
| 5 | Homepage + Product System (หน้าแรก, /shop ค้นหา/กรอง, /product) | ✅ เสร็จ | ✅ API สินค้าตรวจบน MySQL แล้ว |
| 6 | Authentication + Member (สมัคร/เข้า/ออก/ลืมรหัส/บัญชี/ที่อยู่/คะแนน) | ✅ เสร็จ | ✅ integration ผ่าน (16 พ.ย. 2026) |
| 7 | Cart + Checkout (ตะกร้า, รายการโปรด, สั่งซื้อ, ชำระเงินจำลอง/แนบสลิป, จอง, แลกคะแนน, สิทธิ์วันเกิด) | ✅ เสร็จ | ✅ integration ผ่าน รวมแย่งชิ้นสุดท้ายพร้อมกัน (16 พ.ย. 2026) |
| 8 | Admin Dashboard | ✅ เสร็จ (โค้ด + unit + ทดสอบเบราว์เซอร์) — 8.1 ภาพรวม · 8.2 คำสั่งซื้อ/ชำระเงิน · 8.3 การจอง · 8.4 แคตตาล็อก · 8.5 สมาชิก/การตลาด/ข้อความ · 8.6 ตั้งค่าร้าน/About | ✅ 8.1–8.6 ยืนยันบน MySQL (47/47, 17 พ.ย.) · ✅ 8.7 ลบ/เก็บสินค้า (58/58, 5 ธ.ค.) · ✅ 8.8 รูปหมวดหมู่ (59/59, 5 ธ.ค.) |
| 9 | Analytics + Reports | ✅ เสร็จ (โค้ด + unit + ทดสอบเบราว์เซอร์) — 9.1 ยอดขาย/รายได้ · 9.2 สินค้าขายดี/คำสั่งซื้อ/การจอง/สมาชิก (+ CSV ทุกรายงาน) | ✅ 9.1–9.2 ยืนยันบน MySQL (48/48, 17 พ.ย.) |
| 11 | งานค้างหลัง Phase 8 | ✅ เสร็จ (โค้ด + unit) — 11.1 อีเมล SMTP · 11.2 คืนเงินคำสั่งซื้อที่ชำระแล้ว · 11.3 ตัดคะแนนหมดอายุอัตโนมัติ · 11.4 หน้าจัดการผู้ดูแล | ✅ `npm install` + integration ผ่านทั้งหมดบนเครื่องเจ้าของ (18 พ.ย.) |
| 10 | Integration & Testing | ✅ เสร็จ — 10.1 ตรวจความปลอดภัย · 10.2 คำขอพร้อมกัน (แก้ 3 จุด) · 10.3 accessibility (axe 0 ปัญหา) · 10.4 คู่มือ `docs/INSTALL.md` + `docs/MANUAL.md` | ✅ 10.1 `npm test` 390/390 บนเครื่องเจ้าของ (17 พ.ย.) · ✅ 10.2 integration 53/53 บน MySQL (17 พ.ย.) |
| V | ขึ้นออนไลน์ Vercel + TiDB + Blob (กรณีศึกษา) | ✅ V1–V4 เสร็จ (19 พ.ย.) — รายละเอียดหัวข้อ "ขึ้นออนไลน์" | ✅ integration 57/57 บน TiDB + Blob |
| 12 | Visual Experience & Product Interaction — 12.1 กรอบรูปสินค้า · 12.2 Hero ไม่กระพริบ · 12.3 Theme 3 แบบ · 12.4 มุมมอง 2D/3D | ✅ 12.1–12.4 เสร็จ (5 ธ.ค., unit 493/493) — รอเจ้าของดูหน้าจริง | — (หน้าเว็บล้วน ไม่ต้องรัน integration) |
| 13 | Customer Support Live Chat — 13.1 DB+REST · 13.2 Widget ลูกค้า · 13.3 Admin Chat · 13.4 Socket.IO · 13.5 ความปลอดภัย+คู่มือ | ✅ 13.1–13.5 เสร็จ (5 ธ.ค., unit 530/530 · browser 30/30 + 20/20 + 8/8) | ✅ 13.1–13.3 integration **63/63** บน MySQL (5 ธ.ค.) · ⏳ 13.4 รอ `npm install` + integration (64 test) |

ผลทดสอบบนเครื่องเจ้าของ (Windows + XAMPP): `npm run test:integration` **40/40 ผ่าน** (16 พ.ย. 2026 หลัง Phase 8.1) · **47/47 ผ่าน** (17 พ.ย. 2026 หลัง Phase 9.1 — ยืนยัน 8.2–8.6 + 9.1 บน MySQL) · **48/48 ผ่าน** (17 พ.ย. 2026 หลัง Phase 9.2 — ยืนยัน 9.2 บน MySQL) · **53/53 ผ่าน** (17 พ.ย. 2026 หลัง Phase 10.2 — คำขอพร้อมกันจริง 5 กรณี) · **ผ่านทั้งหมด** (18 พ.ย. 2026 หลัง Phase 11 — คืนเงิน คะแนนหมดอายุ ผู้ดูแลระบบ บน MySQL) · `npm start` เปิดได้
ผลทดสอบในสภาพแวดล้อมพัฒนา (SQLite): unit 245 tests — ผ่าน 238, ล้ม 0, ข้าม 7 (ข้ามเพราะยังไม่ได้ `npm install`) · schema 132/132 · ทดสอบหน้าเว็บด้วย Playwright ทุก flow ของ Phase 5–7
งาน "ก่อน Phase 8" (16 พ.ย. 2026, Windows + Claude Code): unit **261/261 ผ่าน** · ทดสอบหน้าเว็บจริงบน preview + Edge (playwright-core) ครบ 3 ข้อ · `npm run test:integration` บนเครื่องเจ้าของ (XAMPP) **37/37 ผ่าน** รวม `tests/integration/content.test.js`

## สถานะ 20 ระบบ (docs/context/SYSTEM_REQUIREMENTS.md)

| # | ระบบ | สถานะ | ที่ยังขาด |
|---|---|---|---|
| 1 | Homepage | ✅ | รูปสินค้า/แบนเนอร์จริง (รอเจ้าของ) |
| 2 | About Us | 🟡 | หน้า `/about` + Admin แก้เนื้อหา/ทีมงาน/ภาพร้าน (`/admin/content`) ✅ · **รอเนื้อหาจริงจากเจ้าของ** (ประวัติร้าน ที่มา ทีมงาน ภาพร้าน) — กรอกเองได้ที่หลังร้าน |
| 3 | Services / Menu (รายการสินค้า) | ✅ | — |
| 4 | Search & Filter | ✅ | — |
| 5 | Authentication | ✅ | ลิงก์ตั้งรหัสผ่านใหม่ส่งทางอีเมล (SMTP) ✅ — **รอเจ้าของใส่ค่า SMTP ใน `.env`** |
| 6 | Wishlist | ✅ | — (ย้ายไปตะกร้า: เลือกสี/ไซซ์/จำนวนใน dialog หน้าบัญชี) |
| 7 | Shopping Cart | ✅ | — |
| 8 | Booking | ✅ | ฝั่งสมาชิก + Admin ยืนยัน/พร้อมให้ลอง/รับสินค้า (คำสั่งซื้อรับที่ร้าน)/ยกเลิก/ไม่มารับ |
| 9 | Payment | ✅ | ฝั่งสมาชิก (Demo) + Admin ดูสลิป/อนุมัติ/ปฏิเสธ ✅ · Payment Gateway จริงยังไม่ทำ (ตามข้อกำหนด) · คืนเงินหลังชำระ ✅ (11.2 — บันทึก/ย้อนสต็อก คะแนน สิทธิ์ · ร้านโอนเงินคืนเอง) |
| 10 | Loyalty Points | ✅ | ได้คะแนนเมื่อชำระแล้ว · Admin จัดการเงื่อนไข + ปรับคะแนน · ตัดคะแนนหมดอายุอัตโนมัติ (FIFO) + เตือนสมาชิกล่วงหน้า 30 วัน (11.3) |
| 11 | Birthday Privileges | ✅ | ส่วนลด + โบนัส + กันใช้ซ้ำ + Admin ตั้งค่าสิทธิ์ |
| 12 | Rewards Redemption | ✅ | แลกคูปอง/ของ · ประวัติการแลก · Admin จัดการของรางวัล/อนุมัติ/ส่งมอบ/ยกเลิก (คืนคะแนน) |
| 13 | Contact Us | 🟡 | ตั้งค่าได้ที่ `/admin/settings` ✅ · หน้า `/contact` ✅ (ที่อยู่ เบอร์ อีเมล LINE social เวลาทำการ แผนที่ จาก `store_settings`) — **รอข้อมูลร้านจริง** ตอนนี้แสดงป้าย "รอข้อมูลจริง" / เวลาทำการติดป้าย "ตัวอย่าง" |
| 14 | User Dashboard | ✅ | — |
| 15 | Admin Dashboard | ✅ | `/admin/` 21 หน้า (ดู README) รวมรายงาน + จัดการผู้ดูแล (11.4) |
| 16 | Image Management | ✅ | อัปโหลด/เรียง/ตั้งรูปหลัก/ลบ รูปสินค้าแยกตามสี + แบนเนอร์ (ตรวจ magic bytes, ลบไฟล์จริง) · รูปโปรโมชั่น (8.5) |
| 17 | Reports & Analytics | ✅ | `/admin/reports` 5 รายงาน (แท็บ): ยอดขาย/รายได้ (เทียบช่วงก่อน) · สินค้าขายดี (รุ่น/แบรนด์/หมวด/ไซซ์/SKU) · คำสั่งซื้อ (สถานะ/อัตรายกเลิก/เหตุผล) · การจอง (อัตรามารับ/ช่วงเวลา/วันในสัปดาห์) · สมาชิก (สมัครใหม่/ผู้ซื้อครั้งแรก-เดิม/ซื้อซ้ำ/คะแนน/ลูกค้ายอดสูงสุด) · กราฟ Chart.js 4.4.9 (local) · Export CSV ทุกรายงาน · กราฟรายได้ 14 วันในหน้าภาพรวม |
| 18 | Database | ✅ | — |
| 19 | Promotion Management | ✅ | ตรวจเงื่อนไขตอนใช้ + Admin CRUD/targets/จำกัดสิทธิ์/soft delete/รูป |
| 20 | Contact & Inquiry | ✅ | `POST /contacts` (validate + rate limit 5/ชม.) + ฟอร์มหน้า `/contact` + เลขอ้างอิง `CT…` · Admin ดู/เปลี่ยนสถานะ/บันทึกคำตอบ · ส่งคำตอบทางอีเมล (11.1 เมื่อตั้ง SMTP) |

## งานถัดไป (เรียงตามลำดับที่แนะนำ)

### ก่อน Phase 8 (เล็ก ทำได้ทันที)
- [x] เจ้าของรัน `npm run test:integration` บน XAMPP — 34/34 ผ่าน
- [x] commit `package-lock.json` (อยู่ใน git แล้ว — 18 พ.ย. 2026)
- [x] ประวัติการแลกรางวัลในหน้าบัญชี (UI เรียก `GET /api/v1/account/redemptions`)
- [x] Wishlist → Cart (เลือกสี/ไซซ์ในหน้าบัญชี แล้ว `POST /api/v1/cart/items`)
- [x] Contact & Inquiry: `POST /api/v1/contacts` (validate + rate limit) + หน้า `/contact` · About Us `/about` (โครงพร้อม เนื้อหารอเจ้าของ)
- [x] เจ้าของรัน `npm run test:integration` อีกรอบ (เพิ่ม `tests/integration/content.test.js`) — 37/37 ผ่าน (16 พ.ย. 2026)

### Phase 8 — Admin Dashboard (`/api/v1/admin/*` ใช้ `requireAdmin` จาก `server/middleware/auth.js` ทุก route, บันทึก `admin_activity_logs`)
แผนละเอียด: แบ่ง 8.1–8.6 หยุดรายงานทุกขั้นย่อย · ยกเลิก/คืนเงินคำสั่งซื้อที่ชำระแล้ว ทำใน 11.2
- [x] 8.1 Layout แอดมิน (`/admin/`, Design System เดียวกันแบบหน้าจอทำงาน) + `createAdminRouter` (requireAdmin ทุก route) + `admin_activity_logs` + ภาพรวมงาน + หน้าบันทึกการทำงาน + `inventory.restock/adjust`
- [x] 8.4 สินค้า: CRUD สินค้า, สี, SKU (สี×ไซซ์), ราคา/ราคาขาย, featured/best seller, สถานะ
- [x] 8.4 รูปภาพ: อัปโหลด/เรียง/ลบรูปสินค้าแยกตามสี, แบนเนอร์, รูปโปรโมชั่น (ใช้ `server/middleware/upload.js`)
- [x] 8.4 สต็อก: เติม/ปรับสต็อกผ่าน `inventory.js` (movement `restock` / `adjustment`) + ประวัติ
- [x] 8.4 หมวดหมู่ / แบรนด์
- [x] 8.2 คำสั่งซื้อ: รายการ + กรองสถานะ, ดูสลิป (เสิร์ฟไฟล์ private ผ่าน route ที่ตรวจสิทธิ์), **อนุมัติ → `checkout.markPaid`**, ปฏิเสธ (payment `rejected`, ลูกค้าแนบใหม่ได้), ยกเลิก → `checkout.cancelOrder`, เปลี่ยนสถานะ processing → shipped (เลขพัสดุ) → delivered → completed
- [x] 8.3 การจอง: ยืนยัน → พร้อมให้ลอง → รับสินค้า (สร้าง order `channel = store_pickup` + ขายสต็อก) / ไม่มารับ → `bookings.close`
- [x] 8.5 สมาชิก: รายการ, ระงับ/เปิด (เพิ่ม `token_version`), ปรับคะแนน (`point_transactions` type `adjust`)
- [x] 8.5 โปรโมชั่น: CRUD + targets + จำกัดสิทธิ์ · soft delete ถ้าเคยถูกใช้
- [x] 8.5 คะแนน/วันเกิด/ของรางวัล: `loyalty_rules`, `birthday_privileges`, `rewards`, ส่งมอบของรางวัลแบบ item
- [x] 8.5 ข้อความติดต่อ: ดู/เปลี่ยนสถานะ
- [x] 8.6 ตั้งค่าร้าน: `store_settings` (บัญชีธนาคาร, PromptPay, ปิด `payment.demo_mode`, เวลาทำการ, ค่าส่ง)

#### 8.7 — Product Deletion Management (คำขอเจ้าของ · 5 ธ.ค. 2026 · ✅ เสร็จ · integration 58/58 บน MySQL)
สิ่งที่มีอยู่แล้ว: `products.status` มี `archived` (ซ่อนจากหน้าร้านทุก query — `catalog.service` กรอง `status = 'active'` · หน้า `/product?slug=` ของสินค้า archived = 404 · ตะกร้าขึ้น `unavailable` และ checkout ไม่ให้ผ่าน) แต่หลังร้านยังไม่มีปุ่มลบ ต้องเปลี่ยนสถานะเอง → **ไม่ต้องมี migration**
- กติกา (FK ใน schema): `order_items` และ `bookings` อ้าง `products` / `product_variants` แบบไม่มี CASCADE → **เคยมีคำสั่งซื้อหรือการจอง = ลบจริงไม่ได้ → Archive** · ไม่เคยขายหรือจอง = ลบจริงได้ (CASCADE ลบสี, SKU, inventory, รูป, ตะกร้า, รายการโปรดเอง · `promotion_targets` ไม่มี CASCADE ต้องลบก่อนใน transaction เดียวกัน) · มีประวัติสต็อก (`inventory_movements`) นอกจากตอนสร้าง → Archive เพื่อเก็บประวัติ · **ไม่แตะ `order_items` / `orders` เด็ดขาด** (ชื่อ/สี/ราคาเก็บ snapshot ไว้แล้ว)
- server: `GET /admin/products/:id/deletion-impact` (นับคำสั่งซื้อ, การจองที่ยังเปิด, ตะกร้า, รายการโปรด, โปรโมชั่นที่ผูก, สต็อกคงเหลือ → ตอบว่า `delete` หรือ `archive`) · `DELETE /admin/products/:id` (ตัดสินใหม่ใน transaction เสมอ ไม่เชื่อค่าจากหน้าเว็บ · ลบไฟล์รูปหลัง commit ผ่าน `file-store`) · `POST /admin/products/:id/restore` (archived → draft) · บันทึก `admin_activity_logs` (`product.delete` / `product.archive` / `product.restore`)
- admin: ปุ่ม "ลบสินค้า" ในหน้าแก้สินค้าและในรายการ → Confirmation Modal (จาก `ui.js`) แสดงผลกระทบตามตัวเลขจริง + บอกชัดว่าจะ "ลบถาวร" หรือ "เก็บเข้าคลัง (ซ่อนจากหน้าร้าน ประวัติคำสั่งซื้อยังอยู่)" · ลบถาวรต้องพิมพ์ชื่อ/รหัสสินค้ายืนยัน · ตัวกรอง "เก็บเข้าคลัง" ในรายการ + ปุ่มนำกลับ · การจองที่ยังเปิดอยู่: แจ้งในกล่องยืนยันว่ายังดำเนินการต่อได้
- ไฟล์: `server/services/admin/products.service.js`, route/validator/controller ของ admin products, `public/assets/js/admin/product.js` + `products.js`, `docs/MANUAL.md`
- ทดสอบ: unit (SQLite) — ลบสินค้าที่ไม่เคยขาย (สี/SKU/รูป/ตะกร้า/รายการโปรด/target หายครบ) · มีคำสั่งซื้อ/การจอง → archive และ `order_items` ครบเหมือนเดิม · ตะกร้าที่มีสินค้า archived = unavailable · restore · สิทธิ์ admin เท่านั้น · integration บน MySQL (FK จริงต้องไม่ error) · เบราว์เซอร์: admin modal ทั้ง 2 แบบ + หน้าร้าน (ไม่อยู่ใน /shop, หน้าแรก, ค้นหา, สินค้าที่เกี่ยวข้อง · ลิงก์ตรง = 404 · หน้าคำสั่งซื้อเก่ายังแสดงชื่อสินค้า) · axe 0

- [x] **เสร็จ 5 ธ.ค. 2026** — ไม่มี migration · ไม่แตะ `orders` / `order_items`
  - server: `products.service` `deletionImpact()` / `remove()` / `restore()` · `GET /admin/products/:id/deletion-impact` · `DELETE /admin/products/:id` (`{ confirmName }`) · `POST /admin/products/:id/restore` · ตัดสินใหม่ใน transaction ทุกครั้ง: มี `order_items` / `bookings` / movement ประเภท reserve·release·sale·return → เก็บเข้าคลัง · ไม่มี → ลบถาวร (ต้องพิมพ์ชื่อตรง) ลบ `promotion_targets` ก่อน แล้ว CASCADE สี/SKU/inventory/รูป/ตะกร้า/รายการโปรด · ลบไฟล์รูปหลัง commit (เฉพาะไฟล์ที่ไม่มีสินค้าอื่นใช้) · มีคำสั่งซื้อเข้ามาระหว่างลบ → FK ปฏิเสธ → 409 `PRODUCT_IN_USE` (rollback ทั้งหมด) · บันทึก `product.delete` / `product.archive` / `product.restore`
  - เปลี่ยนจากแผน: ประวัติสต็อกแบบเติม/ปรับโดยผู้ดูแล (restock/adjustment) ไม่นับเป็นประวัติ — สินค้าที่ไม่เคยขายแต่เคยเติมสต็อกยังลบถาวรได้
  - admin: `js/admin/product-delete.js` (ใหม่) กล่องยืนยันแสดงผลกระทบจริง 2 แบบ (ลบถาวร + พิมพ์ชื่อ / เก็บเข้าคลัง) · ปุ่ม "ลบสินค้า" + "นำกลับจากคลัง" ในหน้าแก้สินค้า · ปุ่ม "ลบ" / "นำกลับ" ท้ายแถวในหน้ารายการ · คำว่า "เก็บถาวร" เปลี่ยนเป็น "เก็บเข้าคลัง" ทุกจุด (กันสับสนกับ "ลบถาวร") · `docs/MANUAL.md`
  - หน้าร้าน: ใช้ตัวกรอง `status = 'active'` เดิม (ไม่ต้องแก้) — ยืนยันด้วย test ว่าไม่อยู่ใน /shop, ลิงก์ตรง 404, ตะกร้า = ไม่พร้อมขาย
  - ทดสอบ: unit **499/499** (+6 `tests/unit/admin-product-delete.test.js` บน SQLite ที่เปิด FK: ลบครบทุกตาราง + ไฟล์, รูปที่ใช้ร่วมไม่ถูกลบ, มีคำสั่งซื้อ → archive + `order_items`/`orders` เท่าเดิม + หน้าร้าน/ตะกร้า, มีแค่การจอง → archive, movement จากการขาย → archive, FK race → 409 + rollback) · เบราว์เซอร์ preview + Edge **21/21** (ลบผ่านหน้ารายการ: ไม่พิมพ์/พิมพ์ผิด/ถูก · ตะกร้าและรายการโปรดของลูกค้าหาย · เก็บเข้าคลังผ่านหน้าแก้สินค้า: ยอดขายเท่าเดิม หน้าร้าน 404 · ตัวกรองคลัง + นำกลับ · 320px ไม่ล้น · axe 0 ทั้ง 2 modal + หน้ารายการ · ไม่มี JS error) · integration ใหม่ใน `tests/integration/admin.test.js` ("8.7 ลบสินค้า") — ✅ **เจ้าของรันบน XAMPP: integration 58/58 ผ่าน** (5 ธ.ค. 2026 · 57 เดิม + "8.7 ลบสินค้า")

#### 8.8 — Real Category Image Upload (คำขอเจ้าของ · 5 ธ.ค. 2026 · ✅ เสร็จ · integration 59/59 บน MySQL)
สิ่งที่มีอยู่แล้ว: `categories.image_media_id` → `media_files` (ENUM `context` มี `category`) และ `catalog.service` ส่ง `image` ของหมวดให้หน้าร้านอยู่แล้ว (หน้าแรกแสดงเมื่อ hover) แต่หลังร้านยังอัปโหลดไม่ได้ → **ไม่ต้องมี migration**
- server: `POST /admin/categories/:id/image` (multipart · ใช้ middleware อัปโหลดรูปเดิม ตรวจชนิดจาก magic bytes **รับเฉพาะ JPG/PNG/WebP** ไม่รับ GIF/SVG · จำกัดขนาด · บน Vercel ≤ 4 MB) · `DELETE /admin/categories/:id/image` · แทนรูป = บันทึก media ใหม่ → ชี้ `image_media_id` → ลบไฟล์เดิมหลัง commit · เก็บผ่าน `file-store` (local / Vercel Blob `public/`) · บันทึก `admin_activity_logs`
- admin (หน้าแบรนด์/หมวดหมู่): ช่องรูปต่อหมวด — ตัวอย่างก่อนอัปโหลด (preview จากไฟล์ที่เลือก) · บันทึก / เปลี่ยน / ลบ · loading + error state · แจ้งขนาดที่แนะนำ
- หน้าร้าน: หน้าแรก (รายการหมวด) ใช้รูปจริง · `/shop?category=…` เพิ่มหัวหมวดพร้อมรูป · ไม่มีรูป = ภาพวาดตามประเภทพร้อมป้าย "ภาพตัวอย่าง" (กติกาข้อ 4) · กรอบรูปตามกติกา 12.1 (`object-fit: contain` เห็นเต็มชิ้น) · ใช้ token ธีม (Purple Night / Obsidian / Ivory)
- ไฟล์: `server/services/admin/taxonomy.service.js` + route/controller, `public/assets/js/admin/taxonomy.js`, `public/assets/js/pages/home.js`, `public/assets/js/pages/shop.js`, `css/pages/shop.css`, `docs/MANUAL.md`
- ทดสอบ: unit — ปฏิเสธไฟล์ปลอม/GIF/SVG/ใหญ่เกิน · แทนรูปแล้วไฟล์เก่าถูกลบ · ลบรูปแล้วกลับเป็นภาพแทน · ลบหมวด (ฟีเจอร์ moveTo เดิม) ไม่ทิ้งไฟล์ค้าง · integration บน MySQL + `check:blob` · เบราว์เซอร์: admin อัปโหลด/เปลี่ยน/ลบ + หน้าร้านทั้ง 3 ธีม × ขนาดจอ · axe 0

- [x] **เสร็จ 5 ธ.ค. 2026** — ไม่มี migration (ใช้ `categories.image_media_id` + `media_files` context `category` ที่มีอยู่)
  - server: `uploadImages()` เพิ่มตัวเลือก `types` (ค่าเดิมไม่เปลี่ยน — สินค้า/แบนเนอร์ยังรับ GIF) · หมวดหมู่รับเฉพาะ JPG/PNG/WebP ตรวจจาก magic bytes (GIF ที่ตั้งชื่อ .jpg ก็ไม่ผ่าน) · `taxonomy.service` `setImage()` / `removeImage()` + list ส่ง `image` · แทนรูป = ชี้ไฟล์ใหม่แล้วลบไฟล์เก่าหลัง commit (ลบแถว media เฉพาะที่ไม่มีที่อื่นใช้) · **ลบหมวดที่มีรูป → ลบไฟล์ด้วย** (เดิมจะค้าง) · `POST/DELETE /admin/categories/:id/image` · บันทึก `category.image` / `category.image_remove` · เก็บผ่าน `file-store` เดิม (ดิสก์ / Vercel Blob `public/`)
  - admin (แบรนด์/หมวดหมู่): คอลัมน์รูป · "เพิ่มรูป / เปลี่ยนรูป" (ตัวอย่างก่อนอัปโหลดผ่าน `blob:` · ตรวจชนิด/ขนาดในหน้าเว็บก่อนส่ง) · "ลบรูป" (ยืนยันก่อน)
  - หน้าร้าน: `/shop?category=…` หัวหมวดพร้อมรูปจริง (กรอบ 2:1 `object-fit: contain` ตามกติกา 12.1) + คำอธิบายหมวด · ไม่มีรูป = ภาพวาดตามประเภท + ป้าย "ภาพตัวอย่าง" · หน้าแรกรายการหมวดใช้รูปจริง · `categoryArt()` ใน `catalog-ui.js` ใช้ร่วมกัน · ใช้ token ทั้ง 3 ธีม
  - ไฟล์: `server/middleware/upload.js`, `server/services/admin/taxonomy.service.js`, `server/controllers/admin/catalog.controller.js`, `server/routes/admin/index.js`, `public/admin/taxonomy.html`, `js/admin/taxonomy.js`, `css/pages/admin.css`, `js/core/catalog-ui.js`, `js/pages/home.js`, `js/pages/shop.js`, `public/shop.html`, `css/pages/shop.css`, `docs/MANUAL.md`
  - ทดสอบ: unit **503/503** (+4 `tests/unit/category-image.test.js`: ตั้ง/แทน/ลบ + ไฟล์เก่าถูกลบ, ลบหมวดไม่ทิ้งไฟล์, middleware รับ PNG ปฏิเสธ GIF/ไฟล์ปลอม, ค่าเริ่มต้นเดิม) · เบราว์เซอร์ preview + Edge **24/24** (GIF แจ้งในกล่อง · ตัวอย่างก่อนอัปโหลด · บันทึก → ตาราง/หน้าแรก/หัวหมวดใช้รูปจริงเต็มภาพ · เปลี่ยนรูป → ไฟล์เก่า 404 · ลบรูป → ภาพแทน + ป้าย · 3 ธีม × 1360/390/320 axe 0 ไม่ล้น · axe กล่องอัปโหลด · admin 320px · ไม่มี JS/CSP error) · integration ใหม่ "8.8 รูปหมวดหมู่" ใน `tests/integration/admin.test.js` — ✅ **เจ้าของรันบน XAMPP: integration 59/59 ผ่าน** (5 ธ.ค. 2026 · 58 เดิม + "8.8 รูปหมวดหมู่")

ลำดับ: **8.7 → 8.8** (ไม่พึ่งกัน · 8.7 เสี่ยงข้อมูลมากกว่าจึงทำก่อนและรอผล integration) · ทั้งสองขั้นต้องให้เจ้าของรัน `npm run test:integration` บน XAMPP / TiDB ก่อน push

### Phase 11 — งานค้างหลัง Phase 8 (เจ้าของสั่ง ทำให้ครบ · 18 พ.ย. 2026) · unit +12 test (`tests/unit/phase11.test.js`) · integration +3 test ใน `tests/integration/admin.test.js`
- [x] 11.1 อีเมล — `nodemailer` ผ่าน SMTP (`.env`: `SMTP_HOST/PORT/SECURE/USER/PASS`, `MAIL_FROM`, `MAIL_REPLY_TO`) · `server/services/mailer.js` (ไม่ตั้ง = พฤติกรรมเดิม) · `mail-templates.js` (ไทย, text + html, escape ทุกค่า, ไม่ใส่ข้อมูลร้านที่ยังเป็น `[ตั้งค่า…]`) · `notifier.js` ส่งหลัง commit ไม่รอผล: ลืมรหัสผ่าน · สั่งซื้อ · ชำระแล้ว · สลิปไม่ผ่าน · จัดส่ง · ยกเลิก · คืนเงิน · ยืนยัน/ยกเลิกการจอง · คำตอบข้อความติดต่อ (ผู้ดูแลติ๊กส่ง)
- [x] 11.2 คืนเงินคำสั่งซื้อที่ชำระแล้ว — `POST /admin/orders/:no/refund` + ปุ่มในหน้าคำสั่งซื้อ · `inventory.returnStock` (movement `return`) · sold_count · หักคะแนน `reversal` (ไม่เกินคงเหลือ) · คืนสิทธิ์โค้ด/วันเกิด · payment `refunded` · ไทม์ไลน์ + บันทึกการทำงาน
- [x] 11.3 คะแนนหมดอายุ — `server/services/points-expiry.service.js` (FIFO: ใช้ก้อนที่หมดอายุก่อน · idempotent) · ทุก 5 นาที + ตอนเปิด server + ก่อนแสดงคะแนน/แลกรางวัล · หน้าบัญชีเตือนคะแนนที่จะหมดใน 30 วัน
- [x] ทดสอบเบราว์เซอร์ Phase 11 (18 พ.ย. 2026, preview + Edge) **27/27 ผ่าน** — ให้/ถอนสิทธิ์ผู้ดูแล · คืนเงิน (ยังไม่ส่ง/ส่งแล้ว) · ข้อความติดต่อเมื่อไม่มี SMTP · บันทึกการทำงาน · คำเตือนคะแนนใกล้หมด · axe 0 ปัญหา · 320px ไม่ล้น · ไม่มี JS error
  - **พบและแก้ 2 จุด**: ① คำสั่งซื้อ/การจองตัวอย่าง (`DX-DEMO-0001…`, `BK-DEMO-0001` จาก `demo.sql`) เปิดไม่ได้ทั้งหลังร้านและฝั่งสมาชิก (422 "เลขคำสั่งซื้อไม่ถูกต้อง" — bug เดิมตั้งแต่ Phase 7/8) → validator รับรูปแบบ demo ด้วย + unit test · ② หน้า `/admin/admins` ล้นแนวนอน 8px ที่จอ 320px (หัวคอลัมน์ซ่อนสำหรับ screen reader หลุดนอกกรอบตาราง) → แสดงหัวคอลัมน์ "จัดการ" ตามปกติ
- [x] 11.4 ผู้ดูแลระบบ — หน้า `/admin/admins` + `GET/POST /admin/admins` + `POST /admin/admins/:id/revoke` · ให้สิทธิ์เฉพาะสมาชิกที่สมัครแล้ว · ถอนตัวเองไม่ได้ · เหลืออย่างน้อย 1 คน · ถอนแล้วออกจากระบบทันที

### Phase 9 — Reports & Analytics
- [x] 9.1 ยอดขาย / รายได้ — กรองช่วงวันที่ (เวลาร้าน +07:00) · เทียบช่วงก่อนหน้า · ราย วัน/สัปดาห์/เดือน · ยอดบัตรจำลองแยกให้เห็น
- [x] 9.2 สินค้าขายดี / คำสั่งซื้อ / การจอง / สมาชิก — API `/admin/reports/{products,orders,bookings,members}` (+ `.csv`) · แท็บในหน้า `/admin/reports` (ช่วงวันที่คงเดิมเมื่อสลับรายงาน) · unit `tests/unit/admin-reports-detail.test.js` (ตัวเลขเทียบกับ SQL ตรง) · integration 9.2 ใน `tests/integration/admin.test.js` — ✅ ยืนยันบน MySQL (48/48, 17 พ.ย.)
- [x] กราฟด้วย Chart.js 4.4.9 (`public/assets/vendor/chart.umd.min.js` + LICENSE, โหลดเฉพาะหน้าที่ใช้) · Export CSV (UTF-8 BOM, กัน formula injection)

### Phase 10 — Integration & Testing (แบ่งขั้นย่อย หยุดรายงานทุกขั้น)
- [x] 10.1 ตรวจความปลอดภัยอัตโนมัติ — `tests/unit/security-audit.test.js` (17 พ.ย. 2026) **ไม่พบช่องโหว่ที่ต้องแก้** · ✅ `npm test` 390/390 บนเครื่องเจ้าของ (Windows, 17 พ.ย.)
  - สิทธิ์: ไล่ route จริงทุกตัวใต้ `/api/v1` (≈ 90 route) → ทุก route ที่ไม่อยู่ในรายการสาธารณะ (17 route) ตอบ 401 เมื่อไม่ login · token ลายเซ็นผิด / `alg: none` / ค่าขยะ → 401 (เพิ่ม route ใหม่โดยลืมใส่ requireAuth → test ล้ม)
  - CSRF: ทุก route ที่เปลี่ยนข้อมูลปฏิเสธ Origin / Referer จากเว็บอื่น และ `Origin: null` (403 ORIGIN_REJECTED)
  - IDOR: สมาชิกอีกคนดู/ยกเลิก/จ่าย/แนบสลิปคำสั่งซื้อ · ดู/ยกเลิกการจอง · แก้/ลบที่อยู่ · แก้/ลบรายการในตะกร้า ไม่ได้ (404) และข้อมูลไม่เปลี่ยน
  - Header: CSP `script-src 'self'` (ไม่มี unsafe-inline/eval) · `frame-ancestors 'none'` · nosniff · API no-store · ไม่มี X-Powered-By · cookie httpOnly + SameSite=Lax (+ secure ใน production) · JWT ตรวจเฉพาะ HS256
  - สแกนโค้ด: ไม่มี innerHTML/eval ในหน้าเว็บ · HTML ทุกหน้าไม่มี inline script/handler/style · SQL ไม่แทรกค่าจาก input ผ่าน template string · ไม่มี secret ในไฟล์หน้าเว็บ
  - อัปโหลด: path traversal ถูกปฏิเสธ · โฟลเดอร์สลิป (private) แยกจากที่เสิร์ฟสาธารณะ · รับเฉพาะ JPG/PNG/WebP/GIF (ไม่รับ SVG)
- [x] 10.2 คำขอพร้อมกัน — `tests/integration/race.test.js` (5 test) **พบและแก้ 3 จุด** (17 พ.ย. 2026) · ✅ ยืนยันบน MySQL (53/53, 17 พ.ย.)
  - ปลอดภัยอยู่แล้ว (UPDATE แบบมีเงื่อนไข): แลกคะแนนพร้อมกัน → คะแนนไม่ติดลบ · รหัสส่วนลดจำกัดจำนวนรวม → ใช้ไม่เกิน · สต็อก
  - **แก้แล้ว** (เดิมตรวจแบบนับก่อนแล้วค่อยเพิ่ม → 2 คำขอพร้อมกันผ่านทั้งคู่): ① สมาชิกกดสั่งซื้อซ้ำพร้อมกัน → เดิมได้ 2 คำสั่งซื้อจากตะกร้าเดียว และใช้รหัส "จำกัดต่อคน" เกินสิทธิ์ ② ของรางวัลจำกัดต่อคน แลกเกินสิทธิ์ ③ การจองเกินความจุช่วงเวลา / เกินจำนวนต่อคน
  - วิธีแก้: `server/services/locks.js` — `lockMember` (คำขอของสมาชิกคนเดียวกันเข้าแถว คนอื่นไม่ต้องรอ) · `lockBookingSlots` (การสร้างการจองทั้งร้านทีละรายการ) เป็นคำสั่งแรกของ transaction · unit test ตรวจตำแหน่ง lock
- [x] 10.3 Accessibility + responsive (17 พ.ย. 2026) — **axe-core (WCAG 2.0/2.1/2.2 A+AA + best-practice) 0 ปัญหา ทุกหน้า** (หน้าร้าน 11 · สมาชิก 4 · admin 20 · เดสก์ท็อป + มือถือ)
  - แก้ 3 จุดที่ axe พบ: ลายน้ำ "DEXSIN SNEAKER" ท้ายหน้า (ตัวอักษรคอนทราสต์ 1.09:1) → วาดด้วย CSS `::before` (หน้าตาเดิม) · ลิงก์ "ข้ามอินโทร" อยู่นอก landmark → ห่อด้วย `<nav>` · `<aside>` ใน hero หน้าแรกซ้อนใน `<main>` → `<div role="group">`
  - คีย์บอร์ด (ทดสอบจริง): Tab แรกทุกหน้า = "ข้ามไปเนื้อหาหลัก" (Enter → #main) · ทุกจุดที่ Tab ถึงมีตัวบ่งชี้ focus ที่มองเห็น (หน้าร้าน 8 หน้า + admin 4 หน้า) · dialog ตารางไซซ์: focus เข้า dialog, Esc ปิด, focus กลับปุ่ม · เมนูมือถือ: Enter เปิด/focus เข้าเมนู, Esc ปิด/focus กลับปุ่ม, ปิดแล้ว inert
  - จอกว้าง 320px (WCAG 1.4.10): ไม่ล้นแนวนอนทั้ง 25 หน้าที่ตรวจ (หน้าร้าน + สมาชิก + admin)
  - กันถอยหลัง: `tests/unit/a11y.test.js` (lang, title, ไม่ปิดซูม, alt ทุกรูป, label ทุกช่องกรอก, skip link + main + h1 เดียว, ลายน้ำเป็น CSS)
- [x] 10.4 คู่มือ (17 พ.ย. 2026) — `docs/INSTALL.md` ติดตั้งบน Windows + XAMPP · ตรวจความพร้อม · checklist ก่อนเปิดร้าน · production (.env, ผู้ใช้ฐานข้อมูลเฉพาะ, https/proxy, โฟลเดอร์ที่ต้องเขียนได้) · สำรอง/กู้คืน · อัปเดตเวอร์ชัน · แก้ปัญหา · ข้อจำกัด — `docs/MANUAL.md` ใช้งานหลังร้านทุกเมนู + งานประจำวัน + เพิ่มผู้ดูแล + คำถามที่พบบ่อย
  - ระหว่างตรวจเนื้อหาคู่มือกับโค้ด **พบข้อความเกินจริงในหน้าแรก**: โปรโมชั่นที่ไม่มีรหัสขึ้นว่า "ลดให้อัตโนมัติ ไม่ต้องใช้โค้ด" แต่ checkout ลดให้เฉพาะเมื่อกรอกรหัส → แก้ข้อความเป็น "ประกาศจากร้าน — ไม่มีรหัสส่วนลด และไม่ได้ลดราคาอัตโนมัติเมื่อสั่งซื้อออนไลน์" + unit test กันกลับ

### หลัง Phase 11 (คำขอเพิ่มของเจ้าของ · 18 พ.ย. 2026)
- [x] **QR พร้อมเพย์** — `server/utils/promptpay.js` (Thai QR Payment/EMVCo + CRC-16, เบอร์มือถือ/เลข 13 หลัก) · `GET /orders/:no/promptpay-qr` (SVG / `?format=png`, เจ้าของคำสั่งซื้อเท่านั้น, ยอดจากฐานข้อมูล) · หน้าคำสั่งซื้อแสดง QR + ยอด + ขั้นตอน + บันทึกรูป · ตั้งค่าร้านมี QR ตัวอย่างให้สแกนตรวจชื่อผู้รับ · dependency ใหม่ `qrcode` · unit `tests/unit/promptpay.test.js` (9) · ทดสอบเบราว์เซอร์ถอดรหัส QR จากหน้าจอจริงด้วย jsQR: ยอด/เบอร์/CRC ตรง (desktop + มือถือ + PNG ที่ดาวน์โหลด)
- [x] **อัปโหลดรูป QR รับเงินของร้านเอง** (เจ้าของเลือกแบบนี้) — `POST/DELETE /admin/settings/payment-qr` + ช่องอัปโหลด/เปลี่ยน/ลบในตั้งค่าร้าน · มีรูป → ลูกค้าเห็นรูปนี้ก่อน QR อัตโนมัติ พร้อม "กรอกยอด ฿…" + ปุ่มคัดลอกยอด · นับเป็นช่องทางรับเงินจริง (ปิดโหมดจำลองได้ / ลบไม่ได้ถ้าเป็นช่องทางเดียว) · ไม่ต้อง migration (เพิ่มแถว `payment.qr_image` เมื่ออัปโหลดครั้งแรก) · unit +3 · เบราว์เซอร์ 17/17 (ถอดรหัสรูปที่ลูกค้าเห็นตรงกับที่อัปโหลด, ลบแล้วกลับเป็น QR อัตโนมัติ)
- [x] **Intro เล่นทุกครั้งที่เปิดเว็บใหม่** (เดิมดูแล้วข้าม 7 วัน) — จำใน `sessionStorage` แทน `localStorage` · แท็บเดิมไม่เล่นซ้ำ · ค่าเก่าที่ค้างในเบราว์เซอร์ถูกล้าง
- [x] หน้าคำสั่งซื้อฝั่งสมาชิกเปิด `DX-DEMO-…` ไม่ได้ (ตัวตรวจเลขในหน้าเว็บ) → แก้ให้ตรงกับ server
- ทดสอบเบราว์เซอร์ 18/18 ผ่าน · unit 421/421

### ปรับหลังร้าน "การ์ดม่วงดำ" (คำขอเจ้าของ · 18 พ.ย. 2026) — ไม่แตะ server/API/ฐานข้อมูล
- [x] เมนูแบ่ง 5 กลุ่ม + ไอคอนเส้น (`images/admin/icons/*.svg` 24 ไฟล์ ผ่าน CSS mask) · ตัวเลขงานรอบนเมนู (จาก `GET /admin/overview`) · ค้นหาด่วนบน header ทุกหน้า (กด `/` · เลข DX/BK เปิดตรง · คำอื่นพาไปหน้ารายการพร้อม `?q=`) — `js/admin/shell.js`
- [x] หน้าภาพรวม: ทักทาย + ปุ่มทางลัด · การ์ดตัวเลข 3 กลุ่ม (ต้องทำตอนนี้ / กำลังดำเนินการ / สต็อกและของรางวัล) งานด่วนเรืองม่วง · "ไม่มีงานด่วนตอนนี้" เมื่อเป็นศูนย์หมด · การ์ดรายได้ตัวเลขใหญ่ + ป้าย "รวมยอดชำระจำลอง" · ลิงก์ "ดูทั้งหมด"
- [x] ทุกหน้า: ตาราง/ตัวกรอง/กล่องทำงานบนการ์ด · แท็บแคปซูล · ป้ายสถานะ chip · กราฟ Chart.js เส้นม่วง + พื้นไล่ม่วง (หน้ารายงานด้วย) · header โปร่งเบลอ · มือถือ header 2 แถว
- [x] แก้ระหว่างทาง: ตัวกรองหน้าคำสั่งซื้อ/สินค้าล้นแนวนอนที่จอ 960–1350px (เดิมก็ล้น) → 3 คอลัมน์ · ตารางผู้ดูแลที่ 320px เลื่อนแนวนอนได้แต่ไม่มีจุด focus เมื่อมีผู้ดูแลคนเดียว (axe scrollable-region-focusable — มีมาก่อน) → เรียงเป็นบล็อกบนมือถือ
- ทดสอบ: unit **430/430** (+6 `tests/unit/admin-shell.test.js`) · เบราว์เซอร์ preview + Edge **70/70** — admin 20 หน้า × 1360/1024/320px: axe 0 ปัญหา, ไม่ล้นแนวนอน, ไม่มี JS error · ตัวเลขบนเมนูตรงกับการ์ด · `/` โฟกัส, ลูกศร, Esc, DX-DEMO-0001 + Enter → หน้าคำสั่งซื้อ, คำค้น → `/admin/members?q=` · ภาพหน้าจอ `docs/screenshots/admin-v3/`
- รอเจ้าของดูหน้าจริงและอนุมัติ

### ลบแบรนด์ / หมวดหมู่ที่มีสินค้า (คำขอเจ้าของ · 18 พ.ย. 2026)
- [x] เดิมปุ่ม "ลบ" ถูกปิดเมื่อมีสินค้า (ทุกแบรนด์/หมวดใน seed มีสินค้า → กดไม่ได้เลย) · ตอนนี้กดได้ทุกแถว: ไม่มีการใช้งาน → ยืนยันแล้วลบ · มีสินค้า/เงื่อนไขโปรโมชั่น → dialog เลือกรายการที่จะย้ายไป แล้วลบ
- [x] server: `DELETE /admin/{brands,categories}/:id?moveTo=` — ย้าย `products` + `promotion_targets` (ตัดแถวซ้ำของโปรโมชั่นที่อ้างทั้งสองรายการ) แล้วลบใน transaction เดียว · ไม่ส่ง moveTo ยังได้ 409 เหมือนเดิม · บันทึกการทำงานเก็บปลายทางและจำนวนที่ย้าย · list เพิ่ม `promotionCount`
- [x] ช่อง select ที่ยังไม่เลือกขึ้น "กรุณาเลือก…" (เดิม "กรุณากรอก…") — `js/core/forms.js`
- ทดสอบ: unit **432/432** (+2 ใน `tests/unit/admin-catalog.test.js`) · เบราว์เซอร์ 10/10 (ลบแบรนด์ว่าง · ลบแบรนด์ที่มีสินค้าพร้อมย้าย · ไม่เลือกปลายทาง → error · สินค้าอยู่ครบ · dialog axe 0) · integration เพิ่มใน `tests/integration/admin.test.js` — ✅ ผ่านบน XAMPP (57/57, 19 พ.ย. — ดู V1)

### เพลง Intro (คำขอเจ้าของ · 18 พ.ย. 2026) — ไม่ต้อง migration
- [x] หลังร้าน → ตั้งค่าร้าน → หมวดใหม่ **"Intro และเพลง"** (ย้าย "เปิด Cinematic Intro" มาไว้ที่นี่): อัปโหลด/เปลี่ยน/ลบไฟล์เพลง + ฟังตัวอย่าง · เปิด/ปิดเพลง · ความดัง 5–100%
- [x] server: `POST/DELETE /admin/settings/intro-music` · `uploadAudio()` ตรวจ MP3/M4A/OGG/WAV จาก magic bytes (`detectAudioType`) ไม่เกิน `AUDIO_MAX_MB` (15) · path ใน `store_settings.intro.music` (สาธารณะ) + ข้อมูลไฟล์ `intro.music_file` (ภายใน) — ไม่ใช้ `media_files` เพราะ CHECK รับเฉพาะ MIME รูป · ค่าตั้งใหม่ที่ไม่มีแถวเดิมบันทึกครั้งแรกด้วยชนิดถูกต้อง (boolean/number) · บันทึกการทำงาน `setting.intro_music`
- [x] หน้า Intro: เพลงเฟดขึ้นตอนเริ่ม · วนจนกด ENTER · กด ENTER/ข้าม → เฟดลงจนเงียบพร้อมม่าน (หน้าร้านจริงไม่มีเสียง) · ปุ่มเปิด/ปิดเสียงมุมซ้ายบน (จำการปิดเสียง) · autoplay ถูกบล็อก → "แตะเพื่อเปิดเสียง" + แตะครั้งแรกเริ่มเพลง · แท็บซ่อน → หยุด
- ทดสอบ: unit **439/439** (+7 `tests/unit/intro-music.test.js`) · เบราว์เซอร์ preview + Edge **26/26** (อัปโหลด WAV / ปฏิเสธไฟล์ปลอม / ความดัง / เล่นเอง+เฟดขึ้นถึงค่าที่ตั้ง / ปิด-เปิดเสียง + จำค่า / ENTER → ความดัง 0.5 → 0.36 → 0.24 → 0.15 → 0.08 → 0.03 → 0 ใน 0.9 วินาที / /home ไม่มีเสียง / ถูกบล็อก → แตะแล้วเล่น / มือถือไม่ทับ / ลบเพลง → ไม่มีปุ่ม / axe 0 / ไม่มี JS error)
- ข้อจำกัด: iOS Safari ตั้ง volume จากเว็บไม่ได้ → เสียงหยุดทันทีตอนเปลี่ยนหน้าแทนการเฟด · **รอเจ้าของใส่ไฟล์เพลงที่มีสิทธิ์ใช้**

### ขึ้นออนไลน์ด้วย Vercel + TiDB Cloud Starter (กรณีศึกษา · เริ่ม 19 พ.ย. 2026 · แบ่งขั้นย่อย หยุดรายงานทุกขั้น)
- [x] **V1 ฐานข้อมูล TiDB + ไฟล์ .sql รวม** — `server/config/db-options.js`: `DB_ENGINE=mysql|tidb` · TiDB เปิด TLS (`DB_SSL`, `DB_SSL_CA`) + `tidb_txn_mode = pessimistic` + `READ COMMITTED` (TiDB REPEATABLE READ ใช้ snapshot ตั้งแต่ต้น transaction → ล็อกใน `locks.js` จะไม่กันการนับก่อนเพิ่ม) · ใช้ร่วมกันใน pool ของ server, สคริปต์ `db:*`, `test:stock-race` · ตรวจเวอร์ชันรู้จัก TiDB (7.5+) · `DX_ENV_FILE=.env.tidb` ใช้ไฟล์ค่าตั้งแยกโดยไม่แตะ `.env` ของ XAMPP · `npm run db:bundle` → `database/export/dexsin_sneaker_demo.sql` / `dexsin_sneaker.sql` · unit **447/447** (+8 `tests/unit/db-bundle.test.js`) · XAMPP ทำงานเหมือนเดิม (ค่าเริ่มต้น mysql)
  - ผลบนเครื่องเจ้าของ (19 พ.ย., รันใน cmd จึงยังเป็น MariaDB ของ XAMPP ไม่ใช่ TiDB): `test:integration` **57/57 ผ่าน** (รวมลบแบรนด์ด้วย moveTo + เพลง Intro) · `test:stock-race` ผ่านทุกข้อ · `db:check` ฟ้อง "reserved = reserve − release" 1 รายการ → **สูตรตรวจผิด** (ไม่นับ sale ที่ตัด reserved — ผ่านมาได้เพราะ demo.sql บันทึก sale โดยไม่ reserve ก่อน) แก้สูตรเป็น reserve − release − sale + demo.sql บันทึก reserve → sale ตามลำดับจริง + unit test สั่งซื้อ→อนุมัติ→คืนเงินแล้วตรวจทุกข้อ (unit 449/449) · ฐานข้อมูล XAMPP เดิมยังมีแถว demo แบบเก่า (3 variant จะฟ้องจนกว่าจะติดตั้ง demo ใหม่)
  - ✅ **ยืนยันบน TiDB Cloud Starter จริง** (TiDB v8.5.3-serverless, ap-southeast-1 · 19 พ.ย. 2026): `db:init:demo` ✔ · `db:check` ผ่านทุกข้อ (FK 67/67 · UNIQUE 22/22 · CHECK 24/24 · ข้อมูล 14/14) · `test:integration` **57/57** (รวม race 5 กรณี — READ COMMITTED ได้ผล) · `test:stock-race` ผ่านทุกข้อรวม [C]
  - แก้ระหว่างทาง: `npm run setup:tidb` (ถามค่า + ทดสอบเชื่อมต่อ) · `DX_ENV_FILE` ชี้ไฟล์ที่ไม่มี → หยุด (เดิมแอบใช้ XAMPP) · สคริปต์ db บอกไฟล์/ฐานข้อมูลที่ใช้ทุกครั้ง · ห้ามใช้ชื่อฐานข้อมูลของระบบ (เจ้าของกรอก `sys`) · `db:init` บน TiDB เปิด `tidb_enable_check_constraint` ก่อนสร้างตาราง (ไม่งั้น CHECK ไม่ถูกสร้าง) · `db:check` อ่าน CHECK จาก `TIDB_CHECK_CONSTRAINTS` · test SQL injection รับ error ของ TiDB และตรวจว่าคำสั่งที่ซ้อนไม่ถูกรัน
  - ⚠ รหัสผ่าน TiDB ถูกแปะในแชต — เจ้าของควร Generate Password ใหม่แล้ว `npm run setup:tidb` อีกครั้ง
- [x] **V2 ไฟล์อัปโหลด → Vercel Blob** — ✅ ยืนยันกับ Blob store (Private) จริง 19 พ.ย. 2026: `check:blob` ผ่านทุกข้อ (SDK คืน 200 แม้เป็นข้อมูลบางช่วง → ใช้ content-range ตัดสินเป็น 206) · `test:integration` บน **TiDB + Blob** **57/57** · `db:check` ผ่าน · Blob ไม่มีไฟล์ทดสอบค้าง · test 8.4 ตรวจไฟล์ผ่าน file-store แทนดิสก์ — `server/services/file-store.js`: `STORAGE_DRIVER=local|blob` (บน Vercel = blob อัตโนมัติ) · Blob store แบบ **Private** store เดียว key `public/…` / `private/…` · เว็บส่งไฟล์ต่อเอง: `/uploads/*` (`server/middleware/serve-uploads.js`) เปิดได้เฉพาะ `public/` · สลิปผ่าน route ผู้ดูแลเท่านั้น → URL/ฐานข้อมูลเหมือนเดิมทุกอย่าง · ส่งต่อ Range (เพลงบน Safari) · ขนาดไฟล์บน Vercel 4 MB (Vercel รับคำขอได้ไม่เกิน 4.5 MB — หน้าตั้งค่าเพลงอ่านค่าจริงจาก server) · `npm run check:blob` ทดสอบ store จริง · `setup:tidb` ถาม token ได้ + จำค่าเดิม · ตารางบันทึกการทำงานเรียงเป็นบล็อกที่ 320px · unit 458/458 (+7 `tests/unit/file-store.test.js` ด้วย SDK ปลอม) · เบราว์เซอร์บนดิสก์: เพลง 26/26 · admin 70/70
  - ข้อจำกัดบน Vercel: อัปโหลดรูปสินค้าหลายรูปพร้อมกันรวมกันต้องไม่เกิน ~4 MB (อัปทีละรูปได้) · ทางแก้ถาวร = อัปโหลดตรงจากเบราว์เซอร์ไป Blob (ยังไม่ทำ)
  - `npm audit`: ช่องโหว่ระดับสูงจาก `nodemailer` 6 (มีอยู่เดิม — แก้ได้ด้วยการอัปเกรดเป็น 10 ซึ่งเปลี่ยน API) และ `zod` ภายใน `@vercel/blob` (ใช้อ่าน token ของ Vercel ไม่รับข้อมูลผู้ใช้)
- [x] **V3 ตัวเริ่มต้นสำหรับ Vercel + Cron** — `index.js` (Vercel ตรวจเจอ Express, export app) · `vercel.json` สร้างด้วย `npm run vercel:config` (header ความปลอดภัย 12 ตัวจาก helmet ให้หน้าใน public/ ที่ส่งจาก CDN · cleanUrls · cron `0 19 * * *` = 02:00 ไทย → `GET /api/v1/internal/cron/daily` ต้องมี Bearer `CRON_SECRET`) · บน Vercel อัตโนมัติ: APP_URL = โดเมน production, รับ origin ของ preview, trust proxy, blob, ไฟล์ 4 MB · หน้า 404 path คงที่ (Vercel รวมไฟล์ให้) · `.vercelignore` · unit 467/467 (+8 `tests/unit/vercel-config.test.js`) · จำลอง Vercel บนเครื่องกับ TiDB + Blob จริง: หน้าเว็บจาก CDN มี CSP/HSTS · API/uploads/404/cron (401) ผ่าน function ถูกต้อง
- [x] **V4 ขึ้น Vercel จริง** (19 พ.ย. 2026) — https://dexsin-sneaker.vercel.app · production · TiDB ต่อได้ · หน้าเว็บมี CSP/HSTS · login ผ่าน origin guard (same-host) · origin เว็บอื่น 403 · cron ไม่มี secret 401 · env ที่ใช้: DB_ENGINE/DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME, JWT_SECRET, CRON_SECRET, BLOB_READ_WRITE_TOKEN (Connect Project)

### Phase 12 — DEXSIN Visual Experience & Product Interaction (คำขอเจ้าของ · 5 ธ.ค. 2026 · เจ้าของอนุมัติแผน · แบ่งขั้นย่อย หยุดรายงานทุกขั้น)
กติการ่วม: คง HTML/CSS/Vanilla JS (ES modules) + Express · CSP เดิม (`server/app.js` — ไม่มี inline script/style, ตั้ง style ผ่าน CSSOM) · ไม่แตะ logic ตะกร้า/Wishlist/Admin · ทุกขั้นทดสอบ preview + Edge ที่ 1360/1024/768/390/320px, axe 0, ไม่มี console error, ไม่ล้นแนวนอน

ลำดับและ dependency: **12.1 → 12.2 → 12.3 → 12.4** (ทำครบตามลำดับ 5 ธ.ค. 2026)
- 12.1 ก่อน: กรอบรูปคงที่เป็นฐานของ crossfade ใน 12.2 (กัน layout shift) และของ 3D Viewer
- 12.3 หลังแก้บั๊ก: CSS ใหม่ของ 12.1–12.2 เขียนด้วย token ตั้งแต่ต้น ไม่ต้องแปลงซ้ำ
- 12.4 สุดท้าย: viewer ใช้ token ของ theme (แผนเดิมมี migration + admin upload — เจ้าของตัดออก ดูหัวข้อ 12.4)

#### 12.1 กรอบรูปสินค้าสม่ำเสมอ เห็นรองเท้าเต็มชิ้น (ภาพที่ 2 · Timberland ถูกตัดล่าง)
- สาเหตุที่พบจากโค้ด (ต้องยืนยันในเบราว์เซอร์): `.ed-plinth__art img { width:100%; height:auto }` ใน `css/editorial/editorial.css:301` — รูปทรงสูง (บูท) สูงเกินกรอบ `inset: 22% 8% 18%` แล้วโดน `overflow:hidden` ของ `.ed-plinth` ตัด · `.ed-showcase__photo img` มี `max-height:100%` แต่ความกว้างมาจาก attribute `width=1600` · `.ed-hero__shoe img` / `.cx-thumb img` ใช้ `height:auto` แบบเดียวกัน
- แก้: รูปในกรอบทุกจุดใช้ `width:100%; height:100%; object-fit:contain; object-position:center` (กรอบกำหนดขนาด ไม่ใช่รูป) · ตรวจกรอบรูปแนวตั้ง/แนวนอน/จัตุรัส · เปลี่ยนสีสินค้าแล้วกรอบไม่ขยับ
- ไฟล์: `css/editorial/editorial.css` (plinth), `css/editorial/store.css` (showcase, hero, tile), `css/pages/product.css` (thumbs), `css/pages/commerce.css` (`.cx-thumb` ตะกร้า/checkout/wishlist), `js/core/showcase.js` (ไม่ส่ง width/height ที่ผิดสัดส่วน)
- ทดสอบ: รูปสูง 3:4, กว้าง 16:9, จัตุรัส, รูป seed ของทุกแบรนด์ (รวม Timberland) — วัด bounding box ของ `<img>` ต้องอยู่ในกรอบครบ · unit กันถอยหลัง (CSS ของกรอบรูปต้องมี `object-fit: contain`)
- [x] **เสร็จ 5 ธ.ค. 2026** — ยืนยันสาเหตุในเบราว์เซอร์ก่อนแก้ (รูปทดสอบ 3:4 / 1:2 / 16:9 / 1:1 + `New Balance 550.png` ของร้าน): หน้า Product Detail รูปทรงสูงแสดงสูง 1,200px ในกรอบ 266px (`max-height:100%` ใน grid ไม่มีผล) → ถูกตัดเกือบทั้งรูป · การ์ดสินค้าล้นกรอบ 24–156px ถูกตัดล่าง · Hero ยืดรูป (`object-fit: fill`) และมุมรองเท้าที่เอียง −9° ล้นขอบจอ 5–30px
  - แก้ (CSS ล้วน ไม่แตะ JS/server/ฐานข้อมูล): `.ed-plinth__art img`, `.ed-showcase__photo img`, `.cx-thumb img` วางเต็มกรอบแบบ absolute + `object-fit: contain` · `.ed-hero__shoe img` + `.ed-hero__mirror img` สูงเต็มกรอบ + contain · Hero `right: 1vw → 3vw` และมือถือ `.ed-hero__float` เว้นข้าง 5% · รูปหมวดหมู่ (`.ed-index__art`) กรอบ 2:1 — ไฟล์ `css/editorial/editorial.css`, `css/editorial/store.css`, `css/editorial/aura.css`, `css/pages/commerce.css`
  - ทดสอบ: เบราว์เซอร์ preview + Edge วัดมุมเนื้อภาพจริง (คิดการหมุนแล้ว) เทียบกรอบที่ตัด — /home /shop /product ×3 รุ่น /cart /checkout × 1920/1360/1024/768/390/320px: **0 ภาพถูกตัด/บิด** (ก่อนแก้ 105) · ไม่มี JS error · ไม่ล้นแนวนอน · unit **475/475** (+8 `tests/unit/product-image-fit.test.js`)
  - แก้ test เดิมที่ล้มเพราะเดือน: `tests/unit/commerce-service.test.js` ล็อกนาฬิกาไว้ 16 พ.ย. แต่ seed ตั้งวันเกิด `birthday@` = วันติดตั้งจริง → ผ่านเฉพาะเดือน พ.ย. (ธ.ค. ล้ม 4 test) · ตอนนี้ setup ตั้งวันเกิดตามนาฬิกาจำลอง (แก้เฉพาะ test)
  - พบในไฟล์ของร้าน: `รุปสินค้า/New Balance 550.png` เป็น RGB ไม่มีพื้นโปร่งใส — ลายตารางหมากรุกถูกวาดฝังในรูป จึงเห็นลายนี้บนหน้าเว็บ · ต้องใช้ไฟล์ PNG/WebP ที่โปร่งใสจริง (ไฟล์ Nike AF1 โปร่งใสจริง)
  - ยังไม่ได้ทำ: ทดสอบกับรูป Timberland จริงของร้าน (ภาพที่ 2 ยังไม่ได้แนบมา)
  - ผลบนเครื่องเจ้าของ (5 ธ.ค., cmd): unit 474/475 — ล้ม `db-bundle.test.js` เพราะ node --test บน terminal จริงตั้ง FORCE_COLOR แล้ว console.log(true) มีรหัสสีติดมา (โค้ดจริงอ่านค่าถูก) → test เขียนผลเป็นข้อความเองและลบ FORCE_COLOR · ตรวจซ้ำด้วย FORCE_COLOR=1 ผ่าน · unit 475/475

#### 12.2 Hero หน้าแรกไม่กระพริบ (ภาพที่ 1)
- สาเหตุที่น่าจะเป็น (ต้องยืนยันด้วย Playwright จับเฟรม/ Performance ก่อนแก้): `selectHero()` ใน `js/pages/home.js:49` เฟดออก 520ms แล้ว `render()` **สร้าง `<img>` ใหม่ทั้งตัวรองเท้าและเงาสะท้อน** → รูปที่ยังไม่โหลด/ถอดรหัสทำให้กรอบว่างระหว่างโหลด แล้วจึงเล่น `ed-shoe-in` อีกรอบ · ระหว่าง `busy` คลิกซ้ำถูกทิ้ง · ตรวจเพิ่ม: ปุ่ม/ลิงก์ `data-cinematic` และ `data-magnetic` ใน hero, `data-parallax` บน stage, animation `ed-float` ต่อเนื่อง, การคลิกที่ตัวรองเท้าเองมี handler อื่นหรือไม่
- แก้: preload + `img.decode()` รูปทุกชิ้นใน hero ตอนโหลดข้อมูล · ใช้ 2 ชั้นภาพซ้อน (ปัจจุบัน/ถัดไป) แล้ว crossfade ด้วย opacity/transform เท่านั้น — ไม่ลบรูปเดิมจนรูปใหม่พร้อม · กดต่อเนื่อง: จำเป้าหมายล่าสุดแล้วข้ามไปทันที (ไม่ทิ้งคลิก) · กรอบ hero ขนาดคงที่จาก 12.1 · reduced-motion = สลับทันทีไม่มี animation
- ไฟล์: `js/pages/home.js`, `public/home.html` (ชั้นภาพที่สอง), `css/editorial/store.css` + `css/editorial/aura.css` (state `is-swapping`/`is-arriving`)
- ทดสอบ: จำลองเน็ตช้า (throttle) แล้วจับภาพทุก 16ms ระหว่างสลับ — ต้องไม่มีเฟรมที่กรอบว่าง · กดถัดไป 5 ครั้งเร็ว ๆ → ลงที่รายการถูกต้อง · CLS = 0 · ไม่มี console error
- [x] **เสร็จ 5 ธ.ค. 2026** — วัดทุกเฟรม (requestAnimationFrame + MutationObserver) ก่อนแก้: **คลิกที่ตัวรองเท้าเองไม่มีอาการ** — อาการเกิดตอนเปลี่ยนรุ่น · ก่อนแก้กดถัดไป 1 ครั้งว่าง 206 เฟรม จาก 3 สาเหตุ:
  1. 540–1,140ms กรอบว่าง: `selectHero()` สร้าง `<img>` ใหม่ทุกครั้ง — แม้ใช้ server จริงก็โหลดซ้ำ (ส่ง no-cache)
  2. 1,440–1,870ms **รองเท้าหายแล้วเด้งกลับ**: transition ของฉากเปิดหน้า (`.is-ready` delay 350ms / 1,500ms) ทับ animation ตอนสลับ — ข้อความเป็นแบบเดียวกัน (delay 700ms)
  3. กดรัว 4 ครั้งไปได้ 1 ครั้ง (`busy` ทิ้งคลิก)
  - แก้: `js/pages/home.js` โหลด + `decode()` รูปทุกรุ่นล่วงหน้า (ฉากแรกรอได้ไม่เกิน 1.5 วินาที) แล้วใช้ตัว `<img>` ที่ถอดรหัสแล้วซ้ำ (ตัวรองเท้า + เงาสะท้อน) · crossfade 2 ชั้น `.ed-hero__layer` (ชั้นเดิมอยู่จนชั้นใหม่พร้อม ลบหลังจางหาย 800ms) · กดรัว = ตัวเลขเปลี่ยนทันที แสดงรุ่นล่าสุดที่กด · ข้อความจางออก 220ms แล้วเข้า 380ms ไม่ใช้ delay ของฉากเปิด (`is-settled`) · รูปโหลดไม่ได้ → ภาพวาดพร้อมป้าย "ภาพตัวอย่าง" · `css/editorial/store.css` + `aura.css` ลบกฎซ่อนตัวกรอบตอนสลับ + keyframes ที่ไม่ใช้แล้ว
  - ทดสอบเบราว์เซอร์ (preview + Edge): คลิกรองเท้า / กดถัดไป / กดรัว 4 ครั้ง × ปกติ, เน็ตช้า 2.5 วินาที/รูป, มือถือ 390px แบบสัมผัส, reduced-motion — **0 เฟรมว่างทุกกรณี** · กดรัวลงรุ่นถูกต้อง · ไม่มี request รูปซ้ำตอนสลับ · CLS 0 · ชั้นเก่าถูกลบครบ (เหลือ 1 ชั้น) · สินค้าไม่มีรูป → ภาพวาด + ป้าย · ไม่มี JS error · 12.1 ยังผ่าน (0 ภาพถูกตัด) · unit **480/480** (+5 `tests/unit/hero-swap.test.js`, ผ่านทั้งแบบ FORCE_COLOR)
  - ไม่ต้องรัน integration (ไม่แตะ server/ฐานข้อมูล)

#### 12.3 Theme Switching — Purple Night (ปัจจุบัน) / Obsidian Luxe / Ivory Editorial
- ทิศทาง (รออนุมัติโทน): **Purple Night** = v3 Aura เดิม · **Obsidian Luxe** = ดำนิล + เทาเงิน/ทองหม่น แสง aura ม่วงจาง · **Ivory Editorial** = พื้นงาช้าง ตัวอักษรดำอมม่วง เส้นบาง แสงม่วงอ่อนใต้รองเท้า · ทุกธีมอยู่ในตระกูลม่วง/ดำ/ไม่มีแสงน้ำเงิน-ฟ้า (unit test เดิมยังใช้)
- โครง: `html[data-theme="…"]` + CSS Variables · ย้ายสีที่ hard-code (~47 จุดใน `aura.css`, ~10 `store.css`, ~11 `editorial.css`, ~6 `commerce.css`) มาเป็น token ใน `css/editorial/tokens.css` · ภาพวาดแทนภาพถ่ายที่กำหนด `paper` ใน JS (`home.js`, `auth.js`, `design-system.js`) อ่านค่าจาก token
- กันจอกระพริบตอนโหลด: สคริปต์ภายนอกเล็ก `js/core/theme-boot.js` (classic, ไม่ใช่ module, โหลดใน `<head>` ก่อน CSS) อ่าน `localStorage` แล้วตั้ง `data-theme` — ไม่ใช้ inline script · ค่าเสีย/ไม่มี localStorage → Purple Night
- ปุ่มเปลี่ยนธีม: ไอคอนบน header ข้างตะกร้า (desktop) + ในเมนู drawer (มือถือ) · เป็นเมนู 3 ตัวเลือก `role="radiogroup"` ใช้คีย์บอร์ดได้ · ทุกหน้าใช้โครง header เดียวกัน → แก้ `tools/page-shell.py` + หน้า HTML ที่มีอยู่
- ขอบเขตที่เสนอ: หน้าร้าน + หน้าสมาชิก + Intro · **หลังร้าน (admin) คง "การ์ดม่วงดำ"** (รอเจ้าของยืนยัน)
- ไฟล์: `css/editorial/tokens.css`, `aura.css`, `store.css`, `editorial.css`, `css/pages/*.css` ที่มีสีตรง, `js/core/site.js` (ปุ่ม), `js/core/theme-boot.js` (ใหม่), `public/*.html` (ใส่ script ใน head), `tools/page-shell.py`, `docs/DESIGN_SYSTEM_V3.md`
- ทดสอบ: เลือกธีม → reload → ยังเป็นธีมเดิม · ทุกธีม × ทุกหน้าร้าน: axe color-contrast 0 (ข้อความ ≥ 4.5:1), ภาพหน้าจอ 3 ขนาด · ไม่มีจอกระพริบสีตอนโหลด (จับเฟรมแรก) · unit: token ครบทุกธีม, ไม่มีสีน้ำเงิน, ไม่มี inline script
- [x] **เสร็จ 5 ธ.ค. 2026** (เจ้าของสั่ง "ต่อเลย" = ใช้โทนที่เสนอ + หลังร้านคงการ์ดม่วงดำ)
  - token 3 ธีมใน `css/editorial/tokens.css` (`:root` = Purple Night เดิม · `:root[data-theme="obsidian-luxe"]` · `:root[data-theme="ivory-editorial"]`) + token ใหม่สำหรับค่าที่เคยเขียนตรง (`--ed-fg-rgb`, `--ed-shadow-rgb`, `--ed-scrim-rgb`, `--ed-header-glass`, `--ed-headline-grad/box/blend`, `--ed-stage-grad`, `--ed-outline`, `--ed-light-blend`, `--ed-toast-muted`, `--ed-theme-color`) · แทนสีตรง 25 จุดใน `aura.css`, `store.css`, `editorial.css`, `pages/shop.css`, `pages/auth.css`
  - จุดที่ token ไม่พอ: ชื่อรุ่นใน Hero (blend screen กับกล่องดำ → Ivory ใช้ multiply กับกล่องขาว) · หัวข้อหน้าย่อยเขียน `#F7F3FF` ตรง → token · โลโก้สีขาว → `filter: brightness(0)` บนพื้นอ่อน · ภาพวาดรองเท้า: `js/core/sneaker-art.js` ติด `data-art` ให้ CSS เปลี่ยนเส้น/พื้น (ไม่ใช้ style attribute ตาม CSP) · สีไฮไลต์ตอนแตะบนมือถือเดิมเป็นฟ้าของเบราว์เซอร์ทุกปุ่ม → ม่วงอ่อน
  - `js/core/theme-boot.js` (ใหม่ · classic script ใน `<head>` ก่อน CSS ของ 14 หน้าร้าน + `tools/page-shell.py`) ตั้ง `data-theme` + `meta theme-color` ก่อนมี `<body>` · ค่าเสีย/storage ถูกปิด → Purple Night · `js/core/theme.js` (ใหม่) ปุ่มบน header ข้างปุ่มค้นหา → เมนู radio 3 ตัวเลือก (เมาส์/แตะเลือกแล้วปิด · ลูกศรเปลี่ยนทันที · Enter/Esc ปิดและโฟกัสกลับปุ่ม · คลิกนอกเมนูปิด · เปลี่ยนในแท็บอื่นตามด้วย) · เรียกจาก `initSite()` และหน้า 404 (`js/pages/error.js`) · จอ < 400px ปุ่มบน header 40px ไม่ล้น · มือถือเมนูเต็มความกว้าง
  - ไม่เปลี่ยนตามธีม: หลังร้าน (ไม่โหลด theme-boot) · Intro · การ์ด QR พร้อมเพย์ (พื้นขาวเพื่อสแกน)
  - เอกสาร: `docs/DESIGN_SYSTEM_V3.md` หัวข้อ "ธีมสี 3 แบบ" · `docs/MANUAL.md` คำถามที่พบบ่อย · `CLAUDE.md`
  - ทดสอบเบราว์เซอร์ (preview + Edge): 3 ธีม × 12 หน้า (หน้าแรก, shop, สินค้า, login, register, about, contact, ตะกร้า, บัญชี, checkout, ลืมรหัส, 404) × 1360/768/390/320px = 144 รอบ — **axe 0 ปัญหา (รวม color-contrast)** · ไม่ล้นแนวนอน · ไม่มี JS/CSP error · ใช้งานปุ่มจริงแบบ CSP เต็ม **29/29**: เลือกด้วยเมาส์/แตะ/คีย์บอร์ด · จำค่าหลัง reload และเปลี่ยนหน้า · ตั้งธีมก่อนมี `<body>` (ไม่กระพริบสี) · ค่าเสีย → ธีมหลัก · admin + Intro ไม่เปลี่ยน · เมนูอยู่ในจอที่ 320/390px · axe เมนูเปิด 0 ทั้ง 3 ธีม · 12.1 (0 ภาพถูกตัด) และ 12.2 (0 เฟรมว่าง) ยังผ่าน
  - unit **487/487** (+7 `tests/unit/themes.test.js`: รายชื่อธีมตรงกัน 3 ไฟล์, token ครบ, contrast ≥ 4.5:1 คำนวณจากค่าสี, ไม่มีน้ำเงิน/ฟ้า, ทุกหน้าร้านโหลด boot ก่อน CSS, admin/Intro ไม่โหลด) · ผ่านทั้งแบบ FORCE_COLOR · ไม่ต้องรัน integration (ไม่แตะ server/ฐานข้อมูล)

#### 12.4 ดูสินค้าแบบ 2D / 3D (ปรับขอบเขตตามเจ้าของ 5 ธ.ค. 2026)
- เจ้าของ: "ไม่จำเป็นต้องเป็นไฟล์ .glb ให้มีให้ปรับ 2D 3D" → เลือก **สร้างรองเท้า 3D ด้วยโค้ด** และ **ยังไม่ต้องอัปโหลด .glb** → ตัด migration `003_product_models` / API / หน้า admin ออกจากแผน (ไม่แตะฐานข้อมูล ไม่ต้องรัน integration) · ต่อยอดไฟล์ .glb ภายหลังได้ที่ `buildModel()` ใน `viewer3d.js` ที่เดียว
- [x] **เสร็จ 5 ธ.ค. 2026**
  - หน้าสินค้ามีปุ่มสลับ **"ภาพ 2D" / "ดูสินค้าแบบ 3D"** เหนือกรอบภาพ (`aria-pressed`) · โหมด 3D แสดงในกรอบเดิม (ไม่ใช่ modal) แทนภาพ 2D · กลับ 2D = ปิดตัวดูและคืนหน่วยความจำ GPU
  - `js/core/viewer3d.js` (ใหม่) + three.js r170 เก็บในโปรเจกต์ `public/assets/vendor/three/` (ไฟล์เดียว ไม่ต้องใช้ import map ซึ่งเป็น inline script ที่ CSP ห้าม · 676 KB โหลดด้วย `import()` **เฉพาะเมื่อกด 3D**) · ตัวควบคุมเขียนเอง (ไม่ใช้ OrbitControls)
  - รองเท้าสร้างจาก cross-section ตามประเภทจาก `silhouetteFor()` — low / high / runner / boot (พื้นนอก, พื้นกลาง, upper, หัว, หุ้มส้น, ช่องใส่เท้า, เชือก, ลิ้น, หูดึง) · สีตามสีที่เลือกและเปลี่ยนตามทันที · แสงม่วงด้านหลัง (ไม่มีน้ำเงิน) · เงาบนพื้นแบบ texture (ไม่ใช้ shadow map)
  - หมุน 360° (ลากเมาส์/นิ้ว, ลูกศร) · ซูม 0.65–2.2× (ล้อเมาส์, สองนิ้ว, ปุ่ม − +, คีย์ + −) · รีเซ็ต (ปุ่ม, คีย์ 0) · หมุนเองช้า ๆ จนผู้ใช้แตะ (reduced-motion = ไม่หมุน) · วาดเฉพาะเมื่อมีการเปลี่ยน หยุดเมื่อพ้นจอ/แท็บซ่อน
  - **ป้ายชัดเจนทุกจุด** (CLAUDE.md ข้อ 4): บนภาพ "โมเดล 3D ตัวอย่าง · ไม่ใช่รูปทรงจริงของรุ่นนี้" · คำอธิบายใต้ภาพ · aria-label ของตัวดู · ไม่มี WebGL → ข้อความแจ้ง (ไม่เอาภาพ 2D มาแสดงแทนในโหมด 3D) · โหลดไม่สำเร็จ → ข้อความ + กดลองใหม่ได้
  - ไฟล์: `public/product.html`, `js/pages/product.js`, `js/core/viewer3d.js` (ใหม่), `css/pages/product.css`, `public/assets/vendor/three/` (ใหม่ + LICENSE MIT)
  - ทดสอบเบราว์เซอร์ (preview + Edge, CSP เต็ม) **39/39**: ไม่โหลด three.js จนกดปุ่ม · โหลดเสร็จ ~0.4 วินาที · ภาพ 3D ไม่ว่าง · ลากหมุนได้เกิน 360° · ล้อเมาส์/ปุ่ม/คีย์บอร์ดซูม + ขีดต่ำสุด/สูงสุด · รีเซ็ต · เปลี่ยนสีระหว่าง 3D · กลับ 2D ลบ canvas · เปิดซ้ำได้ · ทั้ง 4 ประเภท × 3 ธีม · มือถือ 390/320px ลากนิ้วหมุน + สองนิ้วซูม (CDP touch) ปุ่มอยู่ในกรอบ ไม่ล้น · axe โหมด 3D 0 ทั้ง 3 ธีม · ไม่มี WebGL → ข้อความแจ้งและกลับ 2D ได้ · ไม่มี console/CSP error · ตรวจซ้ำ: เพิ่มลงตะกร้า/รายการโปรดระหว่างโหมด 3D ได้ · 2D เอียงดูได้เหมือนเดิม · 12.1 (0 ภาพถูกตัด) · 12.3 ธีมหน้าสินค้า axe 0
  - unit **493/493** (+6 `tests/unit/viewer3d.test.js`: three.js อยู่ในโปรเจกต์ + LICENSE, โหลดแบบ dynamic import เท่านั้น, ป้ายโมเดลตัวอย่าง, ครบ 4 ประเภทของ `silhouetteFor`, ตัวควบคุมครบ, ไม่มี innerHTML/style attribute/eval และ CSP เดิม) · ผ่านทั้งแบบ FORCE_COLOR
  - ข้อจำกัด: รูปทรงเป็นแบบทั่วไปตามประเภท ไม่เหมือนรุ่นจริง (จึงติดป้าย) · ต้องมี WebGL (เบราว์เซอร์ปัจจุบันเกือบทั้งหมดรองรับ)

### Phase 13 — Customer Support Live Chat (คำขอเจ้าของ · 5 ธ.ค. 2026 · ✅ อนุมัติ "ทำได้เลย ขอแค่ไม่ซับซ้อน" · แบ่งขั้นย่อย หยุดรายงานทุกขั้น)
**การตัดสินใจ (5 ธ.ค.)**: Vercel ใช้ polling · เปิด Guest Chat · ใช้ `socket.io` ได้ · **ตัดส่วนเสริมเพื่อความเรียบง่าย**: ไม่มีสถานะ "กำลังพิมพ์", ไม่มีเสียงแจ้งเตือน, ไม่แยก socket server · ลูกค้า 1 คน = 1 ห้องตลอด (ปิดแล้วพิมพ์ใหม่ = เปิดห้องเดิม) จึงไม่ต้องมี `public_id` และตัวนับ unread แยก (คิดจาก last_read_id)
เป้าหมาย: ลูกค้า (สมาชิก + Guest) แชทกับ Admin ในเว็บแบบ real-time · ข้อความเก็บในฐานข้อมูล · Admin มีกล่องแชทในหลังร้าน

**สิ่งที่ตรวจจากระบบเดิม (5 ธ.ค.)**
- `contacts` (ฟอร์มติดต่อ + `/admin/contacts`) เป็นตั๋ว**ตอบครั้งเดียว** (`admin_reply` คอลัมน์เดียว) — ไม่เหมาะเก็บบทสนทนา → แชทใช้ตารางใหม่ **ไม่คัดลอกข้อมูลข้ามกัน** · เชื่อมแค่: ตัวเลขงานรอใน `shell.js` / ภาพรวม, ลิงก์ "ส่งเป็นข้อความถึงร้าน" ใน widget ตอน Admin ออฟไลน์ไปที่ `/contact` เดิม
- Auth: JWT cookie `dx_token` + `token_version` (`server/middleware/auth.js` `resolveUser`) → ใช้ตัวเดียวกันตรวจ socket handshake
- CSP: `connect-src 'self'` (helmet ใน `server/app.js` + `vercel.json`) — WebSocket same-origin ผ่าน `'self'` ในเบราว์เซอร์ปัจจุบัน (CSP3) · client ของ Socket.IO เสิร์ฟจากโดเมนเราเอง (ไม่ใช้ CDN)
- Rate limit (`server/middleware/rateLimit.js`) เป็น in-memory ต่อ instance
- ⚠️ **ข้อจำกัดสำคัญ: เว็บออนไลน์อยู่บน Vercel Functions ซึ่งไม่ค้าง connection → Socket.IO ใช้ไม่ได้บน Vercel** · ใช้ได้เมื่อรัน `npm start` (XAMPP/เครื่อง/โฮสต์ที่รันค้าง) → ออกแบบให้ **REST API เป็นทางหลัก** (ส่ง/บันทึก/ตรวจสิทธิ์ที่เดียว) และ Socket.IO เป็นชั้น "push" เสริม · ถ้าเชื่อม socket ไม่ได้ client สลับเป็น polling REST อัตโนมัติ (เปิดหน้าต่างแชท 4 วิ / ปิด 30 วิ / แท็บซ่อน หยุด)
- DB เจ้าของ MariaDB 10.11 (XAMPP) + TiDB (ออนไลน์) → SQL ต้องรันได้ทั้งคู่ + SQLite (unit) · ไม่ใช้ FULLTEXT (ค้นด้วย LIKE + LIMIT)

**Database — migration `003_live_chat` (up/down ผ่าน `scripts/migrate.js` เดิม · เพิ่มตารางใหม่เท่านั้น ไม่แตะตารางเดิม)**
- `chat_conversations`: `id`, `public_id CHAR(32) UNIQUE` (สุ่ม ใช้ฝั่งลูกค้าแทน id), `user_id NULL` FK users, `guest_name`, `guest_email`, `guest_token_hash CHAR(64) NULL UNIQUE` (SHA-256 ของ token ใน cookie httpOnly `dx_chat`), `status ENUM('unanswered','active','closed')`, `last_message_id`, `last_message_at`, `last_sender ENUM('customer','admin')`, `customer_last_read_id`, `admin_last_read_id`, `admin_unread INT`, `customer_unread INT`, `closed_by`, `closed_at`, `ip_address`, `created_at`, `updated_at` · index `(status, last_message_at)`, `(user_id, status)`
- `chat_messages`: `id BIGINT`, `conversation_id` FK (ON DELETE CASCADE), `sender_type ENUM('customer','admin','system')`, `sender_id NULL`, `body VARCHAR(1000)`, `client_msg_id CHAR(36)` + `UNIQUE (conversation_id, client_msg_id)` (ส่งซ้ำตอนเน็ตหลุด = ไม่ซ้ำ), `created_at` · index `(conversation_id, id)`
- `chat_admin_presence`: `admin_id PK`, `last_seen_at` (สถานะออนไลน์ตอนโหมด polling/Vercel — ออนไลน์ = เห็นภายใน 60 วิ)
- กติกาสถานะ: ห้องใหม่/ลูกค้าพิมพ์หลังปิด → `unanswered` · Admin ตอบ → `active` · Admin ปิด → `closed` · สมาชิกมีห้องเปิดได้ 1 ห้อง (ใช้ `lockMember` ก่อนสร้าง)

**REST API** (`/api/v1` · validator → controller → service · `AppError` / `ok()`)
| Method | Path | สิทธิ์ | หน้าที่ |
|---|---|---|---|
| POST | `/chat/conversations` | สมาชิก / Guest (ชื่อ+อีเมล) | เปิดหรือกลับเข้าห้องเดิม · Guest ได้ cookie `dx_chat` (30 วัน) |
| GET | `/chat/conversation?after=&before=` | เจ้าของห้องเท่านั้น | ข้อความ (ทีละ 50) + สถานะอ่าน · ใช้ทั้งโหลดประวัติและ polling |
| POST | `/chat/messages` | เจ้าของห้อง | ส่ง `{ clientMsgId, body }` |
| POST | `/chat/read` | เจ้าของห้อง | อ่านถึง `lastId` |
| GET | `/chat/status` | ทุกคน | Admin ออนไลน์? + จำนวนยังไม่อ่านของฉัน (badge ปุ่มแชท) |
| GET | `/admin/chat/conversations?status=&q=&page=` | `requireAdmin` | รายการห้อง + ข้อความล่าสุด + unread · ค้นชื่อ/อีเมล/ข้อความ |
| GET | `/admin/chat/conversations/:id/messages?after=&before=` | admin | ประวัติห้อง |
| POST | `/admin/chat/conversations/:id/messages` | admin | ตอบ |
| POST | `/admin/chat/conversations/:id/read` | admin | อ่านแล้ว |
| PATCH | `/admin/chat/conversations/:id` | admin | ปิด/เปิดใหม่ → `admin_activity_logs` (`chat.close`, `chat.reopen`) |
| GET | `/admin/chat/summary` | admin | นับแต่ละสถานะ + unread รวม (badge เมนู) |

**Socket.IO** (`npm start` เท่านั้น · path `/socket.io` · namespace `/chat` · ข้อความ**ส่งผ่าน REST เสมอ** แล้ว server emit หลัง commit — ไม่มีทางส่งข้อความทางที่สองที่ข้ามการตรวจ)
- handshake: อ่าน cookie `dx_token` / `dx_chat` → `resolveUser` เดิม · ไม่ผ่าน = ตัดทันที · server จัด room เอง: ลูกค้า → `conv:<id>` ของตัวเอง, admin → `admins`
- client → server: `admin:watch {conversationId}` / `admin:unwatch` (ตรวจ role ทุกครั้ง) · `chat:typing` (throttle 1 ครั้ง/3 วิ · ไม่บันทึก)
- server → client: `chat:message`, `chat:read`, `chat:status` (ปิด/เปิดห้อง), `chat:typing`, `presence:admins {online}` · admin: `inbox:update {conversationId, preview, unread, status}`
- reconnect: client จำ `lastId` → ต่อติดแล้วเรียก `GET ?after=lastId` เติมช่องว่าง · ทุก 10 นาที/ตอนต่อใหม่ ตรวจ `token_version` ซ้ำ (เปลี่ยนรหัส/ถูกระงับ = ตัด socket) · presence นับ socket ของ admin + `chat_admin_presence`

**Security / Spam**
- parameterized SQL · หน้าเว็บแสดงข้อความด้วย `h()`/textContent เท่านั้น (ไม่ innerHTML) · ตัด control char, trim, 1–1000 ตัวอักษร
- ทุก request/emit ตรวจว่าห้องเป็นของผู้ส่ง (user_id ตรง session หรือ hash token ตรง) — id มาจาก session เท่านั้น · Guest token เดาไม่ได้ (32 byte) เก็บแค่ hash
- ลูกค้าเห็น Admin เป็น "DEXSIN Support" (ไม่ส่งชื่อ/อีเมล Admin) · ลูกค้าไม่เห็นข้อมูลห้องอื่นเลย · Admin เห็นอีเมลลูกค้าเฉพาะใน `/admin/chat`
- rate limit: เปิดห้อง Guest 3/ชม./IP · ส่งข้อความ 8/30 วิ/ห้อง + 60/ชม./IP · socket ต่อ IP ไม่เกิน 10 · body JSON ≤ 4 KB
- Guest ห้องที่ปิดแล้วเกิน 180 วัน ลบใน cron รายวันเดิม (PDPA) — ระบุในหน้า privacy เมื่อมี

**ขั้นย่อย** (หยุดรายงานทุกขั้น)
- **13.1 ฐานข้อมูล + service + REST** ✅ (5 ธ.ค.) — unit **520/520** (+17 `tests/unit/chat.test.js`) · schema 135/136 (ข้อที่ล้ม `reserved = reserve − release − sale` ล้มอยู่ก่อนแล้วโดยไม่เกี่ยวกับ Phase 13) · ทดสอบ API บน preview ผ่าน · integration ใหม่ `tests/integration/chat.test.js` (4 test) รอเจ้าของรัน · `REQUIRED_SCHEMA_VERSION` = 003 → **ต้อง `npm run db:migrate` ทั้ง XAMPP และ TiDB ก่อน deploy** · ไฟล์จริง: `server/routes/chat.routes.js`, `server/validators/chat.js`, `server/realtime/chat-events.js`, limiter ใน `rateLimit.js`, ลบ Guest เงียบ > 90 วันใน `runCommerceJobs` · แผนเดิม: migration 003, `server/services/chat.service.js`, `server/controllers/chat.controller.js`, `server/controllers/admin/chat.controller.js`, `server/routes/chat.routes.js` (+ ผูกใน `routes/index.js`, `routes/admin/index.js`), `server/validators/chat.validator.js`, limiter ใหม่ใน `rateLimit.js`, `database/schema.sql` + `tests/schema` ให้ตรง, cron ลบ Guest เก่า
- **13.2 Widget ฝั่งลูกค้า (polling)** ✅ (5 ธ.ค.) — `js/core/chat-widget.js` + `css/editorial/chat-widget.css` (โหลด CSS จาก JS ไม่ต้องแก้ HTML) · browser **30/30** (preview + Edge): Guest/สมาชิก ส่ง-รับไม่ reload (~3.4 วิ), อ่านแล้ว, badge, ประวัติหลัง reload, เน็ตหลุด→ลองใหม่ไม่ซ้ำ, XSS เป็นตัวอักษร, cookie httpOnly, Esc/focus, axe 0 ทั้ง 3 ธีม, มือถือ 390/320 เต็มจอ ไม่ทับปุ่มเพิ่มลงตะกร้า, ไม่แสดงหน้า checkout/ผู้ดูแล, ไม่มี console/CSP error · แผนเดิม:
  - **แก้หลัง integration 61/63 (5 ธ.ค.)**: `tests/integration/server.test.js` ยังคาด schema `002` → ใช้ `REQUIRED_SCHEMA_VERSION` · `chat.service send()` ล็อกแถวห้องด้วย UPDATE ก่อน INSERT ข้อความ (กัน deadlock บน MySQL เมื่อส่งพร้อมกัน)
  - `public/assets/js/core/chat-widget.js` + `public/assets/css/editorial/chat-widget.css` โหลดจาก `site.js` ทุกหน้าร้าน (ไม่ใช่ admin/Intro/checkout ขั้นชำระ) · ปุ่มลอยมุมขวาล่าง ยกขึ้นเหนือแถบซื้อ sticky บนมือถือด้วยตัวแปร CSS, หน้าต่างเต็มจอบนมือถือ · ฟอร์ม Guest (ชื่อ/อีเมล + ข้อความ PDPA) · เวลา, "ส่งแล้ว/อ่านแล้ว", โหลดประวัติย้อนหลัง, สถานะ Admin ออนไลน์/ออฟไลน์ + ลิงก์ `/contact` · ใช้ token ธีม (ครบ 3 ธีม) · keyboard/ARIA (`role="dialog"`, `aria-live`)
- **13.3 หน้า Admin Live Chat (polling)** ✅ (5 ธ.ค.) — `public/admin/chat.html`, `js/admin/chat.js`, เมนู + badge ใน `shell.js` (`loadChatBadge`), `images/admin/icons/chat.svg`, CSS ท้าย `admin.css` · รายการ 5 วิ / ห้อง 3 วิ · browser **20/20**: แท็บ+จำนวน, badge เมนู, title, XSS เป็นตัวอักษร, ตอบ/ลูกค้าอ่านแล้ว, ห้องย้ายสถานะ, ปิดแชท, ค้นหาข้อความ, ลูกค้าเห็นร้านออนไลน์, มือถือ 390 รายการ↔ห้อง, สมาชิกเข้าไม่ได้, axe 0, ไม่มี console/CSP error · แก้ test เก่า `db-bundle` ที่ล้มเป็นบางครั้ง (เทียบ created_at ข้ามวินาที) · แผนเดิม: `public/admin/chat.html`, `public/assets/js/admin/chat.js`, เพิ่มใน `PAGES` ของ `shell.js` (group ลูกค้า) + `images/admin/icons/chat.svg` + badge unread · 2 คอลัมน์ (รายการ | ห้อง) มือถือสลับเป็นหน้าเดียว · แท็บ ยังไม่ตอบ/กำลังคุย/ปิดแล้ว · ค้นหา · ปิด/เปิดห้อง · ข้อมูลลูกค้า + ลิงก์ไป `/admin/member?id=` (สมาชิก)
- **13.4 Real-time Socket.IO** ✅ (5 ธ.ค.) — dependency `socket.io` 4.8 (+ dev `socket.io-client`) · `server/realtime/chat-socket.js` ผูกใน `bootstrap.startServer` (ล้ม = polling ต่อ) · `js/core/realtime.js` · **socket ส่งแค่สัญญาณ ไม่ส่งเนื้อหา** (หน้าเว็บโหลดผ่าน REST เดิม) · ไม่มี event จาก client · ตรวจ Origin, ≤10 การเชื่อมต่อ/IP, ตรวจ session ซ้ำทุก 5 นาที · มี socket = polling ช้าลงเป็น 30 วิ · API บอก `realtime` → Vercel ไม่โหลด client · preview มี socket (`NO_SOCKET=1` จำลอง Vercel) · unit **530/530** (+5 `tests/unit/chat-socket.test.js`) · browser real-time **8/8** (ข้อความถึง ~50 ms ทั้งสองทาง, อ่านแล้ว, badge, เน็ตหลุดแล้วต่อใหม่ได้ข้อความครบไม่ซ้ำ, ไม่มี CSP error) + 13.2/13.3 ซ้ำ 30/30 + 20/20 (ทั้งมีและไม่มี socket) · integration +1 test · แผนเดิม: dependency ใหม่ `socket.io` (เจ้าของต้อง `npm install`) · `server/realtime/chat-socket.js` ผูกใน `server/bootstrap.js` ตอน listen (Vercel ไม่โหลด) · client โหลด `/socket.io/socket.io.js` แบบ dynamic เฉพาะตอนเปิดแชท/หน้า admin chat · ล้มเหลว → polling · แจ้งเตือนใน title แท็บ + เสียง (ปิดเป็นค่าเริ่มต้น)
- **13.5 ตรวจความปลอดภัย + คู่มือ** ✅ (5 ธ.ค.) — `docs/MANUAL.md` หัวข้อ Live Chat · `docs/INSTALL.md` (อัปเดตเวอร์ชัน: npm install + migration 003 ทั้ง XAMPP/TiDB · ข้อจำกัด: WebSocket หลัง reverse proxy, Vercel = polling) · `docs/DESIGN_SYSTEM_V3.md` หัวข้อ Live Chat · `CLAUDE.md` กติกา Live Chat · test ความปลอดภัยครบตามแผน (unit + browser) · แผนเดิม: ทดสอบทั้งหมดด้านล่าง · `docs/MANUAL.md` (Live Chat), `docs/INSTALL.md` (`npm install`, migration, ข้อจำกัด Vercel), `docs/DESIGN_SYSTEM_V3.md` (widget)

**Test cases**
- unit (`tests/unit/chat.test.js`, SQLite): สร้าง/กลับเข้าห้อง (สมาชิก 1 ห้องเปิด) · Guest token ถูก/ผิด/หมดอายุ · ลูกค้า A อ่าน/ส่ง/mark read ห้อง B → 404 · member เรียก `/admin/chat/*` → 403 · body ว่าง/ยาว 1001/control char → 400 · `client_msg_id` ซ้ำ → คืนข้อความเดิมไม่เพิ่มแถว · สถานะ unanswered→active→closed→(ลูกค้าพิมพ์)→unanswered · unread นับ/ล้างถูก · ค้นหา `%`/`_`/`'` ไม่พัง · payload ฝั่งลูกค้าไม่มีชื่อ/อีเมล Admin · rate limit 429 · หน้าเว็บไม่มี innerHTML/inline style · CSP เดิมไม่ถูกขยาย
- socket (unit, `socket.io-client` เป็น devDependency): ไม่มี cookie/cookie ผิด → ถูกตัด · ลูกค้า A ไม่ได้รับ event ห้อง B · member ส่ง `admin:watch` → ถูกปฏิเสธ · ส่ง REST แล้ว admin ได้ `inbox:update` + ลูกค้าได้ `chat:message` · เปลี่ยนรหัสผ่าน → socket ถูกตัด
- integration (`tests/integration/chat.test.js`, MariaDB/TiDB): migration 003 up/down/up · flow ลูกค้า↔admin ครบ · ส่งพร้อมกัน 20 ข้อความ ลำดับ/จำนวนถูก · สมาชิกเปิดห้องพร้อมกัน 2 request ได้ 1 ห้อง · ลบ Guest เก่าใน cron
- browser (preview + Edge): ปุ่มลอยทุกหน้าร้าน ไม่บังปุ่มเพิ่มลงตะกร้า/ซื้อ (390/320/1440px) · สมาชิก + Guest ส่ง/รับ 2 แท็บ ไม่ reload · อ่านแล้วขึ้น · reload แล้วประวัติยังอยู่ · ตัดเน็ต (`API_FAIL`/offline) แล้วต่อกลับ ข้อความไม่หายไม่ซ้ำ · ข้อความ `<img src=x onerror=…>` แสดงเป็นตัวอักษร · Admin แท็บสถานะ/ค้นหา/ปิดห้อง · axe 0 ทั้ง 3 ธีม + หลังร้าน · ไม่มี console/CSP error

**Acceptance criteria**
1. ลูกค้า (สมาชิก/Guest) ส่งข้อความ → Admin เห็นภายใน ≤ 1 วิ (`npm start`, socket) / ≤ 5 วิ (Vercel, polling) โดยไม่ reload และกลับกัน
2. ข้อความทุกข้อความอยู่ใน DB · ปิด/เปิดเบราว์เซอร์ใหม่แล้วเห็นประวัติเดิม (Guest ผ่าน cookie เดิม)
3. ลูกค้าเข้าถึงห้องอื่นไม่ได้ทุกช่องทาง (REST + socket) · มีแต่ Admin ที่เปิด `/admin/chat` ได้
4. เน็ตหลุดแล้วต่อใหม่ ไม่มีข้อความหาย/ซ้ำ · Admin เห็นสถานะ unread/unanswered ถูกต้อง
5. ไม่มี XSS, SQL เป็น parameterized, rate limit ทำงาน, CSP ไม่ต้องผ่อน
6. widget ไม่บังปุ่มซื้อ รองรับมือถือ/เดสก์ท็อป ครบ 3 ธีม · ระบบเดิมทั้งหมดผ่าน (unit + integration เดิมไม่ล้ม)

**ต้องให้เจ้าของตัดสินใจก่อนเริ่ม**: (1) ยอมรับ polling บน Vercel หรือจะแยก socket server ไปโฮสต์ฟรีที่รันค้าง (เช่น Render — ต้องตั้ง CORS/cookie ข้ามโดเมน งานเพิ่ม) · (2) เปิด Guest Chat หรือไม่ · (3) อนุมัติ dependency ใหม่ `socket.io` (+ devDependency `socket.io-client` สำหรับทดสอบ)

## สิ่งที่รอจากเจ้าของร้าน
- **Phase 12**: ดูหน้าจริงของธีม Obsidian Luxe / Ivory Editorial และโหมด 3D หน้าสินค้า · ส่งภาพที่ 1 และ 2 (ยังไม่ได้แนบมา) · ไฟล์ .glb ของรุ่นจริง (ถ้าต้องการให้ 3D เป็นรูปทรงจริงในอนาคต — ตอนนี้ไม่จำเป็น)
- รูปสินค้าจริง (ตอนนี้เป็นภาพวาดแทน ติดป้าย "ภาพตัวอย่าง")
- โลโก้ไฟล์ vector ที่สะกดถูก (ไฟล์ปัจจุบันอ่านว่า "Snoaker")
- ข้อมูลร้าน: ที่อยู่ เบอร์ อีเมล แผนที่ social media, เนื้อหา About Us, ทีมงาน, ภาพร้าน
- บัญชีธนาคาร / PromptPay จริง (ตอนนี้ seed เป็นตัวอย่าง และหน้าเว็บแจ้ง "ห้ามโอนเงินจริง")
- ไฟล์เพลง Intro ที่ร้านมีสิทธิ์ใช้ (อัปโหลดเองที่ ตั้งค่าร้าน → Intro และเพลง)
- ค่า SMTP ของผู้ให้บริการอีเมลที่เลือก (ระบบพร้อมแล้ว — ใส่ใน `.env` ตาม `docs/INSTALL.md` หัวข้อ 5.5)

## ข้อมูลตัวอย่างในระบบ (ห้ามนำไปอ้างว่าเป็นของจริง)
ราคา, สต็อก, คำอธิบาย, ชื่อคู่สี, โปรโมชั่น, ของรางวัล, บัญชีธนาคาร, ที่อยู่/เบอร์ร้าน, ธุรกรรมใน `demo.sql`
