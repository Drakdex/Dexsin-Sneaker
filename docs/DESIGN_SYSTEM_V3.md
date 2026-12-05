# DESIGN SYSTEM v3 — AURA

> คำสั่งเจ้าของ: `docs/context/DESIGN_DIRECTION_V3_AURA.md` (17 พ.ย. 2026) · มีผลแทนข้อห้ามเรื่อง neon/gradient ใน v2
> โครง layout, ฟอนต์, ระยะ และคลาส `ed-*` ต่อยอดจาก `docs/DESIGN_SYSTEM_V2.md`

## แนวคิด: "รองเท้าบนแท่นแสง"
จุดเด่นเดียวของทุกหน้าคือ **แสง aura ที่โอบรองเท้า** — พื้นดำลึก ตัวสินค้าเป็นพระเอก แสงม่วง → น้ำเงินไฟฟ้า
เรืองจากด้านหลังและใต้รองเท้าเหมือนไฟสตูดิโอ ส่วนอื่น (ตัวอักษร เส้น ช่องว่าง) เรียบและคม ให้แสงดูแพง ไม่รก

## Tokens — `public/assets/css/editorial/tokens.css`
ชื่อตัวแปรเดิมของ v2 คงไว้ (ทุกหน้าใช้อยู่) ค่าเปลี่ยนเป็นชุด v3

| ตัวแปร | ค่า | ใช้กับ |
|---|---|---|
| `--ed-carbon` | `#050408` | พื้นหลัก (void — ดำอมม่วง) |
| `--ed-charcoal` | `#0C0912` | พื้นรอง / เวทีสินค้า |
| `--ed-graphite` | `#15111D` | ผิวยกระดับ |
| `--ed-ivory` | `#F5F3FF` | ตัวอักษรหลัก |
| `--ed-bone` | `#D4D4D8` | lead |
| `--ed-stone` | `#A1A1AA` | ตัวอักษรรอง |
| `--ed-line` / `--ed-line-strong` | `rgba(255,255,255,.10)` / `.26` | เส้น |
| `--ed-purple` / `--ed-neon` | `#8B5CF6` / `#A855F7` | ม่วง |
| `--ed-violet` / `--ed-plum` / `--ed-lilac` | `#7C3AED` / `#3B0764` / `#E9D5FF` | ม่วงไฟฟ้า / ม่วงลึก / ประกาย |
| `--ed-blue` / `--ed-cyan` | `#3B82F6` / `#22D3EE` | คงไว้ตามสเปก แต่ไม่ใช้ในหน้าร้านโทนม่วงดำ |
| `--ed-purple-ink` | `#C4B5FD` | ตัวอักษรม่วงบนพื้นมืด |
| `--ed-violet-deep` → `--ed-blue-deep` | `#7C3AED` → `#4C1D95` | พื้นปุ่มแสง (ตัวอักษรขาวผ่าน AA) |
| `--aura-1/2/3` | ม่วง .55 / ม่วงลึก .5 / ม่วงชมพู .18 | สีแสง |
| `--aura-blur` | 64px (มือถือ 36px) | ความเบลอของชั้นแสง |

คู่สีที่ใช้จริงทุกคู่ผ่าน WCAG AA 4.5:1 — ตรวจใน `tests/unit/editorial.test.js`

