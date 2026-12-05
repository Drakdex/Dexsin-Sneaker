# CLAUDE.md — DEXSIN SNEAKER

Context สำหรับ Claude Code (อ่านไฟล์นี้ก่อนเริ่มงานทุกครั้ง) · สถานะและงานค้าง: `docs/ROADMAP.md`
คู่มือผู้ใช้: `docs/INSTALL.md` (ติดตั้ง/production/สำรองข้อมูล) · `docs/MANUAL.md` (หลังร้าน) — เพิ่ม/เปลี่ยนฟีเจอร์ที่ผู้ใช้เห็น ต้องอัปเดตคู่มือด้วย
ข้อกำหนดต้นฉบับจากเจ้าของโปรเจกต์: `docs/context/` (ถือเป็นข้อกำหนดหลัก — ถ้าขัดกับไฟล์อื่น ให้ยึด docs/context)

## โปรเจกต์
ร้านรองเท้าหลายแบรนด์ (Nike, Adidas, Jordan, New Balance, ASICS, Puma, Converse, Vans, Timberland) — เว็บ E-Commerce ที่ใช้งานได้จริงบน localhost และต่อยอดเป็นธุรกิจจริงได้
ต้องมีครบ 20 ระบบตาม `docs/context/SYSTEM_REQUIREMENTS.md` และทุกระบบต้องเชื่อมข้อมูลกัน (สั่งซื้อ → ตัดสต็อกตามสี×ไซซ์ → คะแนน → รางวัล)

## Stack (ห้ามเปลี่ยน)
- Frontend: HTML5 + CSS3 + **Vanilla JS (ES modules)** — ห้าม React / Vue / Angular / Next.js / TypeScript
- Backend: Node.js ≥ 22.13 + Express 4 · Database: MySQL 8 / MariaDB 10.11 (เจ้าของใช้ XAMPP)
- Auth: JWT ใน cookie httpOnly `dx_token` (+ `token_version` สำหรับเพิกถอน) · รหัสผ่าน scrypt · Upload: multer · กราฟ (Phase 9): Chart.js

## คำสั่ง
```bash
npm install && npm run setup:env      # สร้าง .env (แก้ DB_* ให้ตรง XAMPP)
npm run db:init:demo                  # สร้างฐานข้อมูล + seed + demo
npm start                             # http://localhost:3000
npm test                              # unit (ไม่ต้องมี MySQL — ใช้ node:sqlite)
npm run test:integration              # Express + MySQL จริง
npm run test:schema                   # schema + migration 132 checks
node tools/preview/preview-server.js  # หน้าเว็บ + API จริงบน SQLite ที่ :4173 (ไม่ต้องมี MySQL) — ดู tools/README.md
```

## กติกาของเจ้าของโปรเจกต์ (สำคัญ)
1. ห้ามเริ่มโปรเจกต์ใหม่ ห้ามลบไฟล์/ระบบเดิม ห้ามทำให้ระบบที่เสร็จแล้วเสีย · แก้ไฟล์ core ของ backend เฉพาะเมื่อจำเป็น
2. ทำตาม Phase ทีละขั้น ห้ามข้ามขั้น · ก่อนเริ่มแต่ละ Phase วางแผนสั้น ๆ · จบแล้ว **ทดสอบจริงก่อนไปต่อ**
3. ทุกปุ่มต้องทำงานจริง (ห้ามมีปุ่มที่ไม่มีฟังก์ชัน) · ทุกฟอร์มต้อง validate ทั้งหน้าเว็บและ server · มี loading / error state
4. **ห้ามสร้างข้อมูลแล้วอ้างว่าเป็นของจริง** — ข้อมูลตัวอย่างต้องติดป้าย, ภาพแทนต้องมีป้าย "ภาพตัวอย่าง", ระบบจำลองต้องบอกว่าจำลอง (เช่น `payment.demo_mode`) · ไม่มีโมเดล 3D จริง → ใช้ Layered Visual และห้ามเรียกว่าโมเดล 3D · โหมด "ดูสินค้าแบบ 3D" หน้าสินค้า (Phase 12.4, เจ้าของเลือก 5 ธ.ค. 2026) เป็นรองเท้า 3D ที่สร้างจากโค้ดตามประเภท + สี (`js/core/viewer3d.js`) ต้องติดป้าย "โมเดล 3D ตัวอย่าง · ไม่ใช่รูปทรงจริงของรุ่นนี้" เสมอ
5. ความปลอดภัย: parameterized SQL เท่านั้น, ไม่ใช้ innerHTML (ใช้ `h()` จาก `public/assets/js/core/dom.js`), CSP ไม่มี inline script/style attribute (ตั้ง style ผ่าน CSSOM), ตรวจสิทธิ์ทุก route, ห้ามมี secret/credential ในฝั่งหน้าเว็บ, user id มาจาก session เท่านั้น
6. การรายงานผล: สั้น เป็นภาษาไทย — ไฟล์ที่สร้าง/แก้ (พร้อม path), ผลทดสอบ, งานที่เหลือ · ข้อมูล/ไฟล์ที่ขาดให้บอกตรง ๆ

