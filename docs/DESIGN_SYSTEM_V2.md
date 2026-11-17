# DEXSIN SNEAKER — Design System v2 (Editorial)

> High-End Sneaker Editorial × Luxury Streetwear × Futuristic Experience · ตัวอย่างสดที่ `/design-system`
> ไฟล์: `public/assets/css/editorial/{tokens,editorial,store}.css` · `public/assets/js/core/editorial-motion.js`
> v1 (Phase 3, neon) ยังอยู่ที่ `/design-system-legacy` และใช้กับ Intro เท่านั้น

## สี (สัดส่วนการใช้)

| ชื่อ | ค่า | บทบาท |
|---|---|---|
| Carbon Black | `#060607` | พื้นหลังหลัก ~70% |
| Dark Charcoal | `#0D0D0F` / `#151518` | เวทีสินค้า, พื้นยก ~20% |
| Ivory White | `#ECE7DD` | ตัวอักษร, ปุ่มหลัก ~8% |
| Electric Purple | `#8B5CF6` (ตัวอักษร `#B9A3FF`) | จุดเน้นเดียวต่อหน้าจอ ~2% |

ไม่ใช้แสง neon ทั้งหน้า ไม่ใช้ gradient สร้างความหรู — gradient มีเฉพาะแสงไฟบนเวทีสินค้า · คู่สีทั้งหมดผ่าน WCAG AA (`tests/unit/editorial.test.js`)

## ตัวอักษร

Prompt (display 500–800) + IBM Plex Sans Thai (body) · สเกลโปสเตอร์ `--ed-t-mega` / `--ed-t-poster` / `--ed-t-display`

## คอมโพเนนต์ (`ed-`)

`ed-header` (โปร่ง → ทึบ, แถบความคืบหน้า), `ed-drawer` (เมนูมือถือเต็มจอ), `ed-btn` / `ed-btn--line` / `ed-link`, `ed-input` (เส้นใต้), `ed-check`, `ed-select`, `ed-sizes`, `ed-swatches`, `ed-price`, `ed-tag`, `ed-plinth` (เวทีสินค้า), `ed-tile` (สินค้าไม่มีกรอบ), `ed-tiles`, `ed-rail`, `ed-index` (หมวดหมู่), `ed-promos`, `ed-brands`, `ed-head`, `ed-crumbs`, `ed-pagination`, `ed-chip`, `ed-note`, `ed-empty`, `ed-footer`, `ed-curtain`

## การเคลื่อนไหว (`editorial-motion.js`)

`[data-reveal]` (fade / mask / image / line) · `[data-parallax]` · `[data-magnetic]` · `[data-tilt3d]` · `a[data-cinematic]` (ม่านเปลี่ยนหน้า) — ปิดทั้งหมดเมื่อ `prefers-reduced-motion`

## ภาพสินค้า

ยังไม่มีภาพถ่ายจริง → `sneakerLineSvg()` วาดลายเส้นตามสีและทรง (low / high / runner / boot) ติดป้าย "ภาพตัวอย่าง" ทุกจุด เมื่อมี `image.url` จาก API จะใช้รูปจริงแทนอัตโนมัติ
