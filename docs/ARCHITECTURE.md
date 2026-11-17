# DEXSIN SNEAKER — Backend Architecture (Phase 1)

> ไฟล์: `docs/ARCHITECTURE.md` · ฐานข้อมูลดู `docs/DATABASE.md`

## 1. ภาพรวม

```
Browser (HTML/CSS/Vanilla JS — Phase 3+)
   │  fetch /api/v1/*  (JSON, cookie dx_token: httpOnly + SameSite=Lax)
   ▼
server/server.js ── ตรวจ dependency + config → bootstrap.startServer()
   ▼
server/app.js (Express)
   helmet + CSP → requestContext (X-Request-Id, log) → json/urlencoded (100 KB) → cookieParser
   ├─ /api ── Cache-Control: no-store → originGuard (CSRF) → apiLimiter (300/min/IP)
   │          → /api/v1 routes → controllers → services → config/database (mysql2 pool)
   │          → apiNotFound (404 JSON)
   ├─ /uploads ── รูปภาพ public (nosniff, CSP เฉพาะรูป) — สลิปโอนเงินอยู่ storage/private ไม่ถูกเปิด
   ├─ public/  ── หน้าเว็บ (/about → about.html)
   └─ pageNotFound → errorHandler (JSON มาตรฐาน, ไม่ส่ง stack/SQL ให้ผู้ใช้)
   ▼
MySQL 8.0.16+ / MariaDB 10.4+  (strict sql_mode, time_zone +07:00, utf8mb4)
```

## 2. ชั้นของโค้ด

| ชั้น | โฟลเดอร์ | หน้าที่ |
|---|---|---|
| Entry | `server/server.js` | ตรวจ `npm install`, โหลด config, เปิด server, ปิดอย่างนุ่มนวลเมื่อ Ctrl+C / SIGTERM |
| Bootstrap | `server/bootstrap.js` | สร้างโฟลเดอร์อัปโหลด, ตรวจ DB + schema version, `listen`, `stopServer` (ใช้ใน integration test) |
| Config | `server/config/` | `env.js` (ตรวจ .env), `database.js` (pool, `query`, `withTransaction`), `constants.js` (ต้องตรงกับ ENUM ใน schema — มี test บังคับ) |
| Middleware | `server/middleware/` | `auth` (JWT + โหลดผู้ใช้จาก DB ทุกคำขอ), `validate`, `originGuard`, `rateLimit`, `requestContext`, `upload` (Multer + magic bytes), `errorHandler` |
| Routes | `server/routes/` | ประกาศ path + middleware เท่านั้น ไม่มี logic |
| Controllers | `server/controllers/` | แปลง HTTP ↔ service (ทดสอบได้โดยไม่ต้องเปิด server) |
| Services | `server/services/` | business logic + SQL (Phase 5+ เช่น inventory, order, loyalty) |
| Utils | `server/utils/` | `AppError`, `asyncHandler`, `response`, `validator`, `password` (scrypt), `token` (JWT), `sanitize`, `fileType` |

## 3. รูปแบบ Response

```json
{ "success": true,  "data": { }, "meta": { "page": 1, "limit": 12, "total": 40, "totalPages": 4 } }
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "กรุณาตรวจสอบข้อมูลที่กรอก",
                               "details": [{ "field": "email", "message": "รูปแบบอีเมลไม่ถูกต้อง", "location": "body" }],
                               "requestId": "…" } }
```

| HTTP | code ตัวอย่าง |
|---|---|
| 400 | `BAD_REQUEST`, `INVALID_JSON`, `INVALID_REFERENCE`, `CONSTRAINT_VIOLATION` |
| 401 | `AUTH_REQUIRED`, `SESSION_EXPIRED` |
| 403 | `FORBIDDEN`, `ORIGIN_REJECTED`, `ACCOUNT_SUSPENDED` |
| 404 | `NOT_FOUND`, `ROUTE_NOT_FOUND` |
| 409 | `DUPLICATE_ENTRY`, `IN_USE`, `CONFLICT` |
| 413 / 415 | `PAYLOAD_TOO_LARGE`, `FILE_TOO_LARGE`, `UNSUPPORTED_FILE_TYPE` |
| 422 | `VALIDATION_ERROR` |
| 429 | `RATE_LIMITED` |
| 503 | `DB_UNAVAILABLE`, `BUSY` |

