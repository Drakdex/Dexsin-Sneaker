'use strict';

/**
 * server/services/admin/reports.service.js — รายงานและสถิติ (Phase 9)
 * ---------------------------------------------------------------------------
 * อ่านข้อมูลจริงจากฐานข้อมูลอย่างเดียว (ไม่เขียน) · ช่วงวันที่เป็นเวลาร้าน (+07:00) รวมวันสิ้นสุด
 *   range()   preset (7d/14d/30d/90d/this_month/last_month/this_year) หรือ from–to (≤ 731 วัน)
 *   sales()   ยอดขาย/รายได้ — นิยาม: คำสั่งซื้อที่ payment_status = 'paid' นับตามวันที่ชำระ (paid_at)
 *               รายได้สุทธิ = total_amount · ยอดสินค้า = subtotal · ส่วนลด = โปรโมชั่น + วันเกิด · ค่าส่ง = shipping_fee
 *               วิธีชำระ = รายการชำระล่าสุดของคำสั่งซื้อ · ยอดที่ชำระด้วยบัตรจำลอง (is_demo) แยกไว้ใน demoRevenue
 *             + ช่วงก่อนหน้าที่ยาวเท่ากัน (เทียบ %) + series รายวัน/สัปดาห์ (เริ่มจันทร์)/เดือน เติมช่วงที่ไม่มีข้อมูลเป็น 0
 *   salesCsv() แถวสำหรับ Export CSV
 *   9.2  products() สินค้าขายดี · orders() คำสั่งซื้อตามสถานะ · bookings() การจองตามวันนัด · members() สมาชิก/ผู้ซื้อ/คะแนน
 *        (+ *Csv() ของแต่ละรายงาน) — นิยามอยู่ที่หัวฟังก์ชัน และใน docs/API.md
 * SQL ใช้ได้ทั้ง MySQL และ SQLite (DATE, SUM, COUNT, GROUP BY บน derived table)
 */

const AppError = require('../../utils/AppError');
const time = require('../../utils/storeTime');

const MAX_DAYS = 731;
const PRESETS = Object.freeze(['7d', '14d', '30d', '90d', 'this_month', 'last_month', 'this_year']);
const GROUPS = Object.freeze(['day', 'week', 'month']);
const CHANNELS = Object.freeze(['online', 'store_pickup']);
const METHODS = Object.freeze(['bank_transfer', 'promptpay', 'card_demo', 'pay_at_store']);

const num = (v) => Number(v) || 0;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// ---------------------------------------------------------------- วันที่ (YYYY-MM-DD, คิดแบบ UTC ล้วนเพื่อไม่ให้ timezone ของเครื่องมีผล)
const toUtc = (s) => new Date(`${s}T00:00:00Z`);
const ymd = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = toUtc(s); d.setUTCDate(d.getUTCDate() + n); return ymd(d); };
const diffDays = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
const monday = (s) => { const d = toUtc(s); return addDays(s, -((d.getUTCDay() + 6) % 7)); };
/** ค่าวันที่จาก DB (Date ของ mysql2 หรือ string ของ SQLite) → YYYY-MM-DD */
const dayOf = (v, tz) => (v instanceof Date ? time.toDb(v, tz) : String(v)).slice(0, 10);

function pctChange(cur, prev) {
  if (!prev) return cur ? null : 0; // ช่วงก่อนเป็น 0 → เทียบเป็น % ไม่ได้
  return Math.round(((cur - prev) / prev) * 1000) / 10;
}

