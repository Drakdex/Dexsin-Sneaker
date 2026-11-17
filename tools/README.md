# tools — เครื่องมือช่วยพัฒนา (ไม่ใช่ส่วนของเว็บไซต์ที่ใช้งานจริง)

## preview/preview-server.js — ทดสอบหน้าเว็บโดยไม่ต้องมี MySQL
```bash
node tools/preview/preview-server.js          # http://127.0.0.1:4173
PORT=4180 API_DELAY=800 node tools/preview/preview-server.js   # จำลองเน็ตช้า
API_FAIL='/products' node tools/preview/preview-server.js       # จำลอง API ล่ม
```
- โหลด `database/schema.sql + seed.sql + demo.sql` ลง SQLite ในหน่วยความจำ (รีสตาร์ต = ข้อมูลเริ่มใหม่)
- ใช้ service / controller / validator **จริง** ของ catalog, auth, account, commerce (ตะกร้า สั่งซื้อ จอง รางวัล) และ contact/about
- Windows: ใช้ได้ (แก้ path ของ public/ ให้ใช้ `path.join` แล้ว) · Playwright ใช้ `playwright-core` + `channel: 'msedge'` ได้โดยไม่ต้องโหลด chromium
- ต่างจาก server จริง: token แบบ HMAC แทน jsonwebtoken, อ่าน multipart เองแทน multer (สลิปเก็บใน temp ของเครื่อง), ไม่มี rate limit / originGuard / helmet (ส่ง CSP เดียวกันเพื่อจับ inline script)
- ใช้ทดสอบในเครื่องเท่านั้น
- Admin API (Phase 8): mount `createAdminRouter` ตัวจริงผ่าน Express (auth ตรวจ role จาก cookie แบบ preview) — route ใหม่ใน `server/routes/admin/index.js` ใช้ได้ทันทีไม่ต้องแก้ไฟล์นี้
- รูปที่อัปโหลดผ่าน Admin ใช้ middleware จริง เขียนลง `uploads/` ของโปรเจกต์ (preview เสิร์ฟ `/uploads/*` ให้) — ลบทิ้งได้หลังทดสอบ (`uploads/*` อยู่ใน .gitignore)

## e2e/*.js — ทดสอบหน้าเว็บด้วย Playwright (ทางเลือก)
```bash
npm i -D playwright && npx playwright install chromium   # ครั้งแรก (ไม่ได้อยู่ใน package.json)
node tools/preview/preview-server.js > "$TMPDIR/srv.log" &
node tools/e2e/phase7-check.js      # ตะกร้า → ชำระเงิน → สลิป → บัตรจำลอง → บัญชี → มือถือ
node tools/e2e/auth-check.js        # สมัคร / ที่อยู่ / วันเกิด / รหัสผ่าน / ลืมรหัส (อ่านลิงก์จาก srv.log)
```
- ภาพหน้าจอบันทึกที่ `SHOT_DIR` (ค่าเริ่มต้น = temp ของเครื่อง) · พิมพ์ผลเป็น JSON และรายการ error ใน console
- `store-check.js` เป็นสคริปต์ตรวจหน้าร้านช่วง Phase 5 (เก็บไว้อ้างอิง)
- ทุกสคริปต์ใช้ DB ใหม่ของ preview — รันซ้ำให้รีสตาร์ต preview ก่อน (บัญชี/ตะกร้าจากรอบก่อนจะค้าง)

## page-shell.py — โครงหน้าเว็บ (header / drawer / curtain / footer)
```python
import sys; sys.path.insert(0, 'tools'); from importlib import import_module
shell = import_module('page-shell')
shell.page('public/about.html', 'เกี่ยวกับเรา — Dexsin Sneaker', 'คำอธิบาย', '/assets/css/pages/about.css',
           '/assets/js/pages/about.js', '/about', '<main id="main" class="ed-wrap">…</main>')
```
⚠ `page()` เขียนทับไฟล์ปลายทาง — ใช้กับหน้าใหม่เท่านั้น หน้าที่มีอยู่ให้แก้ไฟล์ HTML โดยตรง