## 4. ความปลอดภัย (ทำแล้วใน Phase 1)

| ภัยคุกคาม | การป้องกัน |
|---|---|
| SQL Injection | placeholder `?` ทุก query, `multipleStatements: false`, whitelist ชื่อคอลัมน์ใน service |
| XSS | CSP `script-src 'self'` (ไม่มี inline script), JWT ใน httpOnly cookie, escape ตอนแสดงผล |
| CSRF | SameSite=Lax + ตรวจ Origin/Referer ทุก POST/PUT/PATCH/DELETE |
| Brute force / spam | rate limiter (API 300/นาที, login 10/15 นาที นับเฉพาะครั้งที่ผิด, ติดต่อ 5/ชม.) |
| รหัสผ่าน | scrypt (N=2^15, r=8, p=1) + salt สุ่ม + timing-safe compare |
| Token | HS256 กำหนด algorithm ตอน verify, issuer/audience, `token_version` เพิกถอนได้ทันที |
| Mass assignment | validator ตัด field ที่ไม่ได้ประกาศ |
| ไฟล์อันตราย | ตรวจ magic bytes, ไม่รับ SVG, ตั้งชื่อใหม่แบบสุ่ม, สลิปเก็บ private |
| ข้อมูลรั่ว | error 500 ไม่ส่ง stack/SQL, health ใน production ไม่บอกเวอร์ชัน DB/Node, secret อยู่ใน `.env` ฝั่ง server เท่านั้น |

## 5. API ที่มีใน Phase 1

| Method | Path | สิทธิ์ | ผลลัพธ์ |
|---|---|---|---|
| GET | `/api/v1/health` | ทุกคน | 200 พร้อม / 503 `degraded` (DB ต่อไม่ได้ หรือ schema ไม่ใช่ `002`) |

ตัวอย่าง (development):

```json
{ "success": true, "data": { "status": "ok",
  "app": { "name": "Dexsin Sneaker", "version": "0.3.0", "environment": "development", "uptimeSeconds": 12, "node": "v22.x" },
  "database": { "connected": true, "latencyMs": 1.4, "version": "10.11.16-MariaDB", "name": "dexsin_sneaker",
                "timeZone": "+07:00", "schema": { "ok": true, "current": "002", "required": "002", "reason": null } },
  "timestamp": "2026-11-15T16:00:00.000Z" } }
```

## 6. การเริ่มทำงาน

| สถานการณ์ | development / test | production |
|---|---|---|
| ยังไม่ `npm install` | หยุด + บอกให้ `npm install` | เหมือนกัน |
| `.env` ผิด | หยุด + รายการสิ่งที่ต้องแก้ | เหมือนกัน |
| ต่อ DB ไม่ได้ | เตือน + เปิด server ต่อ (health = 503) | หยุด |
| schema ต้อง migrate | เตือน + เปิด server ต่อ (health = 503) | หยุด |
| พอร์ตถูกใช้ | หยุด + บอกให้เปลี่ยน `PORT` | เหมือนกัน |

## 7. การทดสอบ

| คำสั่ง | ต้องมี | ครอบคลุม |
|---|---|---|
| `npm test` | `npm install` (auth tests) | 69 tests: middleware, error mapping, CSRF guard, rate limit, validator, health, config, JWT/auth, schema ↔ constants |
| `npm run test:integration` | MySQL + `db:init` | 13 tests: เปิด server จริงบนพอร์ตสุ่ม, health, security headers, CSRF, JSON/413, path traversal, strict mode, injection, transaction, pool leak, auth กับผู้ใช้จริง |
| `npm run test:schema` | — | 132 checks ของ schema + migration |
| `npm run db:check` / `test:stock-race` | MySQL | ตรวจฐานข้อมูลจริง / race condition |