## Aura layer — `css/editorial/aura.css` + `js/core/aura.js`
| ส่วน | Markup | หมายเหตุ |
|---|---|---|
| ชั้นแสง | `.ed-aura > .ed-aura__orb--a/--b/--c` | radial + `filter: blur()` + `mix-blend-mode: screen` · a/b หายใจ 8–10 วิ · c = conic หมุนช้า 38 วิ |
| ขอบเขตหยุดนอกจอ | `[data-aura]` | `initAuraPause()` ใส่ `.is-paused` เมื่อพ้นจอ |
| แสงตามเมาส์ | `[data-spotlight] > .ed-spot` | `--mx/--my` (px) ผ่าน `setProperty` ใน rAF · ขยับด้วย transform |
| particle | `canvas[data-particles]` | `startParticles()` ≤ 60 จุด หยุดเมื่อพ้นจอ/ซ่อนแท็บ · เฉพาะเมาส์บนจอ > 720px |
| ปุ่มแสง | `.ed-btn.ed-btn--aura` | ไล่ม่วง → น้ำเงิน · hover = แสงไหลวนรอบขอบ · `flash(button)` = วาบหนึ่งครั้งเมื่อสำเร็จ |
| ตัวเลขตะกร้า | `.ed-bag.is-bump` (จาก `bumpCart`) | วาบแสงเมื่อเพิ่มสินค้า |
| reveal เป็นลำดับ | `section[data-seq]` + `.ed-rise` ในหัวข้อ + `[data-seq-items]` | เส้นแสง → ป้าย → หัวข้อเลื่อนขึ้น → คำอธิบาย → รายการทีละชิ้น → ไฟสตูดิโอบนการ์ดเปิด |

### Hero หน้าแรก
- รองเท้าลอย (`.ed-hero__float`) บน aura 3 ชั้น, เงาสะท้อนบนพื้นมันวาว (`.ed-hero__reflect > .ed-hero__mirror`, aria-hidden), เส้นขอบฟ้าแสงใต้รองเท้า
- หัวข้อ `#hero-name` เป็น gradient text + แถบแสงวิ่งผ่าน (**เฉพาะหัวข้อนี้**) — แถบ blend แบบ overlay บนกล่องดำของหัวข้อ แล้วทั้งหัวข้อ blend แบบ screen ลงฉาก จึงสว่างเฉพาะบนตัวอักษร
- scrim (`.ed-hero__copy::before`, `.ed-hero__side::before`) ใต้ข้อความ ให้คอนทราสต์ ≥ 4.5:1

### การ์ดสินค้า (`productCard` ใน `catalog-ui.js`)
ตอนปกติสงบ · hover/focus: รองเท้ายกลอย + เอียง 3D (`data-tilt3d`), `.ed-tile__aura` สีของรองเท้า (`--tile-aura` จาก `auraRgba(hex)`) เรืองใต้รองเท้า,
`.ed-tile__ring` ขอบแสงวิ่งรอบการ์ด (conic หมุนใต้ mask), spotlight ตามเมาส์ · จอสัมผัส: แสงใต้รองเท้าจาง ๆ ตลอด

### หน้าสินค้า
แท่นแสง (`.pd__pedestal`) ใต้รองเท้า · aura ของเวทีเปลี่ยนตามสีที่เลือก (`setStageAura(stage, hex)` crossfade 2 ชั้นด้วย opacity) · swatch ที่เลือกเรืองตามสี ·
ปุ่ม "เพิ่มลงตะกร้า" เป็นปุ่มแสง

### Motion ทั้งเว็บ (`editorial.css`)
- ม่านเปลี่ยนหน้า `a[data-cinematic]`: ม่านดำมีแถบแสงม่วง-น้ำเงินที่ขอบนำ/ขอบท้าย
- Header: กระจกฝ้า + เส้นแสงบาง ๆ ใต้ header เมื่อเลื่อน · แถบความคืบหน้าไล่ม่วง → น้ำเงิน

## กติกา
- **Performance:** animate เฉพาะ `transform`/`opacity` (ตรวจใน unit test) · ชั้น blur นิ่ง ขยับด้วย transform ทั้งชั้น · ≤ 3 ชั้น aura ต่อจอ · มือถือลด blur ปิด orb ที่ 3, particle และ spotlight
- **Accessibility:** `prefers-reduced-motion` = แสงนิ่ง ไม่มี particle/sweep/การลอย และเนื้อหาไม่ถูกซ่อน · focus ring ยังเห็นชัด
- **CSP:** ไม่มี inline script และไม่มี `style="..."` — ค่าที่เปลี่ยนตามข้อมูลตั้งผ่าน CSSOM (`h(..., { style: { '--x': v } })` หรือ `el.style.setProperty`)
- ภาพแทนยังมีป้าย "ภาพตัวอย่าง" · ภาพซ้อนชั้นห้ามเรียกว่าโมเดล 3D
- Vanilla JS/CSS เท่านั้น ไม่เพิ่ม library