## โครงสร้างและแนวทางโค้ด
- `server/services/*` เป็น factory รับ `db = { query, queryOne, withTransaction }` → ทดสอบบน SQLite ได้ (`tests/helpers-sqlite.js`)
  - SQL ต้องรันได้ทั้ง MySQL และ SQLite: ห้ามใช้ `NOW()`, `LEAST()`, `ON DUPLICATE KEY` ใน service — คิดเวลาใน JS ด้วย `server/utils/storeTime.js` (เวลาร้าน +07:00)
  - ซ้ำ UNIQUE → `error.code === 'ER_DUP_ENTRY'` (helper SQLite เลียนแบบให้)
- สต็อก: `available = quantity_on_hand - quantity_reserved` · เปลี่ยนสต็อกผ่าน `server/services/inventory.js` เท่านั้น (`reserve` / `release` / `sell` ภายใน transaction, UPDATE แบบมีเงื่อนไข เรียงตาม variant_id, บันทึก `inventory_movements`)
- ชำระเงินสำเร็จ → `checkout.markPaid(tx, orderId, { by })` (ตัดสต็อก, sold_count, คะแนน, โบนัสวันเกิด) — Admin Phase 8 ต้องเรียกตัวนี้ ห้ามเขียนซ้ำ
- ยกเลิกคำสั่งซื้อ → `checkout.cancelOrder(tx, order, { by, reason })` · ปิดการจอง → `bookings.close(tx, booking, { status, from })`
- คืนเงินคำสั่งซื้อที่ชำระแล้ว → `admin/orders.service refund()` (`inventory.returnStock` + `reversal` คะแนน) · คะแนนหมดอายุ → `points-expiry.service` (`expireUserTx` ใน transaction ที่ lockMember แล้ว)
- อีเมลถึงลูกค้า → `notifier.order/booking/contactReply` เรียก**หลัง commit**แบบไม่รอผล (`.catch(() => {})`) — ห้ามให้อีเมลทำให้งานหลักล้ม · เนื้อหาใน `mail-templates.js` (escape ทุกค่า) · ไม่ตั้ง SMTP = ไม่ส่ง
- Live Chat (Phase 13): ส่งข้อความผ่าน REST `/api/v1/chat/*` + `/admin/chat/*` เท่านั้น (`chat.service.js`) → controller emit `chatEvents` หลังบันทึก → `server/realtime/chat-socket.js` (เฉพาะ `npm start`) ส่งแค่สัญญาณให้หน้าเว็บโหลดใหม่ ห้ามส่งเนื้อหาข้อความทาง socket · ห้องลูกค้ามาจาก session/cookie `dx_chat` เท่านั้น
- คำขอพร้อมกัน: ถ้า transaction ตรวจแบบ "นับก่อนแล้วค่อยเพิ่ม" (COUNT → INSERT เช่นสิทธิ์ต่อคน ความจุช่วงเวลา) ต้องเรียก `lockMember(tx, userId)` / `lockBookingSlots(tx)` จาก `server/services/locks.js` เป็น**คำสั่งแรก**ของ transaction · การนับที่ตัดด้วย UPDATE แบบมีเงื่อนไข (คะแนน สต็อก used_count) ปลอดภัยอยู่แล้ว · ทดสอบจริงบน MySQL ใน `tests/integration/race.test.js`
- Route → validator (`server/validators/*`, `v.*` จาก `server/utils/validator.js`) → controller → service · error ใช้ `AppError.*` · response ใช้ `ok()` / `created()`
- หน้าเว็บ: ไฟล์ `public/<page>.html` เสิร์ฟที่ `/<page>` · สคริปต์ `public/assets/js/pages/<page>.js` · module กลางใน `js/core/`
- หน้าใหม่ใช้โครง header/drawer/footer เดียวกัน — สร้างด้วย `tools/page-shell.py` (`page(path, title, desc, page_css, js, current, main)`) หรือคัดลอกจากหน้าที่มีอยู่

