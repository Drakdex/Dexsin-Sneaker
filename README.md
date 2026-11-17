# DEXSIN SNEAKER

Premium multi-brand sneaker e-commerce — **Node.js + Express + MySQL + HTML/CSS/Vanilla JS**

> สถานะ: **Phase 1–9 เสร็จ** — server, ฐานข้อมูล, Design System **v3 Aura (โทนม่วงดำ)**, Cinematic Intro, หน้าร้านและระบบสินค้า, สมาชิก, ตะกร้า/รายการโปรด/สั่งซื้อ/ชำระเงิน/จองลองที่ร้าน/แลกคะแนน, ติดต่อ/เกี่ยวกับเรา, **แผงผู้ดูแล (Admin Dashboard)**
> Phase 9 (รายงาน): ยอดขาย · สินค้าขายดี · คำสั่งซื้อ · การจอง · สมาชิก — กราฟ + CSV ทุกรายงาน (ยืนยันบน MySQL แล้ว 48/48)
> **คู่มือ: `docs/INSTALL.md` (ติดตั้ง · นำขึ้นใช้งานจริง · สำรองข้อมูล · แก้ปัญหา) · `docs/MANUAL.md` (ใช้งานหลังร้านสำหรับเจ้าของร้าน/พนักงาน)**
> เอกสาร: `docs/ROADMAP.md` (สถานะ + งานค้าง) · `CLAUDE.md` (context สำหรับ Claude Code) · `docs/context/` (ข้อกำหนดต้นฉบับ) · `docs/ARCHITECTURE.md` · `docs/DATABASE.md` · `docs/DESIGN_SYSTEM_V3.md` (+ v2) · `docs/INTRO.md` · `docs/API.md` · `tools/README.md`

## ความต้องการของระบบ

- Node.js **22.13+** (แนะนำ 22 LTS หรือ 24 LTS)
- **MySQL 8.0.16+** หรือ **MariaDB 10.4+** (XAMPP 8.x ใช้ได้) — ต้องรองรับ CHECK constraint

## ติดตั้งครั้งแรก

> `package-lock.json` จะถูกสร้างเมื่อรัน `npm install` ครั้งแรก — ควร commit ไฟล์นี้เข้า git เพื่อล็อกเวอร์ชัน package

```bash
npm install
npm run setup:env          # สร้าง .env พร้อม JWT_SECRET แบบสุ่ม
# แก้ .env: DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME (XAMPP: root / รหัสผ่านว่าง)
npm run db:init:demo       # สร้างฐานข้อมูล + schema + ข้อมูลตัวอย่าง + ธุรกรรมตัวอย่าง
npm run db:check           # ตรวจฐานข้อมูลจริง ต้องขึ้น ✅
```

ใช้ `npm run db:init` แทน หากไม่ต้องการธุรกรรมตัวอย่าง (คำสั่งซื้อ/การจอง/คะแนน)

## เปิด server

```bash
npm start          # หรือ npm run dev (restart อัตโนมัติเมื่อแก้ไฟล์)
```

- Intro: http://localhost:3000 — เล่น Cinematic Intro ทุกครั้งที่เปิดเว็บใหม่ (แท็บ/หน้าต่างใหม่) ก่อนเข้าหน้าแรก · ในแท็บเดิมไม่เล่นซ้ำ (ดูซ้ำ: http://localhost:3000/?intro=1)
- หน้าแรก: http://localhost:3000/home
- สินค้าทั้งหมด + ค้นหา/กรอง: http://localhost:3000/shop
- หน้าสินค้า: http://localhost:3000/product?slug=nike-air-force-1-07
- Design System v2: http://localhost:3000/design-system (v1 เดิม: /design-system-legacy)
- สมาชิก: http://localhost:3000/login · /register · /forgot-password · /account
  - บัญชีทดสอบ: `member@dexsin.local` / `Member@2026` (มีคะแนนและประวัติจาก demo) · `admin@dexsin.local` / `Admin@2026`
  - **อีเมล**: ใส่ค่า SMTP ใน `.env` (`docs/INSTALL.md` หัวข้อ 5.5) แล้วระบบส่งลิงก์ลืมรหัสผ่าน + แจ้งสถานะคำสั่งซื้อ/การจองให้ลูกค้า · ยังไม่ตั้งค่า: ลิงก์ตั้งรหัสใหม่แสดงในหน้าต่าง terminal ที่รัน `npm start` (เฉพาะโหมดพัฒนา)
