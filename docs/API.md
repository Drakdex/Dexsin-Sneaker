# DEXSIN SNEAKER — REST API

ทุก response ใช้รูปแบบ `{ success, data, meta? }` หรือ `{ success: false, error: { code, message, details, requestId } }`

## Phase 1 — ระบบ

| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/api/v1/health` | สถานะ server + ฐานข้อมูล + schema |

## Phase 5 — หน้าร้าน (อ่านอย่างเดียว ไม่ต้องเข้าสู่ระบบ)

| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/api/v1/catalog/home` | แบนเนอร์, โปรโมชั่นหน้าแรก, รองเท้าแนะนำ, มาใหม่, ขายดี, หมวดหมู่, แบรนด์ |
| GET | `/api/v1/catalog/filters` | ค่าสำหรับสร้างตัวกรอง: แบรนด์ หมวด รุ่น ไซซ์ กลุ่มสี ช่วงราคา การเรียง |
| GET | `/api/v1/products` | รายการสินค้า + ค้นหา/กรอง/เรียง/แบ่งหน้า |
| GET | `/api/v1/products/:slug` | รายละเอียด: สี → รูป + ไซซ์ + สถานะสต็อกราย SKU, ตารางไซซ์, สินค้าที่เกี่ยวข้อง |
| GET | `/api/v1/brands` | แบรนด์ที่เปิดใช้งาน + จำนวนสินค้า |
| GET | `/api/v1/categories` | หมวดหมู่ที่เปิดใช้งาน + จำนวนสินค้า |
| GET | `/api/v1/settings/public` | ค่าตั้งที่ `is_public = 1` (เช่น `intro.enabled`, `intro.music` path ใต้ `/uploads/`, `intro.music_enabled`, `intro.music_volume`) แปลงชนิดแล้ว |

### Query ของ `/api/v1/products`

| Param | ชนิด | ตัวอย่าง |
|---|---|---|
| `q` | ข้อความ ≤ 80 | `q=air max` (ค้นชื่อ รุ่น แบรนด์ รหัสรุ่น หมวด) |
| `brand`, `category` | slug คั่นด้วย `,` | `brand=nike,adidas` |
| `model` | ข้อความ | `model=Samba` |
| `min_price`, `max_price` | บาท | ใช้ราคาขายจริง (ราคาลดถ้ามี) |
| `size` | EU คั่นด้วย `,` | `size=42,42.5` — เฉพาะไซซ์ที่ **พร้อมขาย** |
| `color` | กลุ่มสี | `color=white,black` — ไซซ์+สีต้องอยู่ใน SKU เดียวกัน |
| `in_stock`, `on_sale`, `featured`, `best_seller`, `new_arrival` | `1`/`true` | |
| `sort` | `featured` (ค่าเริ่มต้น) · `newest` · `best_selling` · `price_asc` · `price_desc` | |
| `page`, `limit` | 1–1000, 1–48 (ค่าเริ่มต้น 12) | |

ค่าที่ไม่ถูกต้อง → `422 VALIDATION_ERROR` พร้อม `details[].field`

### กติกา

- แสดงเฉพาะสินค้า `status = 'active'` ที่แบรนด์และหมวดเปิดใช้งาน สีที่ปิดไม่แสดงและไม่นับในตัวกรอง
- ไม่เปิดเผยจำนวนสต็อกจริง — ส่ง `in_stock` / `low_stock` / `out_of_stock` และบอกจำนวน (`remaining`) เฉพาะเมื่อใกล้หมด
- ขายดี = Admin ปักหมุด (`is_best_seller`) หรืออยู่ใน top N ยอดขาย (`catalog.best_seller_top_n`)
- มาใหม่ = วางขายภายใน `catalog.new_arrival_days` วัน (เวลาไทย)
- ลิงก์แบนเนอร์รับเฉพาะลิงก์ภายในเว็บ (`/…`)
- SQL ทุกตัวใช้ placeholder · การเรียงมาจาก whitelist — ทดสอบด้วยข้อมูลจริงใน `tests/unit/catalog-sql.test.js` และบน MySQL ใน `tests/integration/catalog.test.js`

## Phase 6 — สมาชิก

JWT (HS256) อยู่ใน cookie `dx_token` แบบ httpOnly + SameSite=Lax — หน้าเว็บอ่าน token ไม่ได้ · POST/PUT/PATCH/DELETE ต้องมาจาก origin ของร้าน (originGuard)