function createReportsService({ db, now = () => new Date(), timezone = '+07:00' }) {
  const today = () => time.toDb(now(), timezone).slice(0, 10);

  /** แปลง preset / from–to เป็นช่วงวันที่ที่ตรวจแล้ว */
  function range({ preset, from, to, group } = {}) {
    let f = from;
    let t = to;
    if (from || to) {
      const errors = [];
      if (!from) errors.push({ field: 'from', message: 'กรุณาระบุวันที่เริ่ม' });
      if (!to) errors.push({ field: 'to', message: 'กรุณาระบุวันที่สิ้นสุด' });
      if (from && to && from > to) errors.push({ field: 'to', message: 'วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม' });
      if (from && to && from <= to && diffDays(from, to) + 1 > MAX_DAYS) errors.push({ field: 'to', message: `เลือกช่วงได้ไม่เกิน ${MAX_DAYS} วัน` });
      if (errors.length) throw AppError.validation(errors);
    } else {
      const d = today();
      const p = PRESETS.includes(preset) ? preset : '30d';
      if (p.endsWith('d')) { t = d; f = addDays(d, -(parseInt(p, 10) - 1)); }
      else if (p === 'this_month') { f = `${d.slice(0, 7)}-01`; t = d; }
      else if (p === 'last_month') { t = addDays(`${d.slice(0, 7)}-01`, -1); f = `${t.slice(0, 7)}-01`; }
      else { f = `${d.slice(0, 4)}-01-01`; t = d; }
      preset = p;
    }
    const days = diffDays(f, t) + 1;
    const g = GROUPS.includes(group) ? group : (days <= 62 ? 'day' : days <= 366 ? 'week' : 'month');
    return { from: f, to: t, days, group: g, preset: from || to ? null : preset, previous: { from: addDays(f, -days), to: addDays(f, -1) } };
  }

  /** ช่องของ series ตามการจัดกลุ่ม: [{ key, from, to }] ครอบคลุม from–to ทั้งหมด */
  function buckets(r) {
    const out = [];
    const keyOf = (d) => (r.group === 'day' ? d : r.group === 'week' ? monday(d) : d.slice(0, 7));
    for (let d = r.from; d <= r.to; d = addDays(d, 1)) {
      const key = keyOf(d);
      const last = out[out.length - 1];
      if (last && last.key === key) last.to = d;
      else out.push({ key, from: d, to: d });
    }
    return out;
  }

  /** แถวคำสั่งซื้อที่ชำระแล้วในช่วง จัดกลุ่มตาม (วัน, ช่องทาง, วิธีชำระ, จำลอง) */
  async function paidRows(from, to) {
    return db.query(
      `SELECT x.d, x.channel, x.method, x.demo,
              COUNT(*) AS n, SUM(x.total_amount) AS revenue, SUM(x.subtotal) AS product,
              SUM(x.promotion_discount) AS promo, SUM(x.birthday_discount) AS bday,
              SUM(x.shipping_fee) AS ship, SUM(x.points_earned) AS pts
         FROM (SELECT DATE(o.paid_at) AS d, o.channel, o.total_amount, o.subtotal, o.promotion_discount,
                      o.birthday_discount, o.shipping_fee, o.points_earned,
                      (SELECT p.method FROM payments p WHERE p.order_id = o.id ORDER BY p.id DESC LIMIT 1) AS method,
                      (SELECT p.is_demo FROM payments p WHERE p.order_id = o.id ORDER BY p.id DESC LIMIT 1) AS demo
                 FROM orders o
                WHERE o.payment_status = 'paid' AND o.paid_at >= ? AND o.paid_at < ?) x
        GROUP BY x.d, x.channel, x.method, x.demo`,
      [`${from} 00:00:00`, `${addDays(to, 1)} 00:00:00`],
    );
  }

  async function itemsSold(from, to) {
    const row = await db.queryOne(
      `SELECT SUM(oi.quantity) AS q FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE o.payment_status = 'paid' AND o.paid_at >= ? AND o.paid_at < ?`,
      [`${from} 00:00:00`, `${addDays(to, 1)} 00:00:00`],
    );
    return num(row && row.q);
  }

  function summarize(rows, items) {
    const s = { revenue: 0, orders: 0, items, productSales: 0, promotionDiscount: 0, birthdayDiscount: 0, shipping: 0, pointsIssued: 0, demoRevenue: 0, demoOrders: 0 };
    for (const x of rows) {
      s.orders += num(x.n); s.revenue += num(x.revenue); s.productSales += num(x.product);
      s.promotionDiscount += num(x.promo); s.birthdayDiscount += num(x.bday); s.shipping += num(x.ship); s.pointsIssued += num(x.pts);
      if (num(x.demo) === 1) { s.demoRevenue += num(x.revenue); s.demoOrders += num(x.n); }
    }
    for (const k of ['revenue', 'productSales', 'promotionDiscount', 'birthdayDiscount', 'shipping', 'demoRevenue']) s[k] = r2(s[k]);
    s.discounts = r2(s.promotionDiscount + s.birthdayDiscount);
    s.aov = s.orders ? r2(s.revenue / s.orders) : 0;
    return s;
  }

  async function sales(query = {}) {
    const r = range(query);
    const [rows, items, prevRows, prevItems] = await Promise.all([
      paidRows(r.from, r.to), itemsSold(r.from, r.to), paidRows(r.previous.from, r.previous.to), itemsSold(r.previous.from, r.previous.to),
    ]);
    const summary = summarize(rows, items);
    const prev = summarize(prevRows, prevItems);

    const series = buckets(r).map((b) => ({ ...b, orders: 0, revenue: 0, productSales: 0, discounts: 0, shipping: 0, demoRevenue: 0 }));
    const index = new Map();
    for (const b of series) for (let d = b.from; d <= b.to; d = addDays(d, 1)) index.set(d, b);
    const byChannel = new Map(CHANNELS.map((c) => [c, { channel: c, orders: 0, revenue: 0 }]));
    const byMethod = new Map(METHODS.map((m) => [m, { method: m, orders: 0, revenue: 0 }]));
    for (const x of rows) {
      const b = index.get(dayOf(x.d, timezone));
      if (b) {
        b.orders += num(x.n); b.revenue += num(x.revenue); b.productSales += num(x.product);
        b.discounts += num(x.promo) + num(x.bday); b.shipping += num(x.ship);
        if (num(x.demo) === 1) b.demoRevenue += num(x.revenue);
      }
      const c = byChannel.get(x.channel) || byChannel.set(x.channel, { channel: x.channel, orders: 0, revenue: 0 }).get(x.channel);
      c.orders += num(x.n); c.revenue += num(x.revenue);
      const mk = x.method || 'unknown';
      const m = byMethod.get(mk) || byMethod.set(mk, { method: mk, orders: 0, revenue: 0 }).get(mk);
      m.orders += num(x.n); m.revenue += num(x.revenue);
    }
    for (const b of series) for (const k of ['revenue', 'productSales', 'discounts', 'shipping', 'demoRevenue']) b[k] = r2(b[k]);
    const fin = (arr) => arr.map((o) => ({ ...o, revenue: r2(o.revenue) }));

    return {
      range: { from: r.from, to: r.to, days: r.days, group: r.group, preset: r.preset },
      previousRange: r.previous,
      summary,
      previous: { revenue: prev.revenue, orders: prev.orders, aov: prev.aov, items: prev.items },
      change: {
        revenue: pctChange(summary.revenue, prev.revenue), orders: pctChange(summary.orders, prev.orders),
        aov: pctChange(summary.aov, prev.aov), items: pctChange(summary.items, prev.items),
      },
      series,
      byChannel: fin([...byChannel.values()]),
      byMethod: fin([...byMethod.values()]),
      generatedAt: time.iso(now(), timezone),
    };
  }

  /** แถว CSV ของรายงานยอดขาย (หัวตาราง + รายช่วง + รวม) */
  async function salesCsv(query = {}) {
    const d = await sales(query);
    const label = { day: 'วัน', week: 'สัปดาห์ (เริ่มจันทร์)', month: 'เดือน' }[d.range.group];
    const rows = [[label, 'ตั้งแต่', 'ถึง', 'คำสั่งซื้อที่ชำระแล้ว', 'รายได้สุทธิ (บาท)', 'ยอดสินค้า (บาท)', 'ส่วนลด (บาท)', 'ค่าส่ง (บาท)', 'ชำระแบบจำลอง (บาท)']];
    for (const b of d.series) rows.push([b.key, b.from, b.to, b.orders, b.revenue, b.productSales, b.discounts, b.shipping, b.demoRevenue]);
    const s = d.summary;
    rows.push(['รวม', d.range.from, d.range.to, s.orders, s.revenue, s.productSales, s.discounts, s.shipping, s.demoRevenue]);
    return { filename: `dexsin-sales_${d.range.from}_${d.range.to}.csv`, rows };
  }

  // ---------------------------------------------------------------- 9.2 ตัวช่วย
  const bounds = (r) => [`${r.from} 00:00:00`, `${addDays(r.to, 1)} 00:00:00`];
  const meta = (r) => ({ range: { from: r.from, to: r.to, days: r.days, group: r.group, preset: r.preset }, generatedAt: time.iso(now(), timezone) });
  const rate = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null); // % ทศนิยม 1 ตำแหน่ง · ตัวหาร 0 → null
  /** series ว่างตามช่วง + ฟังก์ชันหา bucket จากวันที่ */
  function seriesFor(r, init) {
    const series = buckets(r).map((b) => ({ ...b, ...init() }));
    const index = new Map();
    for (const b of series) for (let d = b.from; d <= b.to; d = addDays(d, 1)) index.set(d, b);
    return { series, at: (v) => index.get(dayOf(v, timezone)) };
  }
  const PERIOD_LABEL = { day: 'วัน', week: 'สัปดาห์ (เริ่มจันทร์)', month: 'เดือน' };

  // ---------------------------------------------------------------- สินค้าขายดี
  /**
   * จาก order_items ของคำสั่งซื้อที่ชำระแล้ว (ตาม paid_at) · ยอด = line_total (ราคาขายก่อนส่วนลดระดับคำสั่งซื้อ)
   * top: เรียงจำนวนคู่ → ยอด · limit = null คืนทุกสินค้า (ใช้ใน CSV)
   */
  async function products(query = {}, { limit = 20 } = {}) {
    const r = range(query);
    const p = bounds(r);
    const paid = "o.payment_status = 'paid' AND o.paid_at >= ? AND o.paid_at < ?";
    const lim = limit ? ` LIMIT ${Number(limit)}` : '';
    const [top, brands, cats, variants, sizes, total] = await Promise.all([
      db.query(`SELECT oi.product_id, MAX(oi.product_name) AS name, MAX(oi.brand_name) AS brand,
                       SUM(oi.quantity) AS qty, SUM(oi.line_total) AS revenue, COUNT(DISTINCT oi.order_id) AS orders
                  FROM order_items oi JOIN orders o ON o.id = oi.order_id
                 WHERE ${paid} GROUP BY oi.product_id ORDER BY qty DESC, revenue DESC, oi.product_id${lim}`, p),
      db.query(`SELECT oi.brand_name AS name, SUM(oi.quantity) AS qty, SUM(oi.line_total) AS revenue
                  FROM order_items oi JOIN orders o ON o.id = oi.order_id
                 WHERE ${paid} GROUP BY oi.brand_name ORDER BY revenue DESC, qty DESC`, p),
      db.query(`SELECT c.id, c.name, SUM(oi.quantity) AS qty, SUM(oi.line_total) AS revenue
                  FROM order_items oi JOIN orders o ON o.id = oi.order_id
                  JOIN products pr ON pr.id = oi.product_id JOIN categories c ON c.id = pr.category_id
                 WHERE ${paid} GROUP BY c.id, c.name ORDER BY revenue DESC, qty DESC`, p),
      db.query(`SELECT oi.variant_id, MAX(oi.product_name) AS name, MAX(oi.color_name) AS color, MAX(oi.size_label) AS size,
                       MAX(oi.sku) AS sku, SUM(oi.quantity) AS qty
                  FROM order_items oi JOIN orders o ON o.id = oi.order_id
                 WHERE ${paid} GROUP BY oi.variant_id ORDER BY qty DESC, oi.variant_id LIMIT 10`, p),
      db.query(`SELECT s.id, s.label, s.sort_order, SUM(oi.quantity) AS qty
                  FROM order_items oi JOIN orders o ON o.id = oi.order_id
                  JOIN product_variants pv ON pv.id = oi.variant_id JOIN sizes s ON s.id = pv.size_id
                 WHERE ${paid} GROUP BY s.id, s.label, s.sort_order ORDER BY s.sort_order, s.id`, p),
      db.queryOne(`SELECT SUM(oi.quantity) AS qty, SUM(oi.line_total) AS revenue, COUNT(DISTINCT oi.product_id) AS products
                     FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE ${paid}`, p),
    ]);
    const row = (x) => ({ qty: num(x.qty), revenue: r2(x.revenue) });
    return {
      ...meta(r),
      summary: { items: num(total && total.qty), revenue: r2(total && total.revenue), products: num(total && total.products) },
      top: top.map((x, i) => ({ rank: i + 1, productId: Number(x.product_id), name: x.name, brand: x.brand, orders: num(x.orders), ...row(x) })),
      byBrand: brands.map((x) => ({ name: x.name, ...row(x) })),
      byCategory: cats.map((x) => ({ id: Number(x.id), name: x.name, ...row(x) })),
      topVariants: variants.map((x) => ({ variantId: Number(x.variant_id), name: x.name, color: x.color, size: x.size, sku: x.sku, qty: num(x.qty) })),
      bySize: sizes.map((x) => ({ size: x.label, qty: num(x.qty) })),
    };
  }

  async function productsCsv(query = {}) {
    const d = await products(query, { limit: null });
    const rows = [['อันดับ', 'สินค้า', 'แบรนด์', 'จำนวนคู่', 'คำสั่งซื้อ', 'ยอดขายสินค้า (บาท)']];
    for (const x of d.top) rows.push([x.rank, x.name, x.brand, x.qty, x.orders, x.revenue]);
    rows.push(['รวม', `${d.summary.products} สินค้า`, '', d.summary.items, '', d.summary.revenue]);
    return { filename: `dexsin-products_${d.range.from}_${d.range.to}.csv`, rows };
  }

  // ---------------------------------------------------------------- คำสั่งซื้อ
  /** ทุกคำสั่งซื้อที่ "สร้าง" ในช่วง (ตาม placed_at) แยกตามสถานะปัจจุบัน */
  async function orders(query = {}) {
    const r = range(query);
    const p = bounds(r);
    const [rows, reasons] = await Promise.all([
      db.query(`SELECT DATE(o.placed_at) AS d, o.status, o.payment_status, o.channel, COUNT(*) AS n, SUM(o.total_amount) AS amount
                  FROM orders o WHERE o.placed_at >= ? AND o.placed_at < ?
                 GROUP BY DATE(o.placed_at), o.status, o.payment_status, o.channel`, p),
      db.query(`SELECT o.cancel_reason AS reason, COUNT(*) AS n FROM orders o
                 WHERE o.status = 'cancelled' AND o.placed_at >= ? AND o.placed_at < ?
                 GROUP BY o.cancel_reason ORDER BY n DESC LIMIT 5`, p),
    ]);
    const { series, at } = seriesFor(r, () => ({ placed: 0, paid: 0, cancelled: 0, amount: 0 }));
    const s = { placed: 0, paid: 0, cancelled: 0, awaitingPayment: 0, pendingReview: 0, refunded: 0, placedAmount: 0, storePickup: 0 };
    const byStatus = new Map();
    for (const x of rows) {
      const n = num(x.n);
      const paid = x.payment_status === 'paid';
      s.placed += n; s.placedAmount += num(x.amount);
      if (paid) s.paid += n;
      if (x.status === 'cancelled') s.cancelled += n;
      if (x.status === 'pending_payment') s.awaitingPayment += n;
      if (x.status === 'pending_payment' && x.payment_status === 'pending_review') s.pendingReview += n;
      if (x.payment_status === 'refunded') s.refunded += n;
      if (x.channel === 'store_pickup') s.storePickup += n;
      const st = byStatus.get(x.status) || byStatus.set(x.status, { status: x.status, orders: 0, amount: 0 }).get(x.status);
      st.orders += n; st.amount += num(x.amount);
      const b = at(x.d);
      if (b) { b.placed += n; b.amount += num(x.amount); if (paid) b.paid += n; if (x.status === 'cancelled') b.cancelled += n; }
    }
    for (const b of series) b.amount = r2(b.amount);
    s.placedAmount = r2(s.placedAmount);
    s.cancelRate = rate(s.cancelled, s.placed);
    s.paidRate = rate(s.paid, s.placed);
    return {
      ...meta(r),
      summary: s,
      byStatus: [...byStatus.values()].map((x) => ({ ...x, amount: r2(x.amount) })).sort((a, b) => b.orders - a.orders),
      cancelReasons: reasons.map((x) => ({ reason: x.reason || null, orders: num(x.n) })),
      series,
    };
  }

  async function ordersCsv(query = {}) {
    const d = await orders(query);
    const rows = [[PERIOD_LABEL[d.range.group], 'ตั้งแต่', 'ถึง', 'สร้างคำสั่งซื้อ', 'ชำระแล้ว', 'ยกเลิก', 'มูลค่าที่สร้าง (บาท)']];
    for (const b of d.series) rows.push([b.key, b.from, b.to, b.placed, b.paid, b.cancelled, b.amount]);
    const s = d.summary;
    rows.push(['รวม', d.range.from, d.range.to, s.placed, s.paid, s.cancelled, s.placedAmount]);
    return { filename: `dexsin-orders_${d.range.from}_${d.range.to}.csv`, rows };
  }

  // ---------------------------------------------------------------- การจอง
  const BOOKING_STATES = Object.freeze(['pending', 'confirmed', 'ready', 'completed', 'cancelled', 'expired', 'no_show']);
  /**
   * การจองที่มี "วันนัดรับ" ในช่วง · อัตรามารับ = completed ÷ (completed + no_show + expired)
   * (ไม่นับที่ยกเลิกก่อนวันนัด และที่ยังไม่ถึงวัน/ยังเปิดอยู่)
   */
  async function bookings(query = {}) {
    const r = range(query);
    const [rows, top] = await Promise.all([
      db.query(`SELECT b.pickup_date AS d, b.pickup_time AS t, b.status, COUNT(*) AS n, SUM(b.quantity) AS qty, SUM(b.quantity * b.unit_price) AS value
                  FROM bookings b WHERE b.pickup_date >= ? AND b.pickup_date <= ?
                 GROUP BY b.pickup_date, b.pickup_time, b.status`, [r.from, r.to]),
      db.query(`SELECT pv.product_id, p.name, COUNT(*) AS n, SUM(CASE WHEN b.status = 'completed' THEN 1 ELSE 0 END) AS completed
                  FROM bookings b JOIN product_variants pv ON pv.id = b.variant_id JOIN products p ON p.id = pv.product_id
                 WHERE b.pickup_date >= ? AND b.pickup_date <= ?
                 GROUP BY pv.product_id, p.name ORDER BY n DESC, completed DESC, pv.product_id LIMIT 10`, [r.from, r.to]),
    ]);
    const { series, at } = seriesFor(r, () => ({ total: 0, completed: 0, ...Object.fromEntries(BOOKING_STATES.map((k) => [k, 0])) }));
    const byStatus = new Map(BOOKING_STATES.map((k) => [k, 0]));
    const byTime = new Map();
    const byWeekday = Array.from({ length: 7 }, (_, i) => ({ weekday: i, bookings: 0 })); // 0 = จันทร์
    let total = 0;
    let completedValue = 0;
    for (const x of rows) {
      const n = num(x.n);
      total += n;
      byStatus.set(x.status, (byStatus.get(x.status) || 0) + n);
      const t = String(x.t).slice(0, 5);
      byTime.set(t, (byTime.get(t) || 0) + n);
      const day = dayOf(x.d, timezone);
      byWeekday[(toUtc(day).getUTCDay() + 6) % 7].bookings += n;
      if (x.status === 'completed') completedValue += num(x.value);
      const b = at(x.d);
      if (b) { b.total += n; b[x.status] = (b[x.status] || 0) + n; }
    }
    for (const b of series) b.completed = b.completed || 0;
    const st = Object.fromEntries(byStatus);
    const closed = st.completed + st.no_show + st.expired;
    return {
      ...meta(r),
      summary: {
        total, completed: st.completed, noShow: st.no_show, expired: st.expired, cancelled: st.cancelled,
        open: st.pending + st.confirmed + st.ready, showRate: rate(st.completed, closed), completedValue: r2(completedValue),
      },
      byStatus: BOOKING_STATES.map((k) => ({ status: k, bookings: st[k] })),
      byTime: [...byTime.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([t, n]) => ({ time: t, bookings: n })),
      byWeekday,
      topProducts: top.map((x) => ({ productId: Number(x.product_id), name: x.name, bookings: num(x.n), completed: num(x.completed) })),
      series,
    };
  }

  async function bookingsCsv(query = {}) {
    const d = await bookings(query);
    const label = { pending: 'รอยืนยัน', confirmed: 'ยืนยันแล้ว', ready: 'พร้อมให้ลอง', completed: 'รับสินค้าแล้ว', cancelled: 'ยกเลิก', expired: 'เลยเวลานัด', no_show: 'ไม่มารับ' };
    const rows = [[`${PERIOD_LABEL[d.range.group]} (วันนัดรับ)`, 'ตั้งแต่', 'ถึง', 'การจองทั้งหมด', ...BOOKING_STATES.map((k) => label[k])]];
    for (const b of d.series) rows.push([b.key, b.from, b.to, b.total, ...BOOKING_STATES.map((k) => b[k] || 0)]);
    rows.push(['รวม', d.range.from, d.range.to, d.summary.total, ...d.byStatus.map((x) => x.bookings)]);
    return { filename: `dexsin-bookings_${d.range.from}_${d.range.to}.csv`, rows };
  }

  // ---------------------------------------------------------------- สมาชิก
  /**
   * สมัครใหม่ (users.role = member ตาม created_at) · ผู้ซื้อ = สมาชิกที่มีคำสั่งซื้อชำระแล้วในช่วง
   * ซื้อซ้ำในช่วง = ผู้ซื้อที่ชำระ ≥ 2 คำสั่งซื้อในช่วง · ลูกค้าใหม่ = คำสั่งซื้อชำระแล้วครั้งแรกอยู่ในช่วงนี้
   * คะแนน = point_transactions ในช่วง แยกตามประเภท (ได้รับ / ใช้ / หัก)
   */
  async function members(query = {}, { limit = 10 } = {}) {
    const r = range(query);
    const p = bounds(r);
    const [signups, buyers, points, [totals]] = await Promise.all([
      db.query(`SELECT DATE(u.created_at) AS d, COUNT(*) AS n FROM users u
                 WHERE u.role = 'member' AND u.created_at >= ? AND u.created_at < ? GROUP BY DATE(u.created_at)`, p),
      db.query(`SELECT o.user_id, COUNT(*) AS n, SUM(o.total_amount) AS revenue,
                       (SELECT MIN(o2.paid_at) FROM orders o2 WHERE o2.user_id = o.user_id AND o2.payment_status = 'paid') AS first_paid
                  FROM orders o WHERE o.payment_status = 'paid' AND o.paid_at >= ? AND o.paid_at < ?
                 GROUP BY o.user_id`, p),
      db.query(`SELECT pt.type, SUM(CASE WHEN pt.points > 0 THEN pt.points ELSE 0 END) AS plus,
                       SUM(CASE WHEN pt.points < 0 THEN -pt.points ELSE 0 END) AS minus, COUNT(*) AS n
                  FROM point_transactions pt WHERE pt.created_at >= ? AND pt.created_at < ? GROUP BY pt.type`, p),
      db.query(`SELECT COUNT(*) AS members, SUM(CASE WHEN u.status = 'active' THEN 1 ELSE 0 END) AS active
                  FROM users u WHERE u.role = 'member' AND u.created_at < ?`, [p[1]]),
    ]);
    const { series, at } = seriesFor(r, () => ({ newMembers: 0 }));
    let newMembers = 0;
    for (const x of signups) { newMembers += num(x.n); const b = at(x.d); if (b) b.newMembers += num(x.n); }
    const firstOf = (v) => (v instanceof Date ? time.toDb(v, timezone) : String(v || '').replace('T', ' ').slice(0, 19));
    const list = buyers.map((x) => ({ userId: Number(x.user_id), orders: num(x.n), revenue: r2(x.revenue), firstTime: firstOf(x.first_paid) >= p[0] }))
      .sort((a, b) => b.revenue - a.revenue || b.orders - a.orders || a.userId - b.userId);
    const shown = limit ? list.slice(0, limit) : list;
    const people = shown.length
      ? await db.query(`SELECT id, first_name, last_name, email FROM users WHERE id IN (${shown.map(() => '?').join(',')})`, shown.map((x) => x.userId))
      : [];
    const byId = new Map(people.map((u) => [Number(u.id), u]));
    const pt = Object.fromEntries(points.map((x) => [x.type, { plus: num(x.plus), minus: num(x.minus), count: num(x.n) }]));
    const g = (type, k) => (pt[type] ? pt[type][k] : 0);
    const buyerRevenue = list.reduce((s, x) => s + x.revenue, 0);
    return {
      ...meta(r),
      summary: {
        totalMembers: num(totals && totals.members), activeMembers: num(totals && totals.active), newMembers,
        buyers: list.length, firstTimeBuyers: list.filter((x) => x.firstTime).length, returningBuyers: list.filter((x) => !x.firstTime).length,
        repeatBuyers: list.filter((x) => x.orders >= 2).length, repeatRate: rate(list.filter((x) => x.orders >= 2).length, list.length),
        revenuePerBuyer: list.length ? r2(buyerRevenue / list.length) : 0,
        pointsIssued: g('earn', 'plus') + g('birthday_bonus', 'plus') + g('adjust', 'plus'),
        pointsRedeemed: g('redeem', 'minus'),
        pointsDeducted: g('adjust', 'minus') + g('expire', 'minus') + g('reversal', 'minus'),
      },
      points: ['earn', 'birthday_bonus', 'redeem', 'adjust', 'expire', 'reversal']
        .map((type) => ({ type, plus: g(type, 'plus'), minus: g(type, 'minus'), transactions: g(type, 'count') })),
      topCustomers: shown.map((x, i) => {
        const u = byId.get(x.userId);
        return { rank: i + 1, userId: x.userId, name: u ? `${u.first_name} ${u.last_name}`.trim() : '–', email: u ? u.email : null, orders: x.orders, revenue: x.revenue, firstTime: x.firstTime };
      }),
      series,
    };
  }

  async function membersCsv(query = {}) {
    const d = await members(query, { limit: null });
    const rows = [['อันดับ', 'รหัสสมาชิก', 'ชื่อ', 'อีเมล', 'คำสั่งซื้อที่ชำระแล้ว', 'ยอดซื้อสุทธิ (บาท)', 'ซื้อครั้งแรกในช่วงนี้']];
    for (const x of d.topCustomers) rows.push([x.rank, x.userId, x.name, x.email, x.orders, x.revenue, x.firstTime ? 'ใช่' : 'ไม่ใช่']);
    return { filename: `dexsin-customers_${d.range.from}_${d.range.to}.csv`, rows };
  }

  return { range, sales, salesCsv, products, productsCsv, orders, ordersCsv, bookings, bookingsCsv, members, membersCsv };
}

module.exports = { createReportsService, PRESETS, GROUPS, MAX_DAYS };