- ตะกร้า / ชำระเงิน / คำสั่งซื้อ: http://localhost:3000/cart · /checkout · /order?no=… · ประวัติคำสั่งซื้อ การจอง รายการโปรด แลกคะแนน อยู่ใน /account
  - **การชำระเงินเป็นระบบจำลอง** (`payment.demo_mode = true`): "บัตรเครดิต (จำลอง)" ไม่ตัดเงินจริง · บัญชีธนาคารใน seed เป็นตัวอย่าง — หน้าเว็บแจ้ง "ห้ามโอนเงินจริง" จนกว่าจะตั้งค่าบัญชีจริงและปิดโหมดทดลอง
  - โอนเงิน → แนบสลิป → สถานะ "รอร้านตรวจสอบ" → ผู้ดูแลเปิดสลิปและอนุมัติ/ปฏิเสธที่ `/admin/orders`
  - ไม่ชำระภายใน 24 ชม. (`order.payment_window_hours`) ระบบยกเลิกและคืนสต็อกอัตโนมัติ
  - ทดสอบสิทธิ์วันเกิดด้วย `birthday@dexsin.local` (ส่วนลด 15% ใช้ร่วมกับรหัสส่วนลดไม่ได้ + โบนัส 200 คะแนนเมื่อชำระ)
- ติดต่อเรา / เกี่ยวกับเรา: http://localhost:3000/contact · /about (ข้อมูลร้านที่ยังไม่ได้ตั้งค่าแสดงป้าย "รอข้อมูลจริง")
- ภาพสินค้าตอนนี้เป็น **ภาพวาดแทน** (ติดป้ายทุกจุด) — อัปโหลดรูปจริงได้ที่ `/admin/products` แล้วหน้าร้านแสดงรูปจริงแทนอัตโนมัติ

### แผงผู้ดูแล (Admin) — http://localhost:3000/admin/
เข้าสู่ระบบด้วย `admin@dexsin.local` / `Admin@2026` (บัญชีสมาชิกเข้าไม่ได้ · ทุก API `/api/v1/admin/*` ตรวจสิทธิ์ผู้ดูแล)

| เมนู | ทำอะไรได้ |
|---|---|
| ภาพรวม | งานที่ต้องทำวันนี้ (สลิปรอตรวจ, คำสั่งซื้อรอจัดเตรียม, การจองวันนี้, SKU ใกล้หมด, ข้อความใหม่ ฯลฯ) + กราฟรายได้ 14 วัน |
| รายงาน | 5 แท็บ ใช้ช่วงวันที่ร่วมกัน · **ยอดขาย**: รายได้/คำสั่งซื้อ/ค่าเฉลี่ย เทียบช่วงก่อน ตามช่องทางและวิธีชำระ (ยอดบัตรจำลองแสดงแยกว่าไม่ใช่เงินจริง) · **สินค้าขายดี**: อันดับรุ่น แบรนด์ หมวดหมู่ ไซซ์ SKU · **คำสั่งซื้อ**: ตามสถานะ อัตราชำระ/ยกเลิก เหตุผลยกเลิก · **การจอง**: อัตรามารับ ช่วงเวลา วันในสัปดาห์ สินค้าที่จองมาก · **สมาชิก**: สมัครใหม่ ผู้ซื้อครั้งแรก/เดิม อัตราซื้อซ้ำ คะแนน ลูกค้ายอดสูงสุด · ทุกรายงานดาวน์โหลด CSV ได้ (เปิดใน Excel ได้) |
| คำสั่งซื้อ | ดูสลิป → อนุมัติ/ปฏิเสธ · ยกเลิก (ยังไม่ชำระ) · จัดเตรียม → จัดส่ง (เลขพัสดุ) → ได้รับ → สำเร็จ · คืนเงิน (ชำระแล้ว — คืนสต็อก หักคะแนน คืนสิทธิ์โค้ด) |
| การจองลองที่ร้าน | ยืนยัน → พร้อมให้ลอง → ลูกค้ารับ (สร้างคำสั่งซื้อรับที่ร้าน + ตัดสต็อก + คะแนน) · ยกเลิก / ไม่มารับ |
| สินค้า · สต็อก · แบรนด์/หมวด · แบนเนอร์ | สินค้า สี ไซซ์ (SKU) รูปแยกตามสี · เติม/ปรับสต็อกพร้อมประวัติ · แบนเนอร์หน้าแรก |
| สมาชิก · โปรโมชั่น · คะแนนและของรางวัล · รายการแลก | ระงับ/เปิดบัญชี ปรับคะแนน · รหัสส่วนลดพร้อมเงื่อนไข · เงื่อนไขคะแนน สิทธิ์วันเกิด ของรางวัล |
| ข้อความติดต่อ · เนื้อหาหน้าเกี่ยวกับเรา · ตั้งค่าร้าน | ตอบ/ติดตามข้อความ · ประวัติร้าน ทีมงาน ภาพร้าน · ข้อมูลติดต่อ เวลาทำการ บัญชีรับโอน ค่าส่ง การจอง |
| ผู้ดูแลระบบ | ให้สิทธิ์ผู้ดูแลแก่สมาชิกที่สมัครแล้ว · ถอนสิทธิ์ (ออกจากระบบทันที · ต้องเหลืออย่างน้อย 1 คน) |
| บันทึกการทำงาน | ทุกการเปลี่ยนแปลงโดยผู้ดูแล (แก้/ลบไม่ได้) |

