'use strict';

/**
 * server/services/checkout.service.js — สั่งซื้อและชำระเงิน (Phase 7)
 * ---------------------------------------------------------------------------
 *   paymentOptions()   ช่องทางที่เปิดใช้ (โอนเงิน / พร้อมเพย์ / บัตรจำลอง ตามค่าตั้ง)
 *   quote()            สรุปยอด: สินค้า − โปรโมชั่น − สิทธิ์วันเกิด + ค่าส่ง (ตรวจเงื่อนไขทุกข้อ)
 *   placeOrder()       transaction เดียว: กันสต็อกตาม SKU · บันทึกคำสั่งซื้อ/รายการ/การใช้โปร/สิทธิ์วันเกิด/การชำระเงิน · ล้างตะกร้า
 *   payDemo()          ชำระด้วยบัตรจำลอง (เฉพาะ payment.demo_mode = true) → markPaid ทันที
 *   submitSlip()       แนบหลักฐานการโอน → รอร้านตรวจสอบ (Admin อนุมัติใน Phase 8 ผ่าน markPaid)
 *   cancel()           ลูกค้ายกเลิกได้ระหว่างรอชำระ → คืนสต็อก คืนสิทธิ์โปรโมชั่น/วันเกิด
 *   expireOverdue()    เกิน payment_due_at และยังไม่ส่งหลักฐาน → ยกเลิกอัตโนมัติ
 *   markPaid()         ตัดสต็อกจริง · เพิ่มยอดขาย · ให้คะแนนสะสม (+ โบนัสวันเกิด) — ใช้ซ้ำใน Admin
 *   listOrders(), getOrder()
 *
 * SQL ทุกตัวรันได้ทั้ง MySQL และ SQLite (tests/unit/checkout-service.test.js)
 */

const crypto = require('node:crypto');
const AppError = require('../utils/AppError');
const time = require('../utils/storeTime');
const inventory = require('./inventory');
const { discountFor, eligibleSubtotal, totals, pointsFor } = require('./pricing');
const { isConfigured } = require('./settings.service');
const { lockMember } = require('./locks');
const promptpay = require('../utils/promptpay');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PAYMENT_METHODS = ['bank_transfer', 'promptpay', 'card_demo'];