| Method | Path | สิทธิ์ | คำอธิบาย |
|---|---|---|---|
| POST | `/api/v1/auth/register` | ทุกคน (จำกัดความถี่) | `{firstName, lastName, email, phone?, password, acceptTerms:true}` → 201 + cookie · เปิดบัญชีคะแนนพร้อมกัน |
| POST | `/api/v1/auth/login` | ทุกคน (10 ครั้งที่ผิด / 15 นาที) | `{email, password}` · ผิดทั้งอีเมลและรหัส → 401 ข้อความเดียวกัน |
| POST | `/api/v1/auth/logout` | ทุกคน | ลบ cookie |
| GET | `/api/v1/auth/me` | ทุกคน | `{user}` หรือ `{user: null}` |
| POST | `/api/v1/auth/forgot-password` | ทุกคน (5 / ชม.) | ตอบข้อความเดียวกันเสมอ · ลิงก์หมดอายุ `PASSWORD_RESET_TTL_MINUTES` (30) ใช้ได้ครั้งเดียว · เก็บเฉพาะ SHA-256 |
| POST | `/api/v1/auth/reset-password` | ผู้มีลิงก์ | `{token, password}` → เข้าสู่ระบบทันที · เซสชันอื่นทั้งหมดหลุด |
| GET | `/api/v1/account` | สมาชิก | ข้อมูลบัญชี + คะแนนคงเหลือ |
| PATCH | `/api/v1/account/profile` | สมาชิก | `{firstName, lastName, phone?, birthDate?}` · วันเกิดตั้งได้ครั้งเดียว |
| PUT | `/api/v1/account/password` | สมาชิก | `{currentPassword, newPassword}` · ออก cookie ใหม่ อุปกรณ์อื่นหลุด |
| GET / POST | `/api/v1/account/addresses` | สมาชิก | รายการ / เพิ่ม (สูงสุด 10, อันแรกเป็นที่อยู่หลัก) |
| PUT / DELETE | `/api/v1/account/addresses/:id` | สมาชิก (เจ้าของเท่านั้น) | แก้ไข / ลบ (ลบที่อยู่หลัก → ที่อยู่ถัดไปเป็นหลัก) |
| PATCH | `/api/v1/account/addresses/:id/default` | สมาชิก | ตั้งเป็นที่อยู่หลัก |
| GET | `/api/v1/orders/:no/promptpay-qr` | สมาชิก (เจ้าของคำสั่งซื้อ) | รูป QR พร้อมเพย์ (Thai QR Payment/EMVCo, CRC-16) ใส่ยอด `total_amount` จากฐานข้อมูล · SVG (หรือ `?format=png` ดาวน์โหลด) · `no-store` + `nosniff` · เฉพาะรอชำระด้วยพร้อมเพย์ (ยังไม่แนบหลักฐาน/ถูกปฏิเสธ) — นอกนั้น 409 `PROMPTPAY_UNAVAILABLE` · `GET /orders/:no` มี `promptpayQr {kind: 'image'\|'generated', url, amount, fixedAmount, account}` \| null — `image` = รูป QR ที่ร้านอัปโหลด (มาก่อน, ลูกค้ากรอกยอดเอง) |
| GET | `/api/v1/account/loyalty` | สมาชิก | ตัดคะแนนหมดอายุก่อน (11.3) → คะแนนคงเหลือ, สะสม, ใช้ไป, `expiringSoon {points, earliestAt, withinDays: 30} \| null`, ประวัติ 10 รายการล่าสุด |

**อีเมล:** ยังไม่ได้เชื่อมต่อบริการส่งอีเมล (`server/services/mailer.js`) — โหมดพัฒนาพิมพ์ลิงก์ใน console ของ server และ API แนบ `meta.devNotice` ให้หน้าเว็บแจ้งผู้ใช้ · production ไม่พิมพ์ลิงก์

## Phase 7 — ตะกร้า · สั่งซื้อ · ชำระเงิน · จอง · รางวัล

ทุก endpoint ต้องเข้าสู่ระบบ (ยกเว้น `GET /cart/count`) · ใช้ `user id` จาก cookie เท่านั้น (ไม่รับจาก body) · ยอดเงินทั้งหมดคำนวณที่ server

| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/api/v1/cart/count` | จำนวนคู่ในตะกร้า (ผู้เยี่ยมชม = 0) |
| GET | `/api/v1/cart` | รายการ + ราคาปัจจุบัน + `status` ต่อรายการ (`ok` / `insufficient` / `out_of_stock` / `unavailable`) + `maxQuantity` + ค่าส่ง + `canCheckout` |
| POST | `/api/v1/cart/items` | `{variantId, quantity}` · SKU เดิมรวมจำนวน · ไม่เกินของที่เหลือ และ `order.max_qty_per_item` |
| PATCH / DELETE | `/api/v1/cart/items/:id` | `{quantity}` / ลบ (เจ้าของเท่านั้น) |
| GET / POST | `/api/v1/account/wishlist` | รายการโปรด / `{productId}` |
| DELETE | `/api/v1/account/wishlist/:productId` | นำออก |
| POST | `/api/v1/checkout/quote` | `{promoCode?, useBirthday?}` → ยอดสินค้า ส่วนลด ค่าส่ง ยอดสุทธิ ช่องทางชำระเงินที่เปิด สถานะสิทธิ์วันเกิด |
| POST | `/api/v1/checkout/orders` | `{addressId, promoCode?, useBirthday?, paymentMethod, note?}` → 201 `{order}` (ดูขั้นตอนด้านล่าง) |
| GET | `/api/v1/orders` · `/api/v1/orders/:orderNumber` | คำสั่งซื้อของฉัน (ของคนอื่น → 404) |
| POST | `/api/v1/orders/:no/pay-demo` | ชำระด้วยบัตรจำลอง — ใช้ได้เมื่อ `payment.demo_mode = true` เท่านั้น **ไม่มีการตัดเงินจริง** |
| POST | `/api/v1/orders/:no/slip` | multipart: `slip` (รูป ≤ `UPLOAD_MAX_MB`), `transferredAt` (`YYYY-MM-DD HH:MM`), `transferReference?` → `payment_status = pending_review` · ไฟล์เก็บใน `storage/private` |
| POST | `/api/v1/orders/:no/cancel` | ยกเลิกได้ระหว่างรอชำระและยังไม่ส่งหลักฐาน |
| GET | `/api/v1/bookings/slots` | วัน/เวลานัดรับที่จองได้ (จาก `store.business_hours` + `booking.*`) |
| GET / POST | `/api/v1/bookings` | การจองของฉัน / `{variantId, quantity, pickupDate, pickupTime, note?}` |
| GET | `/api/v1/bookings/:no` · POST `/api/v1/bookings/:no/cancel` | ดู / ยกเลิก (สถานะ pending, confirmed) |
| GET | `/api/v1/rewards` | ของรางวัล + คะแนนคงเหลือ + `canRedeem` / `reason` |
| POST | `/api/v1/rewards/:id/redeem` | แลกคะแนน → คูปองส่วนตัว (`RW…`) หรือรายการรอร้านจัดเตรียม |
| GET | `/api/v1/account/coupons` · `/redemptions` · `/birthday` | คูปองที่ยังใช้ได้ · ประวัติการแลก · สถานะสิทธิ์วันเกิดปีนี้ |

### สร้างคำสั่งซื้อ (transaction เดียว)
1. ตรวจตะกร้า — ทุกรายการต้อง `ok` ไม่งั้น 409 `CART_INVALID`
2. ตรวจรหัสส่วนลด (วันที่, ยอดขั้นต่ำ, สิทธิ์รวม/ต่อคน, สินค้าที่ร่วมรายการ, คูปองส่วนตัว) และสิทธิ์วันเกิด (ช่วงวันเกิด, ปีละครั้ง, ใช้ร่วมกับรหัสได้หรือไม่ตามค่าตั้ง)
3. บันทึก `orders` (เลข `DX` + ปีเดือนวัน + 5 ตัวอักษร) + `order_items` (snapshot ชื่อ/สี/ไซซ์/ราคา)
4. **กันสต็อก** ด้วย `UPDATE … WHERE on_hand - reserved >= ?` เรียงตาม variant_id — ไม่พอ → 409 `OUT_OF_STOCK` และ ROLLBACK ทั้งหมด
5. `used_count + 1` แบบมีเงื่อนไข + `promotion_usages` · `birthday_claims` · `payments` · `order_status_history` · ล้างตะกร้า

### หลังสร้างคำสั่งซื้อ
- **ชำระแล้ว** (`markPaid` — บัตรจำลอง หรือ Admin อนุมัติหลักฐานใน Phase 8): ตัดสต็อกจริง, `sold_count`, คะแนน = ยอดสินค้าหลังส่วนลด ÷ `amount_per_point` (ไม่รวมค่าส่ง), โบนัสวันเกิดครั้งแรกของปี
- **ยกเลิก / หมดเวลา** (`order.payment_window_hours`, ตรวจทุกครั้งที่อ่าน + ทุก 5 นาที): คืนสต็อก, คืนสิทธิ์รหัสส่วนลด (`is_reverted`) และสิทธิ์วันเกิด · คำสั่งซื้อที่ส่งหลักฐานแล้วจะไม่ถูกยกเลิกอัตโนมัติ
- **การจอง** เลยเวลานัด + `booking.grace_hours` → `expired` (หรือ `no_show` ถ้าร้านเตรียมแล้ว) และคืนสต็อก

### Error codes ที่หน้าเว็บใช้
`CART_EMPTY`, `CART_INVALID`, `OUT_OF_STOCK`, `QTY_LIMIT`, `ORDER_STATE`, `PAYMENT_METHOD`, `PAYMENT_EXPIRED`, `DEMO_PAYMENT_DISABLED`, `SLOT_FULL`, `BOOKING_LIMIT`, `NOT_BOOKABLE`, `POINTS_INSUFFICIENT`, `REWARD_OUT_OF_STOCK`, `REWARD_USER_LIMIT` · รหัสส่วนลดไม่ผ่าน → 422 `details[].reason` = `PROMO_NOT_FOUND` / `PROMO_EXPIRED` / `PROMO_NOT_STARTED` / `PROMO_MIN_ORDER` / `PROMO_LIMIT` / `PROMO_USER_LIMIT` / `PROMO_NOT_APPLICABLE`

### หน้าบัญชี (ฝั่งหน้าเว็บ ใช้ API เดิม)
- **ประวัติการแลกรางวัล** — `GET /account/redemptions` (50 รายการล่าสุด): `{code, reward, type, pointsSpent, status, couponCode, createdAt}` · `status`: `pending` รอร้านจัดเตรียม · `approved` · `fulfilled` (คูปอง = ออกคูปองแล้ว) · `cancelled`
- **ย้ายรายการโปรดไปตะกร้า** — `GET /products/:slug` (สี × ไซซ์ + สต็อกล่าสุด) → `POST /cart/items` → (เลือกได้) `DELETE /account/wishlist/:productId` · server ตรวจสต็อก/จำนวนสูงสุดซ้ำ ถ้า 409 dialog แสดงข้อความแล้วโหลดตัวเลือกใหม่

## Phase 8 — Admin (`/api/v1/admin/*`)

ทุก route ผ่าน `requireAdmin` ที่ระดับ router (`server/routes/admin/index.js` → `createAdminRouter`) — ไม่ได้เข้าสู่ระบบ 401, ไม่ใช่ admin 403 (มี unit test ไล่ตรวจทุก route) · id ผู้ดูแลมาจาก session เท่านั้น · การเปลี่ยนข้อมูลทุกครั้งบันทึก `admin_activity_logs` ใน transaction เดียวกัน

| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/api/v1/admin/overview` | งานที่ต้องทำ: `orders {slipsPending, awaitingPayment, toProcess, toShip, inTransit}`, `bookings {pending, today, ready}`, `stock {lowStock, outOfStock}` (เฉพาะสินค้า/สี/SKU ที่เปิดขาย), `contacts.new`, `redemptions.pending`, `lowStockItems[≤8]`, `attentionOrders[≤8]` · ยกเลิกรายการหมดเวลาก่อนนับ |
| GET | `/api/v1/admin/activity?page=&limit≤100` | บันทึกการทำงาน ใหม่สุดก่อน + `meta` แบ่งหน้า |
| GET | `/api/v1/admin/orders?status=&payment_status=&q=&from=&to=&page=&limit≤100` | รายการคำสั่งซื้อ (ค้นหาเลขที่/ชื่อ/อีเมล/เบอร์ผู้รับ, วันที่ตามเวลาร้าน, from ≤ to) |
| GET | `/api/v1/admin/orders/:no` | รายละเอียด + `payments[]` (ทุกครั้ง, `slipUrl`) + `timeline` + `allowed {approve, reject, cancel, refund, restockChoice, next[]}` |
| POST | `/api/v1/admin/orders/:no/approve` | เฉพาะ `pending_payment` + `pending_review` → `checkout.markPaid` (ตัดสต็อก, sold_count, คะแนน, โบนัสวันเกิด) |
| POST | `/api/v1/admin/orders/:no/reject` | `{reason 3–200}` → payment `rejected`, order `payment_status = rejected` (ลูกค้าแนบใหม่ได้) · `payment_due_at` = อย่างน้อยตอนนี้ + `order.payment_window_hours` |
| POST | `/api/v1/admin/orders/:no/cancel` | `{reason}` เฉพาะ `pending_payment` → `checkout.cancelOrder` (เหตุผลขึ้นต้น "ร้านยกเลิก:") |
| POST | `/api/v1/admin/orders/:no/refund` | 11.2 `{reason 3–200, restock?: boolean}` เฉพาะ `payment_status = paid` และสถานะ paid…completed → order/payment `refunded` · สต็อก: paid/processing คืนเสมอ, shipped ขึ้นไปคืนเมื่อ `restock: true` (`inventory.returnStock` movement `return`) · sold_count ลด · คืนสิทธิ์โค้ด/ส่วนลดวันเกิด · หักคะแนน (earn + โบนัสวันเกิด) ไม่เกินคงเหลือ → `point_transactions` `reversal` · ตอบ detail + `refund {amount, restocked, pointsReversed, pointsShortfall}` · ซ้ำ 409 `ORDER_STATE` · ไม่ได้โอนเงินคืน (ร้านโอนเอง) |
| POST | `/api/v1/admin/orders/:no/status` | `{to, carrier?, trackingNumber?, note?}` เดินหน้าเท่านั้น: paid→processing→shipped (ต้องมีขนส่ง+เลขพัสดุ A-Z0-9-)→delivered→completed, processing→completed (รับที่ร้าน) |
| PATCH | `/api/v1/admin/orders/:no/note` | `{adminNote ≤500 \| null}` หมายเหตุของร้าน (ไม่อยู่ใน API ของสมาชิก) |
| GET | `/api/v1/admin/payments/:id/slip` | ไฟล์สลิป private (`Cache-Control: no-store`, `nosniff`, CSP `default-src 'none'`) · ไฟล์หาย → 404 `SLIP_FILE_MISSING` |

| GET | `/api/v1/admin/bookings?status=&date=&q=&page=` | การจอง + `allowed {confirm, ready, complete, cancel, noShow}` ต่อแถว · กรองวัน/สถานะที่ยังไม่จบ → เรียงนัดใกล้สุดก่อน · ยกเลิกรายการหมดเวลาก่อนแสดง |
| POST | `/api/v1/admin/bookings/:no/confirm` · `/ready` | pending→confirmed (`confirmed_at`) · confirmed→ready |
| POST | `/api/v1/admin/bookings/:no/complete` | ready→completed: สร้าง order `channel = store_pickup` (ราคา ณ วันจอง, ไม่มีค่าส่ง) + payment `pay_at_store` → `checkout.markPaid` (ขายสต็อกที่จองไว้, sold_count, คะแนน, โบนัสวันเกิด) → order `completed` → `{ booking, orderNumber }` |
| POST | `/api/v1/admin/bookings/:no/cancel` | `{reason}` pending/confirmed/ready → cancelled → `bookings.close` คืนสต็อก |
| POST | `/api/v1/admin/bookings/:no/no-show` | confirmed/ready ที่เลยเวลานัดแล้ว → no_show → คืนสต็อก (ก่อนเวลานัด → 409) |

| GET | `/api/v1/admin/products?q=&brand_id=&category_id=&status=&stock=low\|out&page=` | สินค้าทุกสถานะ (ค้นหาชื่อ/รุ่น/รหัสรุ่น/slug/SKU) · `GET /products/options` แบรนด์+หมวดสำหรับฟอร์ม |
| GET / POST / PUT | `/api/v1/admin/products/:id` · `/products` | รายละเอียดครบ (สี+SKU+สต็อก+รูป+ตัวเลือก) · สร้าง/แก้ (slug ซ้ำ 409 `SLUG_TAKEN`, ราคาขาย < ราคาปกติ) · "ลบ" = `status: archived` |
| POST / PUT | `/api/v1/admin/products/:id/colors` · `/colors/:id` | เพิ่มสี (`code` A-Z0-9 ซ้ำในสินค้า 409) · แก้ชื่อ/hex/กลุ่มสี/ลำดับ/เปิด-ปิด (รหัสสีแก้ไม่ได้) |
| POST / PATCH | `/api/v1/admin/colors/:id/variants` · `/variants/:id` | `{sizeIds[], initialStock, lowStockThreshold}` → SKU `DX-<id 4 หลัก>-<รหัสสี>-<EU×10>` + inventory + movement `restock` · ไซซ์ซ้ำ 409 · `{isActive, lowStockThreshold}` |
| POST | `/api/v1/admin/variants/:id/restock` · `/adjust` | `{quantity, note?}` · `{quantityOnHand, note (บังคับ)}` ห้ามต่ำกว่า reserved (409) |
| GET | `/api/v1/admin/variants/:id/movements` · `/stock?stock=low\|out\|all&q=` | ประวัติสต็อก (ผู้ทำ) · SKU ทั้งร้านเรียงพร้อมขายน้อยสุดก่อน |
| POST | `/api/v1/admin/products/:id/images` | multipart `images[]` ≤ 8 ไฟล์ (ตรวจ magic bytes, ≤ `UPLOAD_MAX_MB`), `colorId?` (NULL = ทุกสี), `altText?` · รูปแรกของสินค้าเป็นรูปหลัก · บันทึกไม่ได้ → ลบไฟล์ทิ้ง |
| PUT / PATCH / POST / DELETE | `/products/:id/images/order` · `/images/:id` · `/images/:id/primary` · `/images/:id` | เรียง `{imageIds[]}` · alt · ตั้งรูปหลัก · ลบ (ลบไฟล์จริงหลัง commit, ย้ายรูปหลักให้อัตโนมัติ) |
| GET / POST / PUT / DELETE | `/api/v1/admin/brands` · `/categories` (`/:id`) | `{name, slug, description?, sortOrder, isActive, parentId? (หมวด)}` · list มี `productCount`, `activeCount`, `promotionCount` · DELETE: ไม่มีการใช้งาน → ลบได้เลย · มีสินค้า/เงื่อนไขโปรโมชั่น → ต้องส่ง `?moveTo=<id>` (ย้ายไปรายการนั้นแล้วลบใน transaction เดียว · ไม่ส่ง = 409 `IN_USE` · ปลายทางเป็นตัวเอง/ไม่มีอยู่ = 422 field `moveTo`) · ตอบ `meta.moved = {products, promotionTargets, to}` |
| GET / POST / PUT / DELETE | `/api/v1/admin/banners` (`/:id`) | multipart `image` (สร้าง: บังคับ · แก้: เปลี่ยนรูปได้ ไฟล์เก่าถูกลบ) + `title, subtitle?, ctaLabel?, linkUrl? (path ในเว็บเท่านั้น), placement, sortOrder, isActive, startsAt?, endsAt?` |

| GET | `/api/v1/admin/members?q=&status=&role=member\|admin&page=` · `/members/:id` | รายชื่อ (คะแนน, จำนวนคำสั่งซื้อ, ยอดที่ชำระแล้ว) · รายละเอียด + คำสั่งซื้อ/การจองล่าสุด + ประวัติคะแนน |
| POST | `/api/v1/admin/members/:id/status` | `{status: active\|suspended, reason}` · ระงับ = `token_version + 1` (ทุกอุปกรณ์ออกจากระบบ, request ถัดไป 403 `ACCOUNT_SUSPENDED`) · บัญชีผู้ดูแล 403 `ADMIN_PROTECTED` |
| POST | `/api/v1/admin/members/:id/points` | `{points ±(≠0), reason}` → `point_transactions` type `adjust` · หักเกินคงเหลือ 409 `POINTS_INSUFFICIENT` |
| GET / POST / PUT / DELETE | `/api/v1/admin/promotions` (`?state=live\|scheduled\|ended\|inactive\|deleted`) · `/promotions/options` · `/promotions/:id` | ไม่รวมคูปองส่วนตัว · `{name, code?, discountType, discountValue, maxDiscount?, minOrder, appliesTo, categoryIds[], brandIds[], productIds[], startsAt, endsAt, usageLimitTotal?, usageLimitPerUser?, showOnHomepage, isActive}` · รหัสซ้ำ 409 · ลบ: เคยใช้ → soft delete (`{soft: true}`) |
| POST / DELETE | `/api/v1/admin/promotions/:id/image` | รูปการ์ดโปรโมชั่นหน้าแรก (multipart `image`) · เปลี่ยน/ลบแล้วลบไฟล์เก่า |
| GET / POST / PUT | `/api/v1/admin/loyalty-rules(/:id)` | `{name, amountPerPoint, multiplier, minOrderAmount, pointsExpiryDays?, isActive, startsAt?, endsAt?}` · `inUse` = rule ที่ markPaid ใช้อยู่ |
| GET / POST / PUT | `/api/v1/admin/birthday-privileges(/:id)` | `{name, description?, validScope, discountType?, discountValue?, maxDiscount?, minOrderAmount, bonusPoints, stackableWithPromo, isActive}` (ต้องมีส่วนลดหรือโบนัส) |
| GET / POST / PUT / DELETE | `/api/v1/admin/rewards(/:id)` | `{name, rewardType item\|coupon, pointsRequired, coupon* (คูปอง), stockQuantity?, perUserLimit?, …}` · ลบได้เฉพาะที่ไม่เคยถูกแลก |
| GET / POST | `/api/v1/admin/redemptions?status=&q=` · `/redemptions/:id` | `{action: approve\|fulfill\|cancel, note}` เฉพาะของรางวัลแบบ item · cancel (เหตุผลบังคับ) → คืนคะแนน `reversal` + คืนจำนวนของรางวัล |
| GET / PATCH | `/api/v1/admin/contacts?status=&topic=&q=` · `/contacts/:id` | `meta.counts` ตามสถานะ + `meta.mailConfigured` · `{status, adminReply, sendEmail?}` ("replied" ต้องมีคำตอบ) → `{contact, email}` · `sendEmail: true` (11.1) ส่งคำตอบถึงอีเมลผู้ส่ง → `email {delivered, channel, error?}` (ยังไม่ตั้ง SMTP → `MAIL_NOT_CONFIGURED`) |
| GET | `/api/v1/admin/admins` | 11.4 ผู้ดูแลทั้งหมด `[{id, name, email, status, lastLoginAt, since, isSelf}]` |
| POST | `/api/v1/admin/admins` | 11.4 `{email, reason}` ให้สิทธิ์สมาชิกที่สมัครแล้ว (ไม่พบ 404 `USER_NOT_FOUND` · เป็นผู้ดูแลแล้ว 409 `ALREADY_ADMIN` · ถูกระงับ 409 `MEMBER_STATE`) → `{granted, admins}` |
| POST | `/api/v1/admin/admins/:id/revoke` | 11.4 `{reason}` → role member + `token_version + 1` · ตัวเอง 403 `ADMIN_SELF` · ต้องเหลือผู้ดูแล active ≥ 1 (409 `LAST_ADMIN`) · ล็อกแถวผู้ดูแลก่อนนับ → `{admins}` |

| POST / DELETE | `/api/v1/admin/settings/payment-qr` | รูป QR รับเงินของร้าน (multipart `image`, เก็บใน `uploads/page/…` + `store_settings.payment.qr_image`) · เปลี่ยน = ลบไฟล์เก่า · ลบไม่ได้ถ้าเป็นช่องทางรับเงินเดียวหลังปิดโหมดจำลอง (409 `LAST_PAYMENT_METHOD`) · `GET /admin/settings` มี `paymentQr {url, updatedAt, updatedBy} \| null` |
| POST / DELETE | `/api/v1/admin/settings/intro-music` | เพลง Intro (multipart `audio`: MP3 / M4A / OGG / WAV ตรวจจาก magic bytes, ไม่เกิน `AUDIO_MAX_MB` = 15 MB → 413) · เก็บใน `uploads/page/…` · path ใน `store_settings.intro.music` (สาธารณะ) + ข้อมูลไฟล์ `intro.music_file` (ภายใน, JSON) · อัปโหลดครั้งแรกตั้ง `intro.music_enabled = true` · เปลี่ยน/ลบ = ลบไฟล์เก่า · ลบเมื่อไม่มี → 404 `INTRO_MUSIC_NOT_SET` · `GET /admin/settings` มี `introMusic {url, name, mimeType, sizeBytes, updatedAt, updatedBy} \| null` · ค่าตั้ง `intro.music_enabled` (boolean) / `intro.music_volume` (5–100) แก้ผ่าน `PATCH /admin/settings` |
| GET | `/api/v1/admin/settings/promptpay-qr` | QR พร้อมเพย์แบบไม่ระบุยอดจาก `payment.promptpay_id` ที่บันทึกแล้ว (ให้ผู้ดูแลสแกนตรวจชื่อผู้รับ) · ยังไม่ตั้ง → 404 `PROMPTPAY_NOT_SET` |
| GET / PATCH | `/api/v1/admin/settings` | ค่าตั้งตามกลุ่ม + `status {demoMode, realPaymentReady, contactPlaceholders}` · PATCH `{values: {key: value}, confirmDisableDemo?}` เฉพาะ key ใน whitelist (ตรวจชนิดราย key: เบอร์ไทย, อีเมล, https, Google Maps embed, เวลาทำการ HH:MM, บัญชีธนาคาร ≤5) · ปิด `payment.demo_mode` ต้องยืนยัน + มีบัญชีจริงหรือ PromptPay |
| GET / POST / PUT / DELETE | `/api/v1/admin/about/sections(/:id)` · POST `/about/sections/:id/image` | ส่วนเนื้อหา About (`history/origin/concept/highlight/gallery`) + สถานะ ready/draft/missing ตามกติกาเดียวกับหน้าร้าน |
| GET / POST / PUT / DELETE | `/api/v1/admin/team(/:id)` · POST `/team/:id/photo` | ทีมงาน + รูป |

อีเมลแจ้งลูกค้า (11.1 — `server/services/notifier.js`, ส่งหลัง commit ไม่รอผล ไม่ทำให้งานล้ม · ยังไม่ตั้ง SMTP = ไม่ส่ง): สร้างคำสั่งซื้อ (`placed`/`paid`), approve (`paid`), reject (`slip_rejected`), cancel (`cancelled`), refund (`refunded`), status → shipped (`shipped`), booking confirm/cancel

### รายงาน (Phase 9) — อ่านอย่างเดียว · requireAdmin
| Method | Path | หมายเหตุ |
|---|---|---|
| GET | `/api/v1/admin/reports/sales` | query: `preset` (`7d` `14d` `30d` `90d` `this_month` `last_month` `this_year`, ค่าเริ่มต้น 30d) **หรือ** `from` + `to` (YYYY-MM-DD, ≤ 731 วัน, from ≤ to) · `group` = `day`/`week`/`month` (ไม่ระบุ = ≤62 วัน→วัน, ≤366→สัปดาห์, เกิน→เดือน) → `{ range, previousRange, summary, previous, change, series[], byChannel[], byMethod[] }` |
| GET | `/api/v1/admin/reports/sales.csv` | query เดียวกัน → `text/csv` UTF-8 BOM, `Content-Disposition: attachment` · ข้อความที่ขึ้นต้นด้วย `= + - @` เติม `'` นำหน้า |
| GET | `/api/v1/admin/reports/products` | 9.2 สินค้าขายดี — query เดียวกับ sales · นับ `order_items` ของคำสั่งซื้อ `payment_status = paid` ตาม `paid_at` · ยอด = `line_total` (ก่อนส่วนลดระดับคำสั่งซื้อ) → `{ range, summary{items,revenue,products}, top[20]{rank,productId,name,brand,qty,orders,revenue}, byBrand[], byCategory[], topVariants[10]{sku,name,color,size,qty}, bySize[] }` |
| GET | `/api/v1/admin/reports/orders` | 9.2 คำสั่งซื้อ — ทุกคำสั่งซื้อที่ **สร้าง** ในช่วง (`placed_at`) ตามสถานะปัจจุบัน → `{ range, summary{placed,paid,cancelled,awaitingPayment,pendingReview,refunded,storePickup,placedAmount,cancelRate,paidRate}, byStatus[], cancelReasons[5], series[]{placed,paid,cancelled,amount} }` · อัตรา = % ทศนิยม 1 ตำแหน่ง (ตัวหาร 0 → `null`) |
| GET | `/api/v1/admin/reports/bookings` | 9.2 การจอง — ตาม **วันนัดรับ** (`pickup_date`) → `{ range, summary{total,completed,noShow,expired,cancelled,open,showRate,completedValue}, byStatus[], byTime[]{time:'HH:MM'}, byWeekday[7] (0 = จันทร์), topProducts[10], series[] }` · `showRate` = completed ÷ (completed + no_show + expired) |
| GET | `/api/v1/admin/reports/members` | 9.2 สมาชิก — สมัครใหม่ตาม `users.created_at` · ผู้ซื้อ = สมาชิกที่มีคำสั่งซื้อชำระแล้วในช่วง · `firstTime` = ชำระครั้งแรกอยู่ในช่วงนี้ · คะแนนจาก `point_transactions` ในช่วงแยกตาม `type` → `{ range, summary{totalMembers,activeMembers,newMembers,buyers,firstTimeBuyers,returningBuyers,repeatBuyers,repeatRate,revenuePerBuyer,pointsIssued,pointsRedeemed,pointsDeducted}, points[], topCustomers[10], series[]{newMembers} }` |
| GET | `/api/v1/admin/reports/{products,orders,bookings,members}.csv` | 9.2 ไฟล์ CSV ของแต่ละรายงาน (UTF-8 BOM, กัน formula injection) · `dexsin-products_*` อันดับสินค้าทั้งหมด · `dexsin-orders_*` / `dexsin-bookings_*` รายช่วง + แถวรวม · `dexsin-customers_*` ผู้ซื้อทั้งหมดในช่วง |

นิยาม (ยอดขาย): นับคำสั่งซื้อ `payment_status = 'paid'` ตาม `paid_at` (เวลาร้าน, รวมวันสิ้นสุด) · `revenue` = Σ`total_amount` · `productSales` = Σ`subtotal` · `discounts` = โปรโมชั่น + วันเกิด · `aov` = revenue ÷ orders · `items` = Σจำนวนคู่ใน `order_items` · วิธีชำระ = รายการ `payments` ล่าสุดของคำสั่งซื้อ · `demoRevenue`/`demoOrders` = ชำระด้วย `card_demo` (`is_demo = 1`, ไม่ใช่เงินจริง) · `change.*` = % เทียบช่วงก่อนหน้าที่ยาวเท่ากัน (`null` เมื่อช่วงก่อนเป็น 0 แต่ช่วงนี้มียอด) · series รายสัปดาห์ใช้ `key` = วันจันทร์ของสัปดาห์ และ `from`/`to` ถูกตัดให้อยู่ในช่วง · ช่วงที่ไม่มียอดเป็น 0

สต็อก (ใช้ใน 8.4): `inventory.restock(tx, variantId, qty, {by, note})` → movement `restock` · `inventory.adjust(tx, variantId, newOnHand, {by, note})` → movement `adjustment` (ห้ามต่ำกว่า reserved → 409 `STOCK_BELOW_RESERVED`, ยอดเท่าเดิม → 422)

## Contact Us / About Us (ก่อน Phase 8)

| Method | Path | คำอธิบาย |
|---|---|---|
| POST | `/api/v1/contacts` | Guest/Member · `{name 2–150, email, phone? (เบอร์ไทย), topic (general/product/order/booking/payment/partnership/other, ค่าเริ่มต้น general), subject 3–200, message 10–3000}` → 201 `{contact: {ticketNumber: "CTyymmddXXXXX", topic, subject, status: "new", createdAt}}` · `user_id` จาก session (Guest = NULL) · บันทึก IP |
| GET | `/api/v1/pages/about` | `{sections: [{id, key, title, state, body, note, image}], team: [{id, name, role, bio, photo}]}` · `state`: `ready` / `draft` (ข้อความขึ้นต้น `[ร่าง]` หรือ `[ตัวอย่าง]`) / `missing` (`[รอข้อมูลจริง…]` → `body = null`, ข้อความอยู่ใน `note`) |

- ลำดับ middleware ของ `POST /contacts`: originGuard → optionalAuth → validate → `contactLimiter` (5 ครั้ง/ชม./IP — นับเฉพาะคำขอที่ผ่านการตรวจ) → 429 `TOO_MANY_REQUESTS`
- ข้อมูลติดต่อร้าน (ที่อยู่ เบอร์ อีเมล LINE social เวลาทำการ แผนที่) ใช้ `GET /settings/public` เดิม · ค่าที่ขึ้นต้น `[ตั้งค่า…]` หรือว่าง หน้าเว็บแสดงป้าย "รอข้อมูลจริง" · แผนที่รับเฉพาะ `https://www.google.com/maps/embed?…` (CSP `frame-src`)
- Admin ดู/เปลี่ยนสถานะข้อความ และแก้เนื้อหา About → Phase 8

