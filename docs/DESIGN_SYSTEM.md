# DEXSIN SNEAKER — Design System (Phase 3)

> ดูของจริงได้ที่ `http://localhost:3000/design-system` · ไฟล์: `public/assets/`

## 1. หลักการ

- **ภาษาจากโลโก้**: กรอบเส้นที่มีจุดเว้นบนขอบ (Frame & Node), ตัวหนังสือทึบคู่ตัวโปร่ง (outline), ดาว ✦
- **ใช้ความโดดเด่นในจุดเดียว**: แสง neon และ glass ใช้เฉพาะปุ่มหลัก, focus, รายการที่เลือก, header/modal/toast — ไม่ใส่ทุกการ์ด
- **การเคลื่อนไหวตอบสนองผู้ใช้**: การ์ดเอียงตามเมาส์, toast/modal เปิดปิด — ไม่มี fade-in ทุก section · ปิดอัตโนมัติเมื่อผู้ใช้ตั้งค่า "ลดการเคลื่อนไหว"
- **อ่านง่ายก่อนสวย**: ข้อความทุกคู่สีผ่าน WCAG AA (4.5:1) — มี unit test บังคับ
- **ปลอดภัยตาม CSP**: ไม่มี inline script / style / onclick ในทุกหน้า (unit test ตรวจทุกไฟล์ HTML)

## 2. ไฟล์

| ไฟล์ | หน้าที่ |
|---|---|
| `assets/css/tokens.css` | ตัวแปรทั้งหมด: สี, ฟอนต์, สเกล, ระยะ, มุมโค้ง, เงา, การเคลื่อนไหว |
| `assets/css/base.css` | reset, ตัวอักษร, focus, `.dx-display`, `.dx-outline`, `.dx-visually-hidden` |
| `assets/css/layout.css` | `.dx-container`, `.dx-grid` (12 คอลัมน์), `.dx-auto-grid`, `.dx-stack`, `.dx-cluster`, header, footer |
| `assets/css/components.css` | คอมโพเนนต์ทั้งหมด (หัวข้อ 5) |
| `assets/css/pages/*.css` | สไตล์เฉพาะหน้า |
| `assets/js/core/dom.js` | `h()` สร้าง element ด้วย textContent, `safeUrl`, `formatTHB`, `discountPercent` |
| `assets/js/core/api.js` | `api.get/post/put/patch/del`, `ApiError` (status, code, message ภาษาไทย, `fieldErrors()`) |
| `assets/js/core/ui.js` | `toast`, `withBusy`, `initModals`, `confirmModal`, `skeletonCards` |
| `assets/js/core/forms.js` | `enableLiveValidation`, `validateForm`, `applyServerErrors`, `formValues`, `checkValue` |
| `assets/js/core/motion.js` | `initTilt` การ์ดเอียง 3D |
| `assets/images/brand/` | โลโก้ 3 สี (PNG + WebP), สัญลักษณ์รองเท้า, favicon, ไอคอนแอป |

ลำดับการโหลดในทุกหน้า: Google Fonts → `tokens` → `base` → `layout` → `components` → `pages/<หน้า>.css` → `<script type="module" src="/assets/js/pages/<หน้า>.js">`

## 3. สี

| Token | ค่า | ใช้กับ |
|---|---|---|
| `--dx-black` | `#080808` | พื้นหลักทุกหน้า |
| `--dx-ink` | `#111014` | การ์ด แผง |
| `--dx-raised` | `#18161D` | ช่องกรอก ชั้นที่ยกขึ้น |
| `--dx-purple` | `#8B5CF6` | ปุ่มหลัก (ไล่สีไป neon) |
| `--dx-neon` | `#A855F7` | glow, focus, ข้อความเน้น |
| `--dx-white` | `#FFFFFF` | ข้อความหลัก |
| `--dx-mute` | `#A1A1AA` | ข้อความรอง |
| `--dx-line` | `rgba(255,255,255,.10)` | เส้นขอบ |
| `--dx-lilac` | `#C4B5FD` | ลิงก์/ข้อความเน้นขนาดเล็ก |
| `--dx-success` / `--dx-warning` / `--dx-danger` | `#34D399` / `#FBBF24` / `#F87171` | สถานะ |

**ปุ่มหลักใช้ตัวอักษรดำบนพื้นม่วง** — ขาวบน `#8B5CF6` ได้ 4.23:1 ไม่ผ่าน AA, ดำได้ 4.73:1 ขึ้นไป

## 4. ตัวอักษร

| บทบาท | ฟอนต์ | หมายเหตุ |
|---|---|---|
| หัวข้อ, ราคา, ปุ่ม | **Prompt** 500–800 | geometric sans รองรับไทย เข้ากับตัวอักษรในโลโก้ |
| เนื้อหา, ฟอร์ม | **IBM Plex Sans Thai** 400–600 | line-height 1.65 สำหรับภาษาไทย |

สเกล 1.25 (major third) ฐาน 16px: 12 · 14 · 16 · 20 · 25 · 31 · 39 · 49 · hero (clamp 44–92px) · ราคาใช้ `font-variant-numeric: tabular-nums`
ข้อความยาวจำกัด 68 ตัวอักษรต่อบรรทัด (`--measure`)