## Design System v3 (Aura) — `docs/DESIGN_SYSTEM_V3.md` (คำสั่งเจ้าของ: `docs/context/DESIGN_DIRECTION_V3_AURA.md`)
แนวคิด "รองเท้าบนแท่นแสง" — พื้นดำลึก สินค้าเป็นพระเอก แสง aura ม่วง → น้ำเงินไฟฟ้าเรืองจากหลัง/ใต้รองเท้า · ตัวอักษร เส้น ช่องว่างยังเรียบและคม (โครง layout ต่อยอดจาก v2 Editorial — `docs/DESIGN_SYSTEM_V2.md`)
- สี **โทนม่วงดำ** (เจ้าของขอเพิ่มรอบที่ 2 — ไม่ใช้แสงน้ำเงิน/ฟ้า): void `#050408`, พื้นรอง `#0C0912`, ผิว `#15111D`, ตัวอักษร `#F5F3FF` / รอง `#A1A1AA`, ม่วง `#8B5CF6` / นีออน `#A855F7` / ไฟฟ้า `--ed-violet #7C3AED` / ลึก `--ed-plum #3B0764` / ประกาย `--ed-lilac #E9D5FF`, `--aura-1/2/3`
- **ธีม 3 แบบ (Phase 12.3)**: `<html data-theme="purple-night|obsidian-luxe|ivory-editorial">` ตั้งโดย `js/core/theme-boot.js` ใน `<head>` ทุกหน้าร้าน (ไม่ใช่ admin/Intro) · CSS ใหม่ใช้ token เท่านั้น (`--ed-carbon` = พื้น, `--ed-ivory` = ตัวอักษร, `rgba(var(--ed-fg-rgb), a)`) — รายละเอียด `docs/DESIGN_SYSTEM_V3.md` หัวข้อ "ธีมสี 3 แบบ"
- ปุ่มหลักทุกปุ่ม (`.ed-btn` ที่ไม่ใช่ `--line`) ในหน้าที่โหลด `aura.css` เป็นปุ่มแสงม่วงอัตโนมัติ · หน้าอื่นใส่ `.ed-aura--page` ก่อน `<main>` · โหลด `aura.css` เป็นไฟล์ CSS สุดท้าย
- สัญลักษณ์รองเท้า: `images/brand/mark-shoe.svg` (เวกเตอร์ — ใช้แทน PNG ใน Intro และม่านเปลี่ยนหน้า)
- แสงอยู่ใน `css/editorial/aura.css` + `js/core/aura.js` (`initAura`, `initSpotlight`, `startParticles`, `setStageAura`, `flash`, `auraRgba`) · ใช้ gradient/glow ได้ แต่ต้องอยู่หลังหรือใต้สินค้า ไม่ทำให้รก
- Performance: animate เฉพาะ transform/opacity · ชั้น blur นิ่ง · ≤ 3 ชั้น aura ต่อจอ · `[data-aura]` หยุดเมื่อพ้นจอ · มือถือลด blur ปิด particle/spotlight
- Accessibility: prefers-reduced-motion = แสงนิ่ง · ข้อความบนแสงต้องมี scrim (≥ 4.5:1) · focus ring ชัด
- ฟอนต์ Prompt (display) + IBM Plex Sans Thai (body) · class `ed-*` (layout), `cx-*` (commerce), `dx-*` (toast/modal/table จาก ui.js)
- Motion: `data-seq` (reveal เป็นลำดับทีละ section), `data-reveal`, `data-parallax`, `data-magnetic`, `data-tilt3d`, `data-spotlight`, `a[data-cinematic]` (ม่านแสง)
- ห้ามใช้หน้าตาแบบ Dashboard/SaaS template ในหน้าร้าน · หน้า Admin ใช้แบบ "การ์ดม่วงดำ" (เจ้าของเลือก 18 พ.ย. 2026 — `docs/DESIGN_SYSTEM_V3.md` หัวข้อหลังร้าน): ไม่โหลด aura.css, ไม่มี motion ตกแต่ง, เมนู/ไอคอน/ตัวเลขงานรอ/ค้นหาด่วนอยู่ใน `js/admin/shell.js` — หน้า admin ใหม่ต้องเพิ่มใน `PAGES` พร้อม `group` และไฟล์ไอคอน `images/admin/icons/<key>.svg`

## บัญชีทดสอบ (seed)
`admin@dexsin.local / Admin@2026` · `member@dexsin.local / Member@2026` · `birthday@dexsin.local / Member@2026` (วันเกิด = วันที่ติดตั้ง)
