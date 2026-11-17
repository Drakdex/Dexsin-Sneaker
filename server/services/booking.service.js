'use strict';

/**
 * server/services/booking.service.js — จองสินค้าเพื่อมารับและลองที่ร้าน (Phase 7)
 * ---------------------------------------------------------------------------
 *   slots()    ช่วงเวลานัดรับที่ยังว่าง จากเวลาทำการร้าน (store.business_hours) และค่าตั้ง booking.*
 *   create()   transaction เดียว: ตรวจช่วงเวลา/โควตา → กันสต็อก SKU → บันทึกการจอง
 *   list(), get(), cancel()
 *   expireOverdue()  เลยเวลานัด + booking.grace_hours แล้วยังไม่มารับ → คืนสต็อก
 *                    (pending/confirmed → expired · ready → no_show)
 * การยืนยัน/พร้อมรับ/รับสินค้า ทำโดย Admin ใน Phase 8
 */

const AppError = require('../utils/AppError');
const time = require('../utils/storeTime');
const inventory = require('./inventory');
const { isSellable } = require('./cart.service');
const { randomCode } = require('./checkout.service');
const { lockMember, lockBookingSlots } = require('./locks');

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const ACTIVE = ['pending', 'confirmed', 'ready'];
const ACTIVE_SQL = "('pending','confirmed','ready')";

const toMin = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
const toHhmm = (min) => `${time.pad(Math.floor(min / 60))}:${time.pad(min % 60)}`;

function cfgFrom(s) {
  const n = (k, d) => Math.max(0, Math.trunc(Number(s[k] ?? d)));
  return {
    hours: s['store.business_hours'] && typeof s['store.business_hours'] === 'object' ? s['store.business_hours'] : {},
    maxDaysAhead: n('booking.max_days_ahead', 14),
    minHoursAhead: n('booking.min_hours_ahead', 3),
    slotMinutes: Math.max(15, n('booking.slot_minutes', 60)),
    maxPerSlot: n('booking.max_per_slot', 6),
    maxActivePerUser: n('booking.max_active_per_user', 3),
    maxQty: Math.max(1, Math.min(5, n('booking.max_qty', 2))),
    graceHours: n('booking.grace_hours', 2),
  };
}

/** ช่วงเวลาเริ่มของวันหนึ่ง ('YYYY-MM-DD') ตามเวลาทำการ */
function dayStarts(cfg, dateStr) {
  const wd = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
  const span = cfg.hours[DAY_KEYS[wd]];
  if (!Array.isArray(span) || span.length !== 2) return [];
  const out = [];
  for (let t = toMin(span[0]); t + cfg.slotMinutes <= toMin(span[1]); t += cfg.slotMinutes) out.push(toHhmm(t));
  return out;
}