## โทนม่วงดำ (คำขอเจ้าของรอบที่ 2)
ลดน้ำเงิน/ฟ้าออกจากแสงทั้งหมด: `--aura-2` เป็นม่วงลึก `rgba(109,40,217,.5)`, `--aura-3` ประกายม่วงชมพูจาง · พื้นดำอมม่วง (`#050408`, `#0C0912`, `#15111D`) ·
เพิ่ม `--ed-violet #7C3AED`, `--ed-plum #3B0764`, `--ed-lilac #E9D5FF` · ปุ่มแสงไล่ `#7C3AED → #4C1D95` · `--ed-blue`/`--ed-cyan` คงชื่อไว้แต่ไม่ใช้ในหน้าร้าน
(unit test ตรวจว่าไม่มีแสง `rgba(59,130,246…)` / `rgba(34,211,238…)` เหลือ)

## หน้าอื่น ๆ (รอบที่ 2)
- `.ed-aura--page` (2 ชั้น) วางก่อน `<main>` — แสงม่วงด้านบนหลังหัวข้อ, เฟดเข้าด้วย opacity เท่านั้น (ชั้นนี้อิง root จึงห้าม scale ไม่งั้นมือถือล้นแนวนอน), หัวข้อ h1 เลื่อนขึ้นตอนโหลด
- ปุ่มหลักทุกปุ่ม (`.ed-btn` ที่ไม่ใช่ `--line`) เป็นปุ่มแสงอัตโนมัติ รวมปุ่มที่ JS สร้าง · Admin ไม่โหลด `aura.css` (มีสไตล์การ์ดของตัวเอง — หัวข้อ "หลังร้าน" ด้านล่าง)
- กล่องสรุปยอด `.cx-summary` มีเส้นแสงขอบบน · รองเท้าในหน้า login/register ลอยบนแสง · 404 ตัวเลขเส้นขอบม่วง
- `initAura()` ถูกเรียกจาก `initEditorial()` ทุกหน้า (เรียกซ้ำได้)

## Intro (รอบที่ 2)
- สัญลักษณ์รองเท้าวาดใหม่เป็นเวกเตอร์ `images/brand/mark-shoe.svg` (สัดส่วน 277×255 เท่าเดิม) — PNG เดิมเล็กเกินไป ขยายแล้วขอบแตก
- Layered Visual 20 ชั้นห่างกัน 0.9px + ชั้นเรืองหลังสุด (เบลอนิ่ง) → หมุน 360° แล้วด้านข้างเป็นเนื้อเดียว ไม่เป็นขั้นบันได · สีม่วงลึก → ม่วงไฟฟ้า → นีออน, หน้าสุดขาว-ม่วงอ่อน
- แถบแสงบนรองเท้าเลื่อนด้วย transform ใต้ mask เดียวกัน (เดิม animate background-position) · เงาสะท้อนไม่เบลอ (ไม่ต้องคำนวณ blur ใหม่ทุกเฟรม)
- aura 3 ชั้นชุดเดียวกับหน้าร้าน + แท่นแสงใต้รองเท้า · ปุ่ม ENTER เป็นปุ่มแสงที่มีแสงวิ่งรอบขอบตลอด · ไม่ใช่โมเดล 3D

