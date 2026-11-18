/**
 * public/assets/js/admin/overview.js — /admin/ ภาพรวมงานของร้าน (Phase 8.1)
 *   GET /api/v1/admin/overview → ตัวเลขงานที่ต้องทำ + คำสั่งซื้อที่ต้องดูก่อน + SKU ใกล้หมด
 *   ตัวเลขที่มีหน้าจัดการแล้วเป็นลิงก์ (adminLink) · หน้าที่ยังไม่เปิดใช้แสดงเป็นข้อความ
 */

import { api } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { withBusy } from '../core/ui.js';
import { money, thaiDate, thaiDateTime, thaiDay } from '../core/commerce.js';
import { initAdmin, adminLink, loadFailed, tableMessage, orderBadge, handleApiError, icon, pendingCounts, setNavBadges } from './shell.js';

function stat(label, value, { key, query, urgent = false, hint, ico } = {}) {
  const n = formatNumber(value);
  return h('div', { class: ['adm-stat', value > 0 && urgent ? 'is-urgent' : null, value === 0 ? 'is-zero' : null] },
    h('dt', {}, ico ? icon(ico) : null, label),
    h('dd', {}, key ? adminLink(key, n, { query, cls: 'adm-stat__num' }) : h('span', { class: 'adm-stat__num' }, n),
      hint ? h('small', {}, hint) : null));
}

/** กลุ่มการ์ด (หัวข้อ h3 + dl) · empty = ข้อความเมื่อทุกตัวเป็น 0 */
function group(title, stats, { empty, urgent = false } = {}) {
  const allZero = stats.every((s) => s.classList.contains('is-zero'));
  return h('section', { class: ['adm-stats__group', urgent ? 'is-urgent' : null] },
    h('h3', { class: 'adm-stats__title' }, title),
    allZero && empty
      ? h('p', { class: 'adm-allclear' }, icon('check'), empty)
      : h('dl', {}, stats));
}

function greet(user) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Bangkok' }).format(new Date()));
  const part = hour < 12 ? 'สวัสดีตอนเช้า' : hour < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';
  const name = user && user.firstName ? user.firstName : '';
  qs('[data-ov-hello]').textContent = name ? `${part} คุณ${/^[A-Za-z]/.test(name) ? ' ' : ''}${name}` : part;
}

function render0(data) {
  qs('[data-ov-date]').textContent = `ข้อมูล ณ ${thaiDate(`${data.date}T12:00:00+07:00`)} (เวลาร้าน)`;
  setNavBadges(pendingCounts(data));
  const o = data.orders;
  const b = data.bookings;
  const box = qs('[data-ov-stats]');
  render(box,
    group('ต้องทำตอนนี้', [
      stat('สลิปรอตรวจสอบ', o.slipsPending, { key: 'orders', query: { payment_status: 'pending_review' }, urgent: true, ico: 'orders' }),
      stat('ชำระแล้ว รอจัดเตรียม', o.toProcess, { key: 'orders', query: { status: 'paid' }, urgent: true, ico: 'stock' }),
      stat('การจองรอยืนยัน', b.pending, { key: 'bookings', query: { status: 'pending' }, urgent: true, ico: 'bookings' }),
      stat('SKU หมด', data.stock.outOfStock, { key: 'stock', query: { stock: 'out' }, urgent: true, ico: 'products' }),
      stat('ข้อความติดต่อใหม่', data.contacts.new, { key: 'contacts', query: { status: 'new' }, urgent: true, ico: 'contacts' }),
    ], { urgent: true, empty: 'ไม่มีงานด่วนตอนนี้ — สลิป คำสั่งซื้อ การจอง และข้อความใหม่ จัดการครบแล้ว' }),
    group('กำลังดำเนินการ', [
      stat('รอลูกค้าชำระเงิน', o.awaitingPayment, { key: 'orders', query: { status: 'pending_payment' }, ico: 'activity' }),
      stat('กำลังจัดเตรียม รอจัดส่ง', o.toShip, { key: 'orders', query: { status: 'processing' }, ico: 'stock' }),
      stat('อยู่ระหว่างจัดส่ง', o.inTransit, { key: 'orders', query: { status: 'shipped' }, ico: 'arrow' }),
      stat('นัดรับวันนี้', b.today, { key: 'bookings', query: { date: data.date }, ico: 'bookings' }),
      stat('พร้อมให้ลอง', b.ready, { key: 'bookings', query: { status: 'ready' }, ico: 'store' }),
    ]),
    group('สต็อกและของรางวัล', [
      stat('SKU ใกล้หมด', data.stock.lowStock, { key: 'stock', query: { stock: 'low' }, ico: 'stock' }),
      stat('ของรางวัลรอจัดเตรียม', data.redemptions.pending, { key: 'redemptions', query: { status: 'pending' }, ico: 'redemptions' }),
    ]));
  box.removeAttribute('aria-busy');

  const orders = qs('[data-ov-orders]');
  if (!data.attentionOrders.length) tableMessage(orders, 'ไม่มีคำสั่งซื้อที่รอตรวจสลิปหรือรอจัดเตรียม');
  else {
    render(orders, data.attentionOrders.map((x) => h('tr', {},
      h('td', {}, adminLink('order', x.orderNumber, { query: { no: x.orderNumber } }), h('br'), h('small', { class: 'adm-muted' }, thaiDateTime(x.placedAt))),
      h('td', {}, x.customer),
      h('td', {}, orderBadge(x.status, x.paymentStatus)),
      h('td', { class: 'is-num' }, money(x.total)))));
  }

  const stock = qs('[data-ov-stock]');
  if (!data.lowStockItems.length) tableMessage(stock, 'ไม่มี SKU ที่ใกล้หมด');
  else {
    render(stock, data.lowStockItems.map((s) => h('tr', {},
      h('td', {}, s.product, h('br'), h('small', { class: 'adm-muted' }, s.sku)),
      h('td', {}, `${s.color} · ${s.size}`),
      h('td', { class: ['is-num', s.available <= 0 ? 'adm-danger' : 'adm-warn'] },
        s.available <= 0 ? 'หมด' : `${formatNumber(s.available)} (เตือนที่ ${formatNumber(s.threshold)})`))));
  }
}