function randomCode(length) {
  const bytes = crypto.randomBytes(length);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

const num = (v) => (v === null || v === undefined ? null : Number(v));

/** วันเกิดอยู่ในช่วงสิทธิ์หรือไม่ (เวลาร้าน) */
function birthdayInScope(birthDate, scope, at, tz) {
  if (!birthDate) return false;
  const [, bm, bd] = String(birthDate).slice(0, 10).split('-').map(Number);
  const now = time.parts(at, tz);
  if (scope === 'birth_month') return bm === now.m;
  if (scope === 'birth_day') return bm === now.m && bd === now.d;
  // birth_week: ภายใน ±3 วันจากวันเกิดของปีนี้
  const today = Date.UTC(now.y, now.m - 1, now.d);
  return [now.y - 1, now.y, now.y + 1].some((y) => Math.abs(Date.UTC(y, bm - 1, bd) - today) <= 3 * 86400000);
}

function createCheckoutService({ db, settings, cart, now = () => new Date(), timezone = '+07:00' }) {
  const stamp = (d = now()) => time.toDb(d, timezone);

  async function paymentOptions(s) {
    const cfg = s || await settings();
    const banks = Array.isArray(cfg['payment.bank_accounts']) ? cfg['payment.bank_accounts'] : [];
    // demoMode = ร้านยังเปิดโหมดทดลอง → ข้อมูลบัญชีอาจเป็นตัวอย่าง หน้าเว็บต้องแจ้งว่าห้ามโอนเงินจริง
    const demoMode = cfg['payment.demo_mode'] === true;
    const options = [{ method: 'bank_transfer', label: 'โอนเงินผ่านบัญชีธนาคาร', needsSlip: true, demoMode, accounts: banks.filter((b) => b && b.account_no) }];
    // พร้อมเพย์: ตั้งเบอร์/เลข 13 หลัก (ระบบสร้าง QR ใส่ยอดให้) และ/หรืออัปโหลดรูป QR ของร้านเอง (ลูกค้ากรอกยอดเอง)
    const hasId = isConfigured(cfg['payment.promptpay_id']);
    const qrImageUrl = isConfigured(cfg['payment.qr_image']) ? `/uploads/${cfg['payment.qr_image']}` : null;
    if (hasId || qrImageUrl) {
      options.push({ method: 'promptpay', label: 'พร้อมเพย์ / สแกน QR', needsSlip: true, demoMode, promptpayId: hasId ? cfg['payment.promptpay_id'] : null, qrImageUrl });
    }
    if (demoMode) options.push({ method: 'card_demo', label: 'บัตรเครดิต (จำลอง — ไม่มีการตัดเงินจริง)', needsSlip: false, demoMode, demo: true });
    return options;
  }

  // ---------------------------------------------------------------- โปรโมชั่น
  async function promotionFor(run, userId, rawCode, lines, subtotal, at) {
    const code = String(rawCode || '').trim().toUpperCase();
    const fail = (message, reason) => AppError.validation([{ field: 'promoCode', message, reason }]);
    const p = await run.queryOne('SELECT * FROM promotions WHERE code = ? AND deleted_at IS NULL LIMIT 1', [code]);
    if (!p || !(p.is_active === 1 || p.is_active === true)) throw fail('ไม่พบรหัสส่วนลดนี้', 'PROMO_NOT_FOUND');
    if (p.assigned_user_id !== null && Number(p.assigned_user_id) !== Number(userId)) throw fail('ไม่พบรหัสส่วนลดนี้', 'PROMO_NOT_FOUND');
    if (time.fromDb(p.starts_at, timezone) > at) throw fail('รหัสส่วนลดนี้ยังไม่เริ่มใช้งาน', 'PROMO_NOT_STARTED');
    if (time.fromDb(p.ends_at, timezone) <= at) throw fail('รหัสส่วนลดนี้หมดอายุแล้ว', 'PROMO_EXPIRED');
    if (p.usage_limit_total !== null && Number(p.used_count) >= Number(p.usage_limit_total)) throw fail('รหัสส่วนลดนี้ถูกใช้ครบจำนวนแล้ว', 'PROMO_LIMIT');
    if (p.usage_limit_per_user !== null) {
      const [{ n }] = await run.query('SELECT COUNT(*) AS n FROM promotion_usages WHERE promotion_id = ? AND user_id = ? AND is_reverted = 0', [p.id, userId]);
      if (Number(n) >= Number(p.usage_limit_per_user)) throw fail('คุณใช้รหัสส่วนลดนี้ครบสิทธิ์แล้ว', 'PROMO_USER_LIMIT');
    }
    if (subtotal < Number(p.min_order_amount)) {
      throw fail(`ใช้ได้เมื่อซื้อสินค้าครบ ${Number(p.min_order_amount).toLocaleString('th-TH')} บาท`, 'PROMO_MIN_ORDER');
    }
    let targets = null;
    if (p.applies_to === 'targets') targets = await run.query('SELECT category_id, brand_id, product_id FROM promotion_targets WHERE promotion_id = ?', [p.id]);
    const base = eligibleSubtotal(lines, targets);
    if (base <= 0) throw fail('รหัสส่วนลดนี้ใช้ไม่ได้กับสินค้าในตะกร้า', 'PROMO_NOT_APPLICABLE');
    return { promo: p, code, discount: discountFor(p, base) };
  }

  // ---------------------------------------------------------------- สิทธิ์วันเกิด
  async function birthdayStatus(run, userId, subtotal, at = now()) {
    const user = await run.queryOne('SELECT birth_date FROM users WHERE id = ?', [userId]);
    const priv = await run.queryOne(
      'SELECT * FROM birthday_privileges WHERE is_active = 1 AND discount_type IS NOT NULL ORDER BY id LIMIT 1',
    );
    const year = time.parts(at, timezone).y;
    const base = { available: false, privilege: priv ? { id: Number(priv.id), name: priv.name, description: priv.description, stackable: priv.stackable_with_promo === 1 || priv.stackable_with_promo === true } : null };
    if (!priv) return { ...base, reason: 'ร้านยังไม่เปิดสิทธิ์วันเกิด' };
    const birth = user && user.birth_date ? time.fromDb(user.birth_date, timezone).slice(0, 10) : null;
    if (!birth) return { ...base, reason: 'ตั้งวันเกิดในหน้าบัญชีเพื่อรับสิทธิ์' };
    if (!birthdayInScope(birth, priv.valid_scope, at, timezone)) return { ...base, reason: 'ใช้ได้ในช่วงวันเกิดของคุณ' };
    const used = await run.queryOne(
      "SELECT id FROM birthday_claims WHERE user_id = ? AND privilege_id = ? AND claim_year = ? AND benefit_type = 'discount'",
      [userId, priv.id, year],
    );
    if (used) return { ...base, reason: 'ใช้สิทธิ์วันเกิดของปีนี้แล้ว' };
    if (subtotal < Number(priv.min_order_amount)) {
      return { ...base, reason: `ใช้ได้เมื่อซื้อครบ ${Number(priv.min_order_amount).toLocaleString('th-TH')} บาท`, priv };
    }
    return { ...base, available: true, priv, year, discount: discountFor(priv, subtotal) };
  }

  // ---------------------------------------------------------------- สรุปยอด
  async function compute(run, userId, { promoCode, useBirthday }, at) {
    const s = await settings();
    const items = await cart.lines(userId, run);
    if (!items.length) throw AppError.conflict('ตะกร้าว่าง', 'CART_EMPTY');
    const bad = items.filter((l) => l.status !== 'ok');
    if (bad.length) {
      throw AppError.conflict('มีสินค้าในตะกร้าที่หมดหรือจำนวนเกินของที่เหลือ กรุณาปรับตะกร้าก่อน', 'CART_INVALID',
        bad.map((l) => ({ field: `item:${l.id}`, message: l.status })));
    }
    const subtotal = Math.round(items.reduce((sum, l) => sum + l.lineTotal * 100, 0)) / 100;
    const promotion = promoCode ? await promotionFor(run, userId, promoCode, items, subtotal, stamp(at)) : null;
    const birthday = await birthdayStatus(run, userId, subtotal, at);
    if (useBirthday) {
      if (!birthday.available) throw AppError.validation([{ field: 'useBirthday', message: birthday.reason }]);
      if (promotion && !birthday.privilege.stackable) {
        throw AppError.validation([{ field: 'useBirthday', message: 'สิทธิ์วันเกิดใช้ร่วมกับรหัสส่วนลดไม่ได้ เลือกอย่างใดอย่างหนึ่ง' }]);
      }
    }
    const sum = totals({
      subtotal,
      promotionDiscount: promotion ? promotion.discount : 0,
      birthdayDiscount: useBirthday ? birthday.discount : 0,
      flatFee: Number(s['shipping.flat_fee'] ?? 0),
      freeThreshold: s['shipping.free_threshold'] === null || s['shipping.free_threshold'] === undefined ? null : Number(s['shipping.free_threshold']),
    });
    return { s, items, promotion, birthday, useBirthday: !!useBirthday, sum };
  }

  async function quote(userId, input = {}) {
    const c = await compute(db, userId, input, now());
    return {
      items: c.items,
      promotion: c.promotion ? { code: c.promotion.code, name: c.promotion.promo.name, discount: c.promotion.discount } : null,
      birthday: { available: c.birthday.available, reason: c.birthday.reason || null, privilege: c.birthday.privilege, discount: c.birthday.available ? c.birthday.discount : 0, applied: c.useBirthday },
      ...c.sum,
      paymentOptions: await paymentOptions(c.s),
      paymentWindowHours: Number(c.s['order.payment_window_hours'] ?? 24),
    };
  }

  // ---------------------------------------------------------------- สถานะ / ประวัติ
  async function history(tx, orderId, from, to, note, by = null) {
    await tx.query(
      'INSERT INTO order_status_history (order_id, from_status, to_status, note, changed_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [orderId, from, to, note, by, stamp()],
    );
  }

  async function orderLines(run, orderId) {
    const rows = await run.query('SELECT variant_id, quantity, product_id, product_name, size_label FROM order_items WHERE order_id = ?', [orderId]);
    return rows.map((r) => ({ variantId: Number(r.variant_id), quantity: Number(r.quantity), productId: Number(r.product_id), label: `${r.product_name} ไซซ์ ${r.size_label}` }));
  }

  async function placeOrder(userId, { addressId, promoCode, useBirthday = false, paymentMethod, note = null }) {
    await expireOverdue();
    const options = await paymentOptions();
    if (!options.some((o) => o.method === paymentMethod)) {
      throw AppError.validation([{ field: 'paymentMethod', message: 'ช่องทางชำระเงินนี้ยังไม่เปิดใช้งาน' }]);
    }
    const address = await db.queryOne('SELECT * FROM addresses WHERE id = ? AND user_id = ?', [addressId, userId]);
    if (!address) throw AppError.validation([{ field: 'addressId', message: 'กรุณาเลือกที่อยู่จัดส่ง' }]);

    const at = now();
    const orderId = await db.withTransaction(async (tx) => {
      // 10.2: กดสั่งซื้อซ้ำพร้อมกัน (2 แท็บ) → คำขอที่ 2 รอแล้วเห็นตะกร้าว่าง/สิทธิ์รหัสส่วนลดต่อคนที่ใช้ไปแล้ว
      await lockMember(tx, userId);
      const c = await compute(tx, userId, { promoCode, useBirthday }, at);
      const placed = stamp(at);
      const due = stamp(time.addMinutes(at, Number(c.s['order.payment_window_hours'] ?? 24) * 60));
      const p = time.parts(at, timezone);
      const datePart = `${String(p.y).slice(2)}${time.pad(p.m)}${time.pad(p.d)}`;
      const shipAddress = [address.address_line1, address.address_line2, address.subdistrict, address.district].filter(Boolean).join(' ');

      let id = null;
      let orderNumber = null;
      for (let attempt = 0; attempt < 5 && id === null; attempt += 1) {
        orderNumber = `DX${datePart}${randomCode(5)}`;
        try {
          const r = await tx.query(
            `INSERT INTO orders (order_number, user_id, channel, status, payment_status, subtotal, promotion_id, promotion_code,
                                 promotion_discount, birthday_discount, shipping_fee, total_amount,
                                 ship_recipient_name, ship_phone, ship_address, ship_province, ship_postal_code,
                                 customer_note, payment_due_at, placed_at, updated_at)
             VALUES (?, ?, 'online', 'pending_payment', 'unpaid', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [orderNumber, userId, c.sum.subtotal, c.promotion ? c.promotion.promo.id : null, c.promotion ? c.promotion.code : null,
              c.sum.promotionDiscount, c.sum.birthdayDiscount, c.sum.shippingFee, c.sum.total,
              address.recipient_name, address.phone, shipAddress, address.province, address.postal_code,
              note, due, placed, placed],
          );
          id = Number(r.insertId);
        } catch (error) {
          if (error.code !== 'ER_DUP_ENTRY') throw error;
        }
      }
      if (id === null) throw new Error('สร้างเลขคำสั่งซื้อไม่สำเร็จ');

      for (const l of c.items) {
        await tx.query(
          `INSERT INTO order_items (order_id, variant_id, product_id, product_name, brand_name, color_name, size_label, sku, unit_price, quantity, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, l.variantId, l.productId, l.name, l.brandName, l.color.name, l.size.label, l.sku, l.unitPrice, l.quantity, l.lineTotal],
        );
      }
      await inventory.reserve(tx, c.items.map((l) => ({ variantId: l.variantId, quantity: l.quantity, label: `${l.name} ไซซ์ ${l.size.label}` })),
        { refType: 'order', refId: id, by: userId, note: orderNumber });

      if (c.promotion) {
        const used = await tx.query(
          'UPDATE promotions SET used_count = used_count + 1 WHERE id = ? AND (usage_limit_total IS NULL OR used_count < usage_limit_total)',
          [c.promotion.promo.id],
        );
        if (Number(used.affectedRows) !== 1) throw AppError.validation([{ field: 'promoCode', message: 'รหัสส่วนลดนี้ถูกใช้ครบจำนวนแล้ว' }]);
        await tx.query('INSERT INTO promotion_usages (promotion_id, user_id, order_id, discount_amount, used_at) VALUES (?, ?, ?, ?, ?)',
          [c.promotion.promo.id, userId, id, c.sum.promotionDiscount, placed]);
      }
      if (c.useBirthday) {
        try {
          await tx.query(
            "INSERT INTO birthday_claims (user_id, privilege_id, claim_year, benefit_type, order_id, amount, claimed_at) VALUES (?, ?, ?, 'discount', ?, ?, ?)",
            [userId, c.birthday.priv.id, c.birthday.year, id, c.sum.birthdayDiscount, placed],
          );
        } catch (error) {
          if (error.code === 'ER_DUP_ENTRY') throw AppError.validation([{ field: 'useBirthday', message: 'ใช้สิทธิ์วันเกิดของปีนี้แล้ว' }]);
          throw error;
        }
      }
      await tx.query('INSERT INTO payments (order_id, method, amount, status, is_demo, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [id, paymentMethod, c.sum.total, 'pending', paymentMethod === 'card_demo' ? 1 : 0, placed]);
      await history(tx, id, null, 'pending_payment', 'สร้างคำสั่งซื้อ', userId);
      await tx.query('DELETE FROM cart_items WHERE user_id = ?', [userId]);
      return { id, orderNumber };
    });
    return getOrder(userId, orderId.orderNumber);
  }

  // ---------------------------------------------------------------- ชำระเงินแล้ว
  async function activeLoyaltyRule(run, at) {
    const rules = await run.query('SELECT * FROM loyalty_rules WHERE is_active = 1 ORDER BY id DESC');
    const t = stamp(at);
    return rules.find((r) => (!r.starts_at || time.fromDb(r.starts_at, timezone) <= t) && (!r.ends_at || time.fromDb(r.ends_at, timezone) > t)) || null;
  }

  async function addPoints(tx, userId, points, { type, refType, refId, description, expiresAt = null, by = null }) {
    const acc = await tx.queryOne('SELECT user_id FROM loyalty_accounts WHERE user_id = ?', [userId]);
    if (!acc) await tx.query('INSERT INTO loyalty_accounts (user_id, points_balance, lifetime_earned, lifetime_redeemed) VALUES (?, 0, 0, 0)', [userId]);
    await tx.query('UPDATE loyalty_accounts SET points_balance = points_balance + ?, lifetime_earned = lifetime_earned + ? WHERE user_id = ?', [points, points, userId]);
    const { points_balance: balance } = await tx.queryOne('SELECT points_balance FROM loyalty_accounts WHERE user_id = ?', [userId]);
    await tx.query(
      `INSERT INTO point_transactions (user_id, type, points, balance_after, reference_type, reference_id, description, expires_at, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, type, points, balance, refType, refId, description, expiresAt, by, stamp()],
    );
  }

  /**
   * ยืนยันการชำระเงิน — ต้องเรียกภายใน transaction
   * @param {{ by?: number|null, note?: string }} opts  by = id ของ Admin (null = ระบบ/ชำระจำลอง)
   */
  async function markPaid(tx, orderId, { by = null, note = 'ชำระเงินแล้ว' } = {}) {
    const at = now();
    const paidAt = stamp(at);
    const order = await tx.queryOne('SELECT * FROM orders WHERE id = ?', [orderId]);
    const r = await tx.query(
      "UPDATE orders SET status = 'paid', payment_status = 'paid', paid_at = ?, updated_at = ? WHERE id = ? AND status = 'pending_payment'",
      [paidAt, paidAt, orderId],
    );
    if (Number(r.affectedRows) !== 1) throw AppError.conflict('คำสั่งซื้อนี้ไม่ได้อยู่ในสถานะรอชำระเงิน', 'ORDER_STATE');
    const lines = await orderLines(tx, orderId);
    await inventory.sell(tx, lines, { refType: 'order', refId: orderId, by, note: order.order_number });
    for (const l of lines) await tx.query('UPDATE products SET sold_count = sold_count + ? WHERE id = ?', [l.quantity, l.productId]);
    await tx.query("UPDATE payments SET status = 'approved', reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE order_id = ? AND status IN ('pending','submitted')",
      [by, paidAt, paidAt, orderId]);

    // คะแนนสะสม: จากยอดสินค้าหลังหักส่วนลด (ไม่รวมค่าส่ง)
    const rule = await activeLoyaltyRule(tx, at);
    const points = pointsFor(Number(order.total_amount) - Number(order.shipping_fee), rule);
    if (points > 0) {
      const expires = rule.points_expiry_days ? stamp(time.addMinutes(at, Number(rule.points_expiry_days) * 1440)) : null;
      await addPoints(tx, order.user_id, points, { type: 'earn', refType: 'order', refId: orderId, description: `คะแนนจากคำสั่งซื้อ ${order.order_number}`, expiresAt: expires, by });
      await tx.query('UPDATE orders SET points_earned = ? WHERE id = ?', [points, orderId]);
    }
    // โบนัสวันเกิด: ครั้งแรกที่ชำระเงินในช่วงวันเกิดของปีนี้
    const priv = await tx.queryOne('SELECT * FROM birthday_privileges WHERE is_active = 1 AND bonus_points > 0 ORDER BY id LIMIT 1');
    const user = await tx.queryOne('SELECT birth_date FROM users WHERE id = ?', [order.user_id]);
    if (priv && user && user.birth_date && birthdayInScope(time.fromDb(user.birth_date, timezone).slice(0, 10), priv.valid_scope, at, timezone)) {
      const year = time.parts(at, timezone).y;
      const claimed = await tx.queryOne("SELECT id FROM birthday_claims WHERE user_id = ? AND privilege_id = ? AND claim_year = ? AND benefit_type = 'bonus_points'", [order.user_id, priv.id, year]);
      if (!claimed) {
        const claim = await tx.query(
          "INSERT INTO birthday_claims (user_id, privilege_id, claim_year, benefit_type, order_id, amount, claimed_at) VALUES (?, ?, ?, 'bonus_points', ?, ?, ?)",
          [order.user_id, priv.id, year, orderId, priv.bonus_points, paidAt],
        );
        await addPoints(tx, order.user_id, Number(priv.bonus_points), { type: 'birthday_bonus', refType: 'birthday_claim', refId: Number(claim.insertId), description: `โบนัสวันเกิด ${year}`, by });
      }
    }
    await history(tx, orderId, 'pending_payment', 'paid', note, by);
    return { points };
  }

  async function ownOrder(run, userId, orderNumber) {
    const o = await run.queryOne('SELECT * FROM orders WHERE order_number = ? AND user_id = ?', [orderNumber, userId]);
    if (!o) throw AppError.notFound('ไม่พบคำสั่งซื้อนี้', 'ORDER_NOT_FOUND');
    return o;
  }

  async function payDemo(userId, orderNumber) {
    const s = await settings();
    if (s['payment.demo_mode'] !== true) throw AppError.forbidden('ร้านปิดการชำระเงินแบบจำลองแล้ว', 'DEMO_PAYMENT_DISABLED');
    await db.withTransaction(async (tx) => {
      const o = await ownOrder(tx, userId, orderNumber);
      const pay = await tx.queryOne("SELECT method FROM payments WHERE order_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1", [o.id]);
      if (!pay || pay.method !== 'card_demo') throw AppError.conflict('คำสั่งซื้อนี้ไม่ได้เลือกชำระด้วยบัตรจำลอง', 'PAYMENT_METHOD');
      if (time.fromDb(o.payment_due_at, timezone) <= stamp()) throw AppError.conflict('เกินเวลาชำระเงินแล้ว', 'PAYMENT_EXPIRED');
      await markPaid(tx, o.id, { by: null, note: 'ชำระด้วยบัตรจำลอง (Demo — ไม่มีการตัดเงินจริง)' });
    });
    return getOrder(userId, orderNumber);
  }

  /**
   * @param {object} file  ข้อมูลจาก middleware/upload.js (เก็บใน storage/private แล้ว)
   */
  async function submitSlip(userId, orderNumber, { file, transferReference = null, transferredAt = null }) {
    await db.withTransaction(async (tx) => {
      const o = await ownOrder(tx, userId, orderNumber);
      if (o.status !== 'pending_payment' || !['unpaid', 'rejected'].includes(o.payment_status)) {
        throw AppError.conflict('คำสั่งซื้อนี้ส่งหลักฐานไม่ได้ในสถานะปัจจุบัน', 'ORDER_STATE');
      }
      if (time.fromDb(o.payment_due_at, timezone) <= stamp()) throw AppError.conflict('เกินเวลาชำระเงินแล้ว คำสั่งซื้อจะถูกยกเลิก', 'PAYMENT_EXPIRED');
      const pay = await tx.queryOne("SELECT id, method FROM payments WHERE order_id = ? AND status IN ('pending','rejected') ORDER BY id DESC LIMIT 1", [o.id]);
      if (!pay || !['bank_transfer', 'promptpay'].includes(pay.method)) throw AppError.conflict('คำสั่งซื้อนี้ไม่ต้องแนบหลักฐานการโอน', 'PAYMENT_METHOD');
      const media = await tx.query(
        `INSERT INTO media_files (context, visibility, file_path, original_name, mime_type, size_bytes, width, height, checksum_sha256, uploaded_by, created_at)
         VALUES ('payment_slip', 'private', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [file.filePath, String(file.originalName || 'slip').slice(0, 255), file.mimeType, file.sizeBytes, file.width || null, file.height || null, file.checksum || null, userId, stamp()],
      );
      await tx.query(
        "UPDATE payments SET status = 'submitted', slip_media_id = ?, transfer_reference = ?, transferred_at = ?, reject_reason = NULL, updated_at = ? WHERE id = ?",
        [Number(media.insertId), transferReference, transferredAt, stamp(), pay.id],
      );
      await tx.query("UPDATE orders SET payment_status = 'pending_review', updated_at = ? WHERE id = ?", [stamp(), o.id]);
      await history(tx, o.id, 'pending_payment', 'pending_payment', 'ลูกค้าแนบหลักฐานการโอน รอร้านตรวจสอบ', userId);
    });
    return getOrder(userId, orderNumber);
  }

  // ---------------------------------------------------------------- ยกเลิก / หมดเวลา
  async function cancelOrder(tx, order, { by = null, reason }) {
    const at = stamp();
    const r = await tx.query(
      "UPDATE orders SET status = 'cancelled', cancelled_at = ?, cancel_reason = ?, updated_at = ? WHERE id = ? AND status = 'pending_payment'",
      [at, reason, at, order.id],
    );
    if (Number(r.affectedRows) !== 1) throw AppError.conflict('คำสั่งซื้อนี้ยกเลิกไม่ได้แล้ว', 'ORDER_STATE');
    await inventory.release(tx, await orderLines(tx, order.id), { refType: 'order', refId: order.id, by, note: `ยกเลิก ${order.order_number}` });
    const usage = await tx.queryOne('SELECT id, promotion_id FROM promotion_usages WHERE order_id = ? AND is_reverted = 0', [order.id]);
    if (usage) {
      await tx.query('UPDATE promotion_usages SET is_reverted = 1 WHERE id = ?', [usage.id]);
      await tx.query('UPDATE promotions SET used_count = used_count - 1 WHERE id = ? AND used_count > 0', [usage.promotion_id]);
    }
    // คืนสิทธิ์วันเกิดที่ใช้กับคำสั่งซื้อนี้
    await tx.query("DELETE FROM birthday_claims WHERE order_id = ? AND benefit_type = 'discount'", [order.id]);
    await tx.query("UPDATE payments SET status = 'rejected', reject_reason = ?, updated_at = ? WHERE order_id = ? AND status IN ('pending','submitted')", [reason, at, order.id]);
    await history(tx, order.id, 'pending_payment', 'cancelled', reason, by);
  }

  async function cancel(userId, orderNumber) {
    await db.withTransaction(async (tx) => {
      const o = await ownOrder(tx, userId, orderNumber);
      if (o.status !== 'pending_payment' || o.payment_status === 'pending_review') {
        throw AppError.conflict(o.payment_status === 'pending_review' ? 'ส่งหลักฐานการโอนแล้ว กรุณาติดต่อร้านเพื่อยกเลิก' : 'คำสั่งซื้อนี้ยกเลิกไม่ได้แล้ว', 'ORDER_STATE');
      }
      await cancelOrder(tx, o, { by: userId, reason: 'ลูกค้ายกเลิกคำสั่งซื้อ' });
    });
    return getOrder(userId, orderNumber);
  }

  async function expireOverdue() {
    const rows = await db.query(
      "SELECT id FROM orders WHERE status = 'pending_payment' AND payment_status IN ('unpaid','rejected') AND payment_due_at IS NOT NULL AND payment_due_at <= ? ORDER BY id LIMIT 50",
      [stamp()],
    );
    let expired = 0;
    for (const { id } of rows) {
      try {
        await db.withTransaction(async (tx) => {
          const o = await tx.queryOne('SELECT * FROM orders WHERE id = ?', [id]);
          if (o.status !== 'pending_payment' || !['unpaid', 'rejected'].includes(o.payment_status)) return;
          await cancelOrder(tx, o, { reason: 'เกินเวลาชำระเงิน ระบบยกเลิกอัตโนมัติ' });
          expired += 1;
        });
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
      }
    }
    return expired;
  }

  // ---------------------------------------------------------------- อ่านข้อมูล
  function orderSummary(o) {
    return {
      orderNumber: o.order_number,
      status: o.status,
      paymentStatus: o.payment_status,
      subtotal: num(o.subtotal),
      promotionCode: o.promotion_code,
      promotionDiscount: num(o.promotion_discount),
      birthdayDiscount: num(o.birthday_discount),
      shippingFee: num(o.shipping_fee),
      total: num(o.total_amount),
      pointsEarned: Number(o.points_earned) || 0,
      placedAt: time.iso(o.placed_at, timezone),
      paidAt: time.iso(o.paid_at, timezone),
      paymentDueAt: time.iso(o.payment_due_at, timezone),
      cancelledAt: time.iso(o.cancelled_at, timezone),
      cancelReason: o.cancel_reason,
    };
  }

  async function listOrders(userId) {
    await expireOverdue();
    const rows = await db.query(
      `SELECT o.*, (SELECT COALESCE(SUM(quantity), 0) FROM order_items oi WHERE oi.order_id = o.id) AS item_count,
              (SELECT product_name FROM order_items oi WHERE oi.order_id = o.id ORDER BY oi.id LIMIT 1) AS first_item
         FROM orders o WHERE o.user_id = ? ORDER BY o.placed_at DESC, o.id DESC LIMIT 50`,
      [userId],
    );
    return rows.map((o) => ({ ...orderSummary(o), itemCount: Number(o.item_count), firstItem: o.first_item }));
  }

  async function getOrder(userId, orderNumber) {
    await expireOverdue();
    const o = await ownOrder(db, userId, orderNumber);
    const [items, pay, hist] = await Promise.all([
      db.query(
        `SELECT oi.*, p.slug FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ? ORDER BY oi.id`,
        [o.id],
      ),
      db.queryOne('SELECT method, amount, status, is_demo, transfer_reference, transferred_at, reject_reason, slip_media_id FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1', [o.id]),
      db.query('SELECT to_status, note, created_at FROM order_status_history WHERE order_id = ? ORDER BY created_at, id', [o.id]),
    ]);
    const options = await paymentOptions();
    return {
      ...orderSummary(o),
      shipping: { recipientName: o.ship_recipient_name, phone: o.ship_phone, address: o.ship_address, province: o.ship_province, postalCode: o.ship_postal_code, carrier: o.shipping_carrier, trackingNumber: o.tracking_number },
      note: o.customer_note,
      items: items.map((i) => ({
        productName: i.product_name, brandName: i.brand_name, colorName: i.color_name, sizeLabel: i.size_label,
        sku: i.sku, unitPrice: num(i.unit_price), quantity: Number(i.quantity), lineTotal: num(i.line_total), slug: i.slug,
      })),
      payment: pay ? {
        method: pay.method,
        amount: num(pay.amount),
        status: pay.status,
        isDemo: pay.is_demo === 1 || pay.is_demo === true,
        hasSlip: pay.slip_media_id !== null,
        transferReference: pay.transfer_reference,
        transferredAt: time.iso(pay.transferred_at, timezone),
        rejectReason: pay.reject_reason,
        option: options.find((x) => x.method === pay.method) || null,
      } : null,
      timeline: hist.map((h) => ({ status: h.to_status, note: h.note, at: time.iso(h.created_at, timezone) })),
      canCancel: o.status === 'pending_payment' && o.payment_status !== 'pending_review',
      canSubmitSlip: o.status === 'pending_payment' && ['unpaid', 'rejected'].includes(o.payment_status) && !!pay && ['bank_transfer', 'promptpay'].includes(pay.method),
      canPayDemo: o.status === 'pending_payment' && !!pay && pay.method === 'card_demo' && pay.status === 'pending',
      promptpayQr: qrFor(o, pay, options),
    };
  }

  /**
   * QR ที่ลูกค้าเห็นตอนรอชำระด้วยพร้อมเพย์ (ยังไม่แนบหลักฐาน/ถูกปฏิเสธ)
   *   kind 'image'     รูป QR ที่ร้านอัปโหลดเอง (มาก่อน — ร้านเลือกเอง) · ลูกค้าต้องกรอกยอดเอง (fixedAmount: false)
   *   kind 'generated' QR ที่ระบบสร้างจากเบอร์/เลข 13 หลัก ใส่ยอดให้แล้ว (GET /orders/:no/promptpay-qr)
   */
  function qrFor(o, pay, options) {
    const opt = options.find((x) => x.method === 'promptpay');
    const waiting = pay && pay.method === 'promptpay' && o.status === 'pending_payment' && ['unpaid', 'rejected'].includes(o.payment_status);
    if (!opt || !waiting) return null;
    const amount = num(o.total_amount);
    const account = opt.promptpayId ? promptpay.maskId(opt.promptpayId) : null;
    if (opt.qrImageUrl) return { kind: 'image', url: opt.qrImageUrl, amount, fixedAmount: false, account };
    if (promptpay.accountOf(opt.promptpayId)) {
      return { kind: 'generated', url: `/api/v1/orders/${encodeURIComponent(o.order_number)}/promptpay-qr`, amount, fixedAmount: true, account };
    }
    return null;
  }

  /** QR แบบระบบสร้าง (มีเบอร์/เลข 13 หลัก) ใช้ได้ไหม — ใช้กับ endpoint รูป QR */
  function qrAllowed(o, pay, options) {
    const opt = options.find((x) => x.method === 'promptpay');
    return Boolean(opt && promptpay.accountOf(opt.promptpayId) && pay && pay.method === 'promptpay'
      && o.status === 'pending_payment' && ['unpaid', 'rejected'].includes(o.payment_status));
  }

  /**
   * payload QR พร้อมเพย์ของคำสั่งซื้อ (ยอด = total_amount จากฐานข้อมูล ไม่รับยอดจากหน้าเว็บ)
   * เจ้าของคำสั่งซื้อเท่านั้น (ownOrder) · ชำระแล้ว/ยกเลิก/ส่งหลักฐานแล้ว/ไม่ใช่พร้อมเพย์ → 409
   */
  async function promptpayQr(userId, orderNumber) {
    await expireOverdue();
    const o = await ownOrder(db, userId, orderNumber);
    const pay = await db.queryOne('SELECT method FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1', [o.id]);
    const options = await paymentOptions();
    if (!qrAllowed(o, pay, options)) throw AppError.conflict('คำสั่งซื้อนี้ไม่ได้รอชำระด้วยพร้อมเพย์แล้ว', 'PROMPTPAY_UNAVAILABLE');
    const id = options.find((x) => x.method === 'promptpay').promptpayId;
    return { payload: promptpay.buildPayload(id, num(o.total_amount)), amount: num(o.total_amount) };
  }

  return { paymentOptions, quote, placeOrder, payDemo, submitSlip, cancel, expireOverdue, markPaid, cancelOrder, listOrders, getOrder, birthdayStatus, addPoints, promptpayQr };
}

module.exports = { createCheckoutService, birthdayInScope, randomCode, PAYMENT_METHODS };