> ก่อนเปิดร้านจริง: ตั้งข้อมูลติดต่อ บัญชีธนาคาร/PromptPay ที่ `/admin/settings` แล้วปิด "โหมดชำระเงินจำลอง" (ระบบไม่ยอมให้ปิดถ้ายังไม่มีบัญชีจริง) · ใส่ค่า SMTP เพื่อส่งอีเมลถึงลูกค้า · checklist เต็มที่ `docs/INSTALL.md` หัวข้อ 4
> คะแนนหมดอายุถูกตัดอัตโนมัติ (ทุก 5 นาที) · คืนเงิน = ระบบบันทึกและย้อนสต็อก/คะแนน แต่ร้านโอนเงินคืนเอง
- Health check: http://localhost:3000/api/v1/health → ต้องได้ `"status": "ok"` และ `"schema": { "ok": true, "current": "002" }`
- หยุด server: `Ctrl + C`

### เชื่อมต่อ MySQL ผ่าน XAMPP

1. เปิด XAMPP Control Panel → Start **MySQL**
2. ค่าใน `.env`: `DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_USER=root`, `DB_PASSWORD=` (ว่าง)
3. `npm run db:init:demo` จะสร้างฐานข้อมูล `dexsin_sneaker` ให้เอง (utf8mb4)
4. ดูข้อมูลได้ที่ http://localhost/phpmyadmin

## มีฐานข้อมูลเดิมอยู่แล้ว (อัปเกรดโดยไม่ลบข้อมูล)

```bash
npm run db:migrate:status
npm run db:migrate -- --backup     # สำรองด้วย mysqldump ก่อน แล้วรัน migration ที่ค้าง
npm run db:check
```

`db:init` จะ **หยุดเอง** ถ้าฐานข้อมูลมีตารางอยู่แล้ว เพื่อป้องกันข้อมูลหาย (ล้างทั้งหมดต้องใช้ `--force` และพิมพ์ชื่อฐานข้อมูลยืนยัน)

### กู้คืน migration

MySQL ทำ DDL แบบ auto-commit — ถ้า migration ล้มกลางทาง ให้นำเข้าไฟล์ใน `storage/backups/` (หรือไฟล์ที่ Export จาก phpMyAdmin) แล้วแก้สาเหตุก่อนรันใหม่ ย้อนเวอร์ชันได้ด้วย `npm run db:migrate:down -- <version>` (ทีละขั้นจากล่าสุด, มี guard ป้องกันข้อมูลธุรกิจหาย)

## ทดสอบระบบ

| คำสั่ง | ต้องมี MySQL | ผลล่าสุด |
|---|---|---|
| `npm test` | ไม่ (ต้อง `npm install`) | unit 245 tests (7 ข้ามถ้ายังไม่ npm install) |
| `npm run test:integration` | ใช่ | 34 tests — server จริง + MySQL จริง + API สินค้า + สมาชิก + ตะกร้า/สั่งซื้อ (รวมแย่งชิ้นสุดท้ายพร้อมกัน) + หน้าเว็บ |
| `npm run test:schema` | ไม่ | 132/132 |
| `npm run db:check` | ใช่ | ผ่าน (MariaDB 10.11.16) |
| `npm run test:stock-race` | ใช่ | ผ่าน (MariaDB 10.11.16) |

## บัญชีทดสอบ (จาก seed — เปลี่ยนก่อนใช้งานจริง)

| อีเมล | รหัสผ่าน | สิทธิ์ |
|---|---|---|
| admin@dexsin.local | Admin@2026 | Admin |
| member@dexsin.local | Member@2026 | Member |
| birthday@dexsin.local | Member@2026 | Member (วันเกิด = วันที่ติดตั้ง ใช้ทดสอบสิทธิ์วันเกิด) |

## ข้อมูลตัวอย่าง