## 5. คอมโพเนนต์

| คลาส | การใช้ |
|---|---|
| `.dx-frame` | กรอบ + จุด neon · ปรับตำแหน่งจุดด้วย `--node-x`, สีช่องว่างรอบจุดด้วย `--frame-bg` |
| `.dx-btn` + `--primary` `--secondary` `--ghost` `--danger` · `--sm` `--lg` `--block` | ปุ่ม · `aria-busy="true"` = กำลังโหลด (ใช้ `withBusy()`) |
| `.dx-icon-btn` | ปุ่มไอคอนกลม · `aria-pressed` สำหรับ wishlist |
| `.dx-field` `.dx-label` `.dx-input` `.dx-select` `.dx-textarea` `.dx-hint` `.dx-error` `.dx-check` | ฟอร์ม · error ใส่ใน `<p class="dx-error" id="<inputId>-error">` |
| `.dx-size-grid` / `.dx-size` | เลือกไซซ์ (radio) · `disabled` = หมด |
| `.dx-swatches` / `.dx-swatch` | เลือกสี · ตั้งสีด้วย JS: `label.style.setProperty('--swatch', hex)` |
| `.dx-qty` | ตัวเลือกจำนวน |
| `.dx-badge` + `--new` `--best` `--sale` `--low` `--out` `--success` | ป้ายสถานะ |
| `.dx-price` (`__now` `__was` `__off`) | ราคา |
| `.dx-product-card` (+ `data-tilt`, `.is-soldout`) | การ์ดสินค้า 3D tilt + แสงสะท้อน (`.dx-glare`) |
| `.dx-alert` + `--success` `--warning` `--danger` | ข้อความในเนื้อหา |
| `.dx-empty` | สถานะว่าง |
| `.dx-spinner` `.dx-status--ok/warn/error/loading` `.dx-skeleton` | กำลังโหลด |
| `.dx-toast-region` `.dx-toast` | สร้างด้วย `toast()` เท่านั้น |
| `dialog.dx-modal` | `data-modal-open="<id>"`, `data-modal-close` · หรือ `await confirmModal({...})` |
| `.dx-table-wrap` `.dx-table` (`.is-num`) | ตาราง |

## 6. กติกาเขียนโค้ดหน้าเว็บ

1. แสดงข้อมูลจาก API ด้วย `h()` / `textContent` เท่านั้น — **ห้าม `innerHTML`** (unit test ตรวจ)
2. ลิงก์ที่มาจากข้อมูลต้องผ่าน `safeUrl()` (`h()` ทำให้อัตโนมัติ) — กัน `javascript:` และ `//เว็บอื่น`
3. ห้าม `style="..."` และ `onclick=` ใน HTML — ตั้งค่าแบบ dynamic ด้วย `el.style.setProperty('--var', value)`
4. ปุ่มที่เรียก API ห่อด้วย `withBusy(button, async () => …)` และแสดงผลด้วย `toast()` / `toastError()`
5. ฟอร์ม: `enableLiveValidation(form)` + `validateForm(form)` ก่อนส่ง และ `applyServerErrors(form, error.fieldErrors())` เมื่อ server ตอบ 422
6. ทุก `<img>` มี `alt` (ภาพตกแต่งใช้ `alt=""`), ทุก `<button>` มี `type`, label ผูกกับช่องกรอกด้วย `for`

## 7. Assets ที่ยังขาด

- **รูปสินค้าจริง** — ตอนนี้การ์ดแสดงสัญลักษณ์รองเท้าจากโลโก้แทน · อัปโหลดผ่าน Admin (Phase 8)
- **ไฟล์โลโก้ต้นฉบับแบบเวกเตอร์ (SVG/AI)** — ตอนนี้ใช้ PNG ความละเอียด 1200px ที่แปลงจากไฟล์ที่ได้รับ ถ้ามีไฟล์เวกเตอร์จะคมชัดทุกขนาด
- ฟอนต์โหลดจาก Google Fonts — ถ้าไม่มีอินเทอร์เน็ตจะใช้ฟอนต์ระบบแทน

## 8. การทดสอบ

| ทดสอบ | ตรวจอะไร |
|---|---|
| `npm test` → `tests/unit/frontend.test.js` | สีตรง Project Instructions, contrast AA 15 คู่, ทุก `var(--x)` ถูกประกาศ, HTML ผ่าน CSP, ลิงก์/ไฟล์มีจริง, a11y พื้นฐาน, import ครบ, ไม่มี innerHTML, logic ของ dom/forms/api |
| `npm run test:integration` → `tests/integration/frontend.test.js` | Express เสิร์ฟหน้า, CSS, JS, รูป ด้วย content-type และ CSP ที่ถูกต้อง, หน้า 404 |
| ตรวจด้วย Chromium (ระหว่างพัฒนา) | ฟอร์มแสดง error 5 ช่อง, เลือกสี/ไซซ์/จำนวน, modal เปิด-ปิดด้วย Esc, toast, health widget, ไม่มี scroll แนวนอนที่ 390px, ไม่มี CSP violation |