/** รายได้ 14 วันล่าสุด (Phase 9) — โหลดแยก ถ้าล้มไม่กระทบงานที่ต้องทำด้านบน */
async function loadRevenue() {
  const sum = qs('[data-ov-rev-sum]');
  try {
    const { data } = await api.get('/api/v1/admin/reports/sales?preset=14d&group=day');
    const s = data.summary;
    const demo = s.demoOrders ? ` · รวมชำระแบบจำลอง ${money(s.demoRevenue)} (ไม่ใช่เงินจริง)` : '';
    render(qs('[data-ov-rev-total]'), money(s.revenue),
      s.demoOrders ? h('span', { class: 'adm-kpi__demo' }, 'รวมยอดชำระจำลอง — ไม่ใช่เงินจริง') : null);
    sum.textContent = `${money(s.revenue)} จาก ${formatNumber(s.orders)} คำสั่งซื้อที่ชำระแล้ว${demo}`;
    const empty = s.orders === 0;
    qs('[data-ov-rev-plot]').hidden = empty;
    qs('[data-ov-rev-empty]').hidden = !empty;
    if (empty) return;
    const { lineChart } = await import('./charts.js');
    const canvas = qs('[data-ov-rev]');
    canvas.setAttribute('aria-label', `กราฟรายได้รายวัน 14 วันล่าสุด รวม ${money(s.revenue)} — ดูตัวเลขรายวันได้ที่หน้ารายงานยอดขาย`);
    await lineChart(canvas, {
      labels: data.series.map((b) => thaiDate(`${b.key}T12:00:00+07:00`).replace(/\s?\d{4}$/, '')),
      titles: data.series.map((b) => thaiDay(b.key)),
      values: data.series.map((b) => b.revenue),
      format: (v, axis) => (axis ? formatNumber(v) : money(v)),
      name: 'รายได้สุทธิ',
    });
  } catch (error) {
    if (!handleApiError(error)) render(sum, `โหลดกราฟรายได้ไม่สำเร็จ: ${error.message} `, h('button', { class: 'ed-link', type: 'button', on: { click: loadRevenue } }, 'ลองใหม่'));
  }
}

async function load() {
  loadRevenue();
  try {
    const { data } = await api.get('/api/v1/admin/overview');
    render0(data);
  } catch (error) {
    loadFailed(qs('[data-ov-stats]'), error, load);
    loadFailed(qs('[data-ov-orders]'), error, load);
    loadFailed(qs('[data-ov-stock]'), error, load);
  }
}

const me = await initAdmin('overview');
if (me) {
  greet(me);
  const refresh = qs('[data-ov-refresh]');
  refresh.addEventListener('click', () => withBusy(refresh, load));
  await load();
}