ราคา, สต็อก, คำอธิบาย, ชื่อคู่สี, โปรโมชั่น, ของรางวัล **เป็นข้อมูลตัวอย่าง** · ไม่มีรูปสินค้า/โลโก้แบรนด์ (ต้องอัปโหลดภาพจริง) · ที่อยู่ เบอร์โทร บัญชีธนาคาร ประวัติร้าน ทีมงาน เป็น placeholder

## โครงสร้างโปรเจกต์ (ปัจจุบัน)

```
dexsin-sneaker/
├── CLAUDE.md                      context + กติกาสำหรับ Claude Code
├── database/
│   ├── schema.sql                 โครงสร้าง v2 (ติดตั้งใหม่)
│   ├── seed.sql                   ข้อมูลตั้งต้น + แคตตาล็อกตัวอย่าง
│   ├── demo.sql                   ธุรกรรมตัวอย่าง (ไม่บังคับ)
│   └── migrations/                001_color_variants, 002_catalog_taxonomy (.up / .down)
├── docs/
│   ├── ROADMAP.md                 สถานะ 10 Phase / 20 ระบบ + งานค้าง
│   ├── context/                   ข้อกำหนดต้นฉบับจากเจ้าของโปรเจกต์
│   ├── API.md                     REST API ทุก Phase
│   ├── DESIGN_SYSTEM_V2.md        Design System ปัจจุบัน (Editorial)
│   ├── ARCHITECTURE.md            สถาปัตยกรรม backend, response format, ความปลอดภัย, การทดสอบ
│   ├── DATABASE.md                เอกสารฐานข้อมูล + สัญญาการตัดสต็อก
│   ├── DESIGN_SYSTEM.md           สี ฟอนต์ คอมโพเนนต์ กติกาเขียนหน้าเว็บ
│   ├── INTRO.md                   ลำดับ Intro, Layered Visual, การรองรับทุกอุปกรณ์
│   ├── er-diagram.mmd             ER Diagram ทั้งระบบ (Mermaid)
│   └── er-diagram-core.svg        ER แกนสินค้า–สี–ไซซ์–สต็อก
├── public/                        Frontend (HTML/CSS/Vanilla JS)
│   ├── index.html                 Cinematic Intro (/)
│   ├── home.html, shop.html, product.html   หน้าร้าน (Phase 5)
│   ├── login / register / forgot-password / reset-password / account .html   สมาชิก (Phase 6)
│   ├── cart.html, checkout.html, order.html   ตะกร้า / ชำระเงิน / คำสั่งซื้อ (Phase 7)
│   ├── design-system.html         Design System v2 (Editorial)
│   ├── design-system-legacy.html  Design System v1 (Phase 3)
│   ├── 404.html                   หน้าไม่พบ
│   └── assets/
│       ├── css/                   tokens, base, layout, components, pages/
│       ├── js/core/               dom, api, ui, forms, motion, particles
│       ├── js/pages/              สคริปต์เฉพาะหน้า
│       └── images/brand/          โลโก้, สัญลักษณ์, favicon
├── scripts/
│   ├── setup-env.js · db-init.js · migrate.js · db-check.js · test-stock-race.js
│   └── lib/                       sql-file, db-connect, integrity-checks, cli
├── server/
│   ├── server.js                  จุดเริ่มต้น (npm start) + graceful shutdown
│   ├── bootstrap.js               startServer / stopServer + ตรวจ DB และ schema version
│   ├── app.js                     Express app (helmet/CSP, CSRF origin guard, rate limit, static)
│   ├── config/                    env.js, database.js, constants.js
│   ├── controllers/               health, catalog, auth, commerce
│   ├── services/                  catalog, auth, account, cart, checkout, booking, rewards, inventory, pricing, settings, mailer
│   ├── validators/                catalog, auth, commerce
│   ├── middleware/                auth, validate, originGuard, rateLimit, requestContext, errorHandler, upload
│   ├── routes/                    index, health, catalog, auth, commerce
│   └── utils/                     AppError, asyncHandler, password (scrypt), token (JWT), validator, sanitize, fileType, response
├── tests/
│   ├── unit/                      unit tests (node:test)
│   ├── integration/               server + MySQL จริง
│   ├── helpers.js                 mock req/res สำหรับทดสอบ middleware
│   └── schema/                    ชุดทดสอบ schema + migration (SQLite) และ fixtures/v1
├── tools/                         preview server (SQLite, ไม่ต้องมี MySQL), Playwright e2e, page-shell.py
├── uploads/                       รูปภาพสาธารณะ (gitignored)
└── storage/private/               สลิปการโอนเงิน — ไม่เปิดผ่านเว็บ
```