## หลังร้าน (Admin) — "การ์ดม่วงดำ อ่านง่าย" (เจ้าของเลือก 18 พ.ย. 2026)
ยังเป็นหน้าจอทำงาน (ไม่โหลด `aura.css`, ไม่มี particle/motion ตกแต่ง) แต่ใช้การ์ดและแสงม่วงนิ่ง — ทั้งหมดอยู่ใน `css/pages/admin.css` + `js/admin/shell.js`
- **การ์ด:** พื้น `--adm-card #100C17` / hover `--adm-card-2 #171221` · เส้น `--adm-card-line` · มุม `--adm-radius 14px` · ใช้กับการ์ดตัวเลข `.adm-stat`, ตาราง `.adm .dx-table-wrap`, ตัวกรอง `.adm-filters`, กล่องทำงาน `.adm-panel`, กล่องทั่วไป `.adm-card`
- **งานด่วน:** `.adm-stat.is-urgent` (ค่า > 0) = ขอบม่วง + แสง radial มุมบนซ้าย + glow · ทั้งการ์ดกดได้ (ลิงก์ขยายด้วย `::after`)
- **เมนู:** แบ่งกลุ่มจาก `GROUPS`/`PAGES.group` ใน shell.js · active = แถบไล่ม่วง + เส้นเรืองด้านซ้าย · ตัวเลขงานรอ `.adm-nav__badge` (`--ed-violet` บนตัวขาว ผ่านคอนทราสต์)
- **ไอคอน:** SVG เส้น 1.6 ใน `images/admin/icons/<ชื่อ>.svg` แสดงผ่าน `<span class="adm-ico" data-icon="…">` + CSS mask (สีตาม `currentColor`) · สร้างใน JS ด้วย `icon(name)` จาก shell.js · เพิ่มไอคอนใหม่ = เพิ่มไฟล์ + 1 บรรทัด `.adm-ico[data-icon="…"]`
- **แท็บสถานะ** `.adm-tabs` เป็นแคปซูล · **ป้ายสถานะ** `.cx-status` เป็น chip · **กราฟ** Chart.js เส้นม่วงอ่อน + พื้นไล่ม่วงจาง, แท่งม่วง
- แสงพื้นหลัง `.adm-main::before` (radial ม่วง/plum นิ่ง ไม่ animate) · header โปร่งเบลอ
- ค้นหาด่วนบน header (กด `/`): เลข `DX…` → หน้าคำสั่งซื้อ · `BK…` → การจอง · คำอื่น → ลิงก์ค้นในแต่ละหน้า (`?q=`) + เมนูที่ชื่อตรง · มือถือ (≤ 959px) header 2 แถว `--adm-header-h: 112px`

## มุมมอง 2D / 3D หน้าสินค้า (Phase 12.4 · 5 ธ.ค. 2026)
ปุ่มแคปซูล `.pd__view` ("ภาพ 2D" / "ดูสินค้าแบบ 3D") เหนือ `.pd__stage` · โหมด 3D = `.pd-3d` เต็มกรอบเวทีเดิม (canvas โปร่งใส ฉากหลังมาจากธีม) · ป้าย `.pd-3d__badge` มุมซ้ายบน (ห้ามเอาออก) · ปุ่ม − + รีเซ็ต `.pd-3d__tools` มุมขวาล่าง · ตัวดูโหลดด้วย `import()` เมื่อกดเท่านั้น · แสงในฉาก 3D: ขาว + rim ม่วง `#A855F7` (ไม่มีน้ำเงิน) · รูปทรงตาม `SHAPES` ใน `js/core/viewer3d.js` (low / high / runner / boot)

