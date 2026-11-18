# DEXSIN SNEAKER — Development Roadmap

อัปเดต: 18 พ.ย. 2026 · เวอร์ชัน **0.8.0** · ย้ายจาก Claude (เว็บ) มาพัฒนาต่อด้วย Claude Code
Design: **v3 Aura โทนม่วงดำ** ทั้งหน้าร้าน + Intro (`docs/DESIGN_SYSTEM_V3.md`) — เจ้าของอนุมัติรอบที่ 1 แล้ว · หลังร้านแบบ "การ์ดม่วงดำ" (18 พ.ย.) · unit **430/430 ผ่าน** (18 พ.ย.) · **Phase 1–11 เสร็จครบ** · งานค้างที่เหลือ = ของจากเจ้าของร้าน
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
| 8 | Admin Dashboard | ✅ เสร็จ (โค้ด + unit + ทดสอบเบราว์เซอร์) — 8.1 ภาพรวม · 8.2 คำสั่งซื้อ/ชำระเงิน · 8.3 การจอง · 8.4 แคตตาล็อก · 8.5 สมาชิก/การตลาด/ข้อความ · 8.6 ตั้งค่าร้าน/About | ✅ 8.1–8.6 ยืนยันบน MySQL (47/47, 17 พ.ย.) |
| 9 | Analytics + Reports | ✅ เสร็จ (โค้ด + unit + ทดสอบเบราว์เซอร์) — 9.1 ยอดขาย/รายได้ · 9.2 สินค้าขายดี/คำสั่งซื้อ/การจอง/สมาชิก (+ CSV ทุกรายงาน) | ✅ 9.1–9.2 ยืนยันบน MySQL (48/48, 17 พ.ย.) |
| 11 | งานค้างหลัง Phase 8 | ✅ เสร็จ (โค้ด + unit) — 11.1 อีเมล SMTP · 11.2 คืนเงินคำสั่งซื้อที่ชำระแล้ว · 11.3 ตัดคะแนนหมดอายุอัตโนมัติ · 11.4 หน้าจัดการผู้ดูแล | ✅ `npm install` + integration ผ่านทั้งหมดบนเครื่องเจ้าของ (18 พ.ย.) |
| 10 | Integration & Testing | ✅ เสร็จ — 10.1 ตรวจความปลอดภัย · 10.2 คำขอพร้อมกัน (แก้ 3 จุด) · 10.3 accessibility (axe 0 ปัญหา) · 10.4 คู่มือ `docs/INSTALL.md` + `docs/MANUAL.md` | ✅ 10.1 `npm test` 390/390 บนเครื่องเจ้าของ (17 พ.ย.) · ✅ 10.2 integration 53/53 บน MySQL (17 พ.ย.) |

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
- ทดสอบ: unit **432/432** (+2 ใน `tests/unit/admin-catalog.test.js`) · เบราว์เซอร์ 10/10 (ลบแบรนด์ว่าง · ลบแบรนด์ที่มีสินค้าพร้อมย้าย · ไม่เลือกปลายทาง → error · สินค้าอยู่ครบ · dialog axe 0) · integration เพิ่มใน `tests/integration/admin.test.js` — **รอเจ้าของรัน `npm run test:integration` บน XAMPP**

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

## สิ่งที่รอจากเจ้าของร้าน
- รูปสินค้าจริง (ตอนนี้เป็นภาพวาดแทน ติดป้าย "ภาพตัวอย่าง")
- โลโก้ไฟล์ vector ที่สะกดถูก (ไฟล์ปัจจุบันอ่านว่า "Snoaker")
- ข้อมูลร้าน: ที่อยู่ เบอร์ อีเมล แผนที่ social media, เนื้อหา About Us, ทีมงาน, ภาพร้าน
- บัญชีธนาคาร / PromptPay จริง (ตอนนี้ seed เป็นตัวอย่าง และหน้าเว็บแจ้ง "ห้ามโอนเงินจริง")
- ไฟล์เพลง Intro ที่ร้านมีสิทธิ์ใช้ (อัปโหลดเองที่ ตั้งค่าร้าน → Intro และเพลง)
- ค่า SMTP ของผู้ให้บริการอีเมลที่เลือก (ระบบพร้อมแล้ว — ใส่ใน `.env` ตาม `docs/INSTALL.md` หัวข้อ 5.5)

## ข้อมูลตัวอย่างในระบบ (ห้ามนำไปอ้างว่าเป็นของจริง)
ราคา, สต็อก, คำอธิบาย, ชื่อคู่สี, โปรโมชั่น, ของรางวัล, บัญชีธนาคาร, ที่อยู่/เบอร์ร้าน, ธุรกรรมใน `demo.sql`