function createBookingService({ db, settings, now = () => new Date(), timezone = '+07:00' }) {
  const stamp = (d = now()) => time.toDb(d, timezone);

  async function config() { return cfgFrom(await settings()); }

  function dateList(cfg, at) {
    const p = time.parts(at, timezone);
    const base = Date.UTC(p.y, p.m - 1, p.d);
    return Array.from({ length: cfg.maxDaysAhead + 1 }, (_, i) => new Date(base + i * 86400000).toISOString().slice(0, 10));
  }

  async function slotCounts(run, from, to) {
    const rows = await run.query(
      `SELECT pickup_date, pickup_time, COUNT(*) AS n FROM bookings
        WHERE status IN ${ACTIVE_SQL} AND pickup_date BETWEEN ? AND ? GROUP BY pickup_date, pickup_time`,
      [from, to],
    );
    const map = new Map();
    for (const r of rows) map.set(`${time.fromDb(r.pickup_date, timezone).slice(0, 10)} ${String(r.pickup_time).slice(0, 5)}`, Number(r.n));
    return map;
  }

  /** ช่วงเวลาที่จองได้ทั้งหมด [{date, weekday, slots:[{time, available}]}] */
  async function slots() {
    const cfg = await config();
    const at = now();
    const earliest = time.toDb(time.addMinutes(at, cfg.minHoursAhead * 60), timezone);
    const days = dateList(cfg, at);
    const counts = await slotCounts(db, days[0], days[days.length - 1]);
    return {
      maxQty: cfg.maxQty,
      slotMinutes: cfg.slotMinutes,
      days: days.map((date) => ({
        date,
        weekday: DAY_KEYS[new Date(`${date}T00:00:00Z`).getUTCDay()],
        slots: dayStarts(cfg, date)
          .filter((t) => `${date} ${t}:00` >= earliest)
          .map((t) => ({ time: t, available: (counts.get(`${date} ${t}`) || 0) < cfg.maxPerSlot })),
      })).filter((d) => d.slots.length > 0),
    };
  }

  function toBooking(r) {
    return {
      bookingNumber: r.booking_number,
      status: r.status,
      quantity: Number(r.quantity),
      unitPrice: Number(r.unit_price),
      pickupDate: time.fromDb(r.pickup_date, timezone).slice(0, 10),
      pickupTime: String(r.pickup_time).slice(0, 5),
      note: r.customer_note,
      cancelReason: r.cancel_reason,
      createdAt: time.iso(r.created_at, timezone),
      product: { name: r.name, slug: r.slug, brandName: r.brand_name, colorName: r.color_name, sizeLabel: r.size_label, sku: r.sku },
      canCancel: r.status === 'pending' || r.status === 'confirmed',
    };
  }

  const BOOKING_SQL = `
    SELECT bk.*, p.name, p.slug, b.name AS brand_name, pc.color_name, s.label AS size_label, pv.sku
      FROM bookings bk
      JOIN product_variants pv ON pv.id = bk.variant_id
      JOIN product_colors pc   ON pc.id = pv.color_id
      JOIN sizes s             ON s.id = pv.size_id
      JOIN products p          ON p.id = pv.product_id
      JOIN brands b            ON b.id = p.brand_id`;

  async function create(userId, { variantId, quantity = 1, pickupDate, pickupTime: rawTime, note = null }) {
    await expireOverdue();
    const pickupTime = String(rawTime || '').slice(0, 5);
    const cfg = await config();
    const at = now();
    const field = (f, message) => AppError.validation([{ field: f, message }]);
    if (quantity > cfg.maxQty) throw field('quantity', `จองได้สูงสุด ${cfg.maxQty} คู่ต่อครั้ง`);
    const days = dateList(cfg, at);
    if (!days.includes(pickupDate)) throw field('pickupDate', `เลือกวันที่ภายใน ${cfg.maxDaysAhead} วันนับจากวันนี้`);
    if (!dayStarts(cfg, pickupDate).includes(pickupTime)) throw field('pickupTime', 'ช่วงเวลานี้อยู่นอกเวลาทำการของร้าน');
    if (`${pickupDate} ${pickupTime}:00` < time.toDb(time.addMinutes(at, cfg.minHoursAhead * 60), timezone)) {
      throw field('pickupTime', `ต้องจองล่วงหน้าอย่างน้อย ${cfg.minHoursAhead} ชั่วโมง`);
    }

    const number = await db.withTransaction(async (tx) => {
      // 10.2: นับ "การจองที่เปิดอยู่ต่อคน" และ "ความจุช่วงเวลา" แล้วค่อยเพิ่ม → ต้องทำทีละคำขอ
      await lockBookingSlots(tx);
      await lockMember(tx, userId);
      const v = await tx.queryOne(
        `SELECT pv.id, pv.is_active AS variant_active, pc.is_active AS color_active, p.status, p.is_bookable, p.name,
                p.base_price, p.sale_price, s.label AS size_label, b.is_active AS brand_active, cat.is_active AS category_active
           FROM product_variants pv
           JOIN product_colors pc ON pc.id = pv.color_id
           JOIN sizes s           ON s.id = pv.size_id
           JOIN products p        ON p.id = pv.product_id
           JOIN brands b          ON b.id = p.brand_id
           JOIN categories cat    ON cat.id = p.category_id
          WHERE pv.id = ?`, [variantId],
      );
      if (!v || !isSellable(v)) throw AppError.notFound('ไม่พบสินค้าตัวเลือกนี้', 'VARIANT_NOT_FOUND');
      if (!(v.is_bookable === 1 || v.is_bookable === true)) throw AppError.conflict('สินค้านี้ไม่เปิดให้จองลองที่ร้าน', 'NOT_BOOKABLE');

      const [{ n: mine }] = await tx.query(`SELECT COUNT(*) AS n FROM bookings WHERE user_id = ? AND status IN ${ACTIVE_SQL}`, [userId]);
      if (Number(mine) >= cfg.maxActivePerUser) {
        throw AppError.conflict(`มีการจองที่ยังไม่เสร็จสิ้นครบ ${cfg.maxActivePerUser} รายการแล้ว`, 'BOOKING_LIMIT');
      }
      const [{ n: inSlot }] = await tx.query(
        `SELECT COUNT(*) AS n FROM bookings WHERE pickup_date = ? AND pickup_time = ? AND status IN ${ACTIVE_SQL}`,
        [pickupDate, `${pickupTime}:00`],
      );
      if (Number(inSlot) >= cfg.maxPerSlot) throw AppError.conflict('ช่วงเวลานี้เต็มแล้ว กรุณาเลือกเวลาอื่น', 'SLOT_FULL');

      const p = time.parts(at, timezone);
      const datePart = `${String(p.y).slice(2)}${time.pad(p.m)}${time.pad(p.d)}`;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const bookingNumber = `BK${datePart}${randomCode(5)}`;
        let id;
        try {
          const r = await tx.query(
            `INSERT INTO bookings (booking_number, user_id, variant_id, quantity, unit_price, pickup_date, pickup_time, status, customer_note, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
            [bookingNumber, userId, variantId, quantity, Number(v.sale_price ?? v.base_price), pickupDate, `${pickupTime}:00`, note, stamp(at), stamp(at)],
          );
          id = Number(r.insertId);
        } catch (error) {
          if (error.code === 'ER_DUP_ENTRY') continue;
          throw error;
        }
        await inventory.reserve(tx, [{ variantId, quantity, label: `${v.name} ไซซ์ ${v.size_label}` }],
          { refType: 'booking', refId: id, by: userId, note: bookingNumber });
        return bookingNumber;
      }
      throw new Error('สร้างเลขการจองไม่สำเร็จ');
    });
    return get(userId, number);
  }

  async function list(userId) {
    await expireOverdue();
    const rows = await db.query(`${BOOKING_SQL} WHERE bk.user_id = ? ORDER BY bk.created_at DESC, bk.id DESC LIMIT 50`, [userId]);
    return rows.map(toBooking);
  }

  async function get(userId, bookingNumber) {
    const r = await db.queryOne(`${BOOKING_SQL} WHERE bk.booking_number = ? AND bk.user_id = ?`, [bookingNumber, userId]);
    if (!r) throw AppError.notFound('ไม่พบการจองนี้', 'BOOKING_NOT_FOUND');
    return toBooking(r);
  }

  /** ปิดการจองและคืนสต็อก — ต้องเรียกภายใน transaction · ใช้ซ้ำใน Admin */
  async function close(tx, booking, { status, reason = null, by = null, from = ['pending', 'confirmed'] }) {
    const at = stamp();
    const marks = from.map(() => '?').join(',');
    const r = await tx.query(
      `UPDATE bookings SET status = ?, cancel_reason = ?, cancelled_at = ?, updated_at = ? WHERE id = ? AND status IN (${marks})`,
      [status, reason, at, at, booking.id, ...from],
    );
    if (Number(r.affectedRows) !== 1) throw AppError.conflict('การจองนี้ยกเลิกไม่ได้แล้ว', 'BOOKING_STATE');
    await inventory.release(tx, [{ variantId: Number(booking.variant_id), quantity: Number(booking.quantity) }],
      { refType: 'booking', refId: booking.id, by, note: `${status} ${booking.booking_number}` });
  }

  async function cancel(userId, bookingNumber) {
    await db.withTransaction(async (tx) => {
      const b = await tx.queryOne('SELECT * FROM bookings WHERE booking_number = ? AND user_id = ?', [bookingNumber, userId]);
      if (!b) throw AppError.notFound('ไม่พบการจองนี้', 'BOOKING_NOT_FOUND');
      await close(tx, b, { status: 'cancelled', reason: 'ลูกค้ายกเลิกการจอง', by: userId });
    });
    return get(userId, bookingNumber);
  }

  async function expireOverdue() {
    const cfg = await config();
    const cutoff = time.toDb(time.addMinutes(now(), -cfg.graceHours * 60), timezone);
    const [day, clock] = cutoff.split(' ');
    const rows = await db.query(
      `SELECT id FROM bookings WHERE status IN ${ACTIVE_SQL} AND (pickup_date < ? OR (pickup_date = ? AND pickup_time <= ?)) ORDER BY id LIMIT 50`,
      [day, day, clock],
    );
    let expired = 0;
    for (const { id } of rows) {
      try {
        await db.withTransaction(async (tx) => {
          const b = await tx.queryOne('SELECT * FROM bookings WHERE id = ?', [id]);
          if (!ACTIVE.includes(b.status)) return;
          await close(tx, b, b.status === 'ready'
            ? { status: 'no_show', reason: 'ไม่มารับตามเวลานัด', from: ['ready'] }
            : { status: 'expired', reason: 'เลยเวลานัดรับ ระบบคืนสต็อกอัตโนมัติ' });
          expired += 1;
        });
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
      }
    }
    return expired;
  }

  return { slots, create, list, get, cancel, close, expireOverdue, config };
}

module.exports = { createBookingService, dayStarts, cfgFrom };