## ธีมสี 3 แบบ (Phase 12.3 · 5 ธ.ค. 2026)
ลูกค้าเลือกจากปุ่มบน header (ข้างปุ่มค้นหา) · จำใน `localStorage['dx_theme']` · ตั้งที่ `<html data-theme>` โดย `js/core/theme-boot.js` (classic script ใน `<head>` ก่อน CSS → ไม่กระพริบสีตอนโหลด) · เมนู/ปุ่มอยู่ใน `js/core/theme.js` (เรียกจาก `initSite()`)
- **Purple Night** (`purple-night`, ค่าใน `:root` เดิม) · **Obsidian Luxe** (ดำนิล `#09090B`, ตัวอักษรเงิน `#F4F3F1`, ตัวเน้น/เส้นทองหม่น `#D6C08F`, แสงม่วงจาง) · **Ivory Editorial** (พื้นงาช้าง `#F6F2EA`, ตัวอักษรดำอมม่วง `#1B1422`, ม่วง `#6D28D9`, แสง aura ใช้ `multiply`)
- ชื่อตัวแปรเดิมคงไว้แต่เป็น "บทบาท": `--ed-carbon` = พื้นหลัก · `--ed-ivory` = ตัวอักษรหลัก (ใน Ivory สองค่านี้สลับเป็นอ่อน/เข้ม) — **CSS ใหม่ห้ามเขียนสีพื้น/ตัวอักษรตรง ๆ** ใช้ token หรือ `rgba(var(--ed-fg-rgb), a)` · เงา `rgba(var(--ed-shadow-rgb), a)` · ฉากรองข้อความ `rgba(var(--ed-scrim-rgb), a)` · `--ed-header-glass`, `--ed-headline-grad/box/blend`, `--ed-stage-grad`, `--ed-outline`, `--ed-light-blend`, `--ed-toast-muted`
- ส่วนที่ token ไม่พอ (ท้าย `editorial.css`): โลโก้สีขาว → `filter: brightness(0)` ในธีมพื้นอ่อน · ภาพวาดรองเท้าใช้ `data-art="ink|paper|shadow"` (sneaker-art.js) ให้ CSS เปลี่ยนเส้น/พื้น
- ไม่เปลี่ยนตามธีม: หลังร้าน (ไม่โหลด theme-boot) · Intro · การ์ด QR พร้อมเพย์ (พื้นขาวเสมอเพื่อให้สแกนได้)
- หน้าร้านใหม่: ใส่ `<script src="/assets/js/core/theme-boot.js"></script>` ต่อจาก `<meta name="theme-color">` (มีใน `tools/page-shell.py` แล้ว) · เพิ่มธีม = แก้ 3 ที่ให้ตรงกัน: tokens.css, theme-boot.js, theme.js (`tests/unit/themes.test.js` ตรวจ + คำนวณ contrast ≥ 4.5:1)

## Live Chat (Phase 13 · 5 ธ.ค. 2026)
- **หน้าร้าน**: `js/core/chat-widget.js` + `css/editorial/chat-widget.css` (โหลดจาก JS ผ่าน `initSite()` — ไม่ต้องใส่ใน HTML) · ปุ่มกลม 56px (มือถือ 50px) มุมขวาล่าง gradient นีออน → ม่วงไฟฟ้า → plum · หน้าต่าง 380×560 การ์ด `--ed-charcoal` ขอบ `--ed-line-strong` แสงม่วงจางรอบนอก · มือถือ ≤ 560px เปิดเต็มจอ · ข้อความของลูกค้า = ฟองม่วง ตัวอักษรขาว · ของร้าน = `--ed-graphite` · ลิงก์ใช้ `--ed-ivory` + ขีดเส้นใต้ (ผ่าน contrast ทั้ง 3 ธีม) · ไม่แสดงที่ `/checkout`, Intro, หลังร้าน
- **หลังร้าน**: `/admin/chat` สองคอลัมน์ (รายการ | ห้อง) ตามแบบ "การ์ดม่วงดำ" · ≤ 860px สลับทีละส่วนพร้อมปุ่ม "‹ รายการ" · CSS ท้าย `admin.css` (`.adm-chat*`)
- Accessibility: `role="dialog"`, `role="log"` + `aria-live`, Esc ปิดแล้ว focus กลับปุ่ม, badge มี `aria-label` · axe 0 ทั้ง 3 ธีม

## สถานะการนำไปใช้
- **รอบที่ 1 (17 พ.ย. 2026):** tokens, aura module, หน้าแรก, หน้าสินค้า, การ์ดสินค้า, header, ม่านเปลี่ยนหน้า — เจ้าของอนุมัติแล้ว
- **รอบที่ 2 (17 พ.ย. 2026):** โทนม่วงดำ, `/shop`, ตะกร้า, ชำระเงิน, คำสั่งซื้อ, บัญชี, login/register/ลืม/ตั้งรหัสผ่าน, About, Contact, 404, Intro
