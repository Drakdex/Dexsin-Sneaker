/**
 * public/assets/js/admin/reports.js — /admin/reports รายงาน (Phase 9)
 *   ?report = sales (9.1 ยอดขาย) | products | orders | bookings | members (9.2 — วาดโดย reports-detail.js)
 *   GET /api/v1/admin/reports/<report>?preset=… | from=&to= [&group=day|week|month]
 *   สถานะตัวกรอง + ประเภทรายงานอยู่ใน URL (แชร์ลิงก์/ปุ่มย้อนกลับได้) · เปลี่ยนประเภทรายงานคงช่วงวันที่เดิม
 *   server คืนช่วงที่ใช้จริง → เติมลงช่องวันที่ + ลิงก์ CSV ของรายงานนั้นใช้ช่วงเดียวกัน
 *   โหลดซ้ำ: คงผลเดิมไว้แบบจางลง (ไม่กะพริบ) · ยอดที่ชำระด้วยบัตรจำลองแจ้งแยกให้เห็นชัด (ไม่ใช่เงินจริง)
 */

import { api } from '../core/api.js';
import { h, qs, qsa, render, formatNumber, formatTHB } from '../core/dom.js';
import { validateForm, enableLiveValidation, setFieldError } from '../core/forms.js';
import { PAYMENT_METHOD } from '../core/commerce.js';
import { initAdmin, handleApiError } from './shell.js';
import { apiErrorToForm } from './form-ui.js';
import { lineChart, barChart } from './charts.js';
import { REPORT_META, renderDetail } from './reports-detail.js';

const CHANNEL = { online: 'สั่งออนไลน์ (จัดส่ง)', store_pickup: 'รับที่ร้าน (จากการจองลอง)' };
const PERIOD = { day: 'วัน', week: 'สัปดาห์ (เริ่มจันทร์)', month: 'เดือน' };
const TZ = 'Asia/Bangkok';
const fmt = (o) => new Intl.DateTimeFormat('th-TH', { timeZone: TZ, ...o });
const F = {
  short: fmt({ day: 'numeric', month: 'short' }),
  full: fmt({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
  date: fmt({ day: 'numeric', month: 'short', year: 'numeric' }),
  month: fmt({ month: 'short', year: '2-digit' }),
  monthLong: fmt({ month: 'long', year: 'numeric' }),
};
const d = (ymd) => new Date(`${ymd}T12:00:00+07:00`);
const span = (a, b) => (a === b ? F.date.format(d(a)) : `${F.short.format(d(a))} – ${F.date.format(d(b))}`);
const compact = new Intl.NumberFormat('th-TH', { notation: 'compact', maximumFractionDigits: 1 });
const baht = (v, axis = false) => (axis ? (Math.abs(v) >= 10000 ? compact.format(v) : formatNumber(v)) : formatTHB(v));
const count = (v, axis = false) => (axis ? formatNumber(v) : `${formatNumber(v)} รายการ`);

const form = qs('[data-rp-filter]');
let state = {};
let seq = 0;

// ---------------------------------------------------------------- URL ↔ state
const reportOf = (s) => (s.report && REPORT_META[s.report] ? s.report : 'sales');
function readUrl() {
  const p = new URLSearchParams(window.location.search);
  const s = {};
  for (const k of ['report', 'preset', 'from', 'to', 'group']) if (p.get(k)) s[k] = p.get(k);
  if (s.from || s.to) delete s.preset;
  if (!REPORT_META[s.report]) delete s.report;
  return s;
}
/** query ที่ส่งให้ API (ไม่รวมประเภทรายงาน) */
function query(s) {
  const q = {};
  if (s.from && s.to) { q.from = s.from; q.to = s.to; } else if (s.preset) q.preset = s.preset;
  if (s.group) q.group = s.group;
  return new URLSearchParams(q).toString();
}
/** query ของหน้า (รวมประเภทรายงาน ถ้าไม่ใช่ยอดขาย) */
function pageQuery(s) {
  const q = query(s);
  const r = reportOf(s);
  return r === 'sales' ? q : `report=${r}${q ? `&${q}` : ''}`;
}
function go(s) {
  state = s;
  const q = pageQuery(s);
  history.pushState(null, '', q ? `?${q}` : window.location.pathname);
  load();
}

// ---------------------------------------------------------------- ชิ้นส่วน
function change(pct, prev, kind) {
  if (pct === null) return h('small', { class: 'adm-muted' }, 'ช่วงก่อนหน้าไม่มียอด');
  const arrow = pct > 0 ? '▲' : pct < 0 ? '▼' : '';
  const text = `${arrow}${arrow ? ' ' : ''}${pct > 0 ? '+' : ''}${pct.toLocaleString('th-TH')}%`;
  return h('small', { class: 'adm-change' }, h('span', { class: pct > 0 ? 'is-up' : pct < 0 ? 'is-down' : null }, text),
    ` เทียบช่วงก่อน (${kind === 'money' ? formatTHB(prev) : formatNumber(prev)})`);
}
function tile(label, value, pct, prev, kind) {
  return h('div', { class: ['adm-stat', value === 0 ? 'is-zero' : null] },
    h('dt', {}, label),
    h('dd', {}, h('span', { class: 'adm-stat__num' }, kind === 'money' ? formatTHB(value) : formatNumber(value)), change(pct, prev, kind)));
}

function bars(box, rows, labels) {
  const total = rows.reduce((s, r) => s + r.revenue, 0);
  const sorted = [...rows].sort((a, b) => b.revenue - a.revenue || b.orders - a.orders);
  render(box, sorted.map((r) => {
    const share = total ? r.revenue / total : 0;
    const fill = h('span', { class: 'adm-bars__fill' });
    fill.style.width = `${(share * 100).toFixed(1)}%`;
    return h('li', { class: ['adm-bars__row', r.orders ? null : 'is-zero'] },
      h('span', { class: 'adm-bars__label' }, labels[r.method || r.channel] || r.method || r.channel),
      h('span', { class: 'adm-bars__track', 'aria-hidden': 'true' }, fill),
      h('span', { class: 'adm-bars__value' }, formatTHB(r.revenue), h('small', { class: 'adm-muted' }, ` · ${formatNumber(r.orders)} รายการ · ${Math.round(share * 100)}%`)));
  }));
}

function periodLabel(b, group) {
  if (group === 'day') return { tick: F.short.format(d(b.key)), title: F.full.format(d(b.key)), row: F.full.format(d(b.key)) };
  if (group === 'week') return { tick: F.short.format(d(b.from)), title: span(b.from, b.to), row: span(b.from, b.to) };
  return { tick: F.month.format(d(b.from)), title: F.monthLong.format(d(b.from)), row: b.from === `${b.key}-01` ? F.monthLong.format(d(b.from)) : span(b.from, b.to) };
}

async function drawCharts(data) {
  const labels = data.series.map((b) => periodLabel(b, data.range.group));
  const empty = data.summary.orders === 0;
  const peak = data.series.reduce((m, b) => (b.revenue > m.revenue ? b : m), data.series[0]);
  for (const [key, values, chart, format, name] of [
    ['revenue', data.series.map((b) => b.revenue), lineChart, baht, 'รายได้สุทธิ'],
    ['orders', data.series.map((b) => b.orders), barChart, count, 'คำสั่งซื้อ'],
  ]) {
    qs(`[data-rp-${key}-plot]`).hidden = empty;
    qs(`[data-rp-${key}-empty]`).hidden = !empty;
    if (empty) continue;
    const canvas = qs(`[data-rp-${key}]`);
    canvas.setAttribute('aria-label', key === 'revenue'
      ? `กราฟเส้นรายได้สุทธิราย${PERIOD[data.range.group]} รวม ${formatTHB(data.summary.revenue)} สูงสุด ${formatTHB(peak.revenue)} (${periodLabel(peak, data.range.group).title}) — ข้อมูลทั้งหมดอยู่ในตารางข้อมูลด้านล่าง`
      : `กราฟแท่งจำนวนคำสั่งซื้อราย${PERIOD[data.range.group]} รวม ${formatNumber(data.summary.orders)} รายการ — ข้อมูลทั้งหมดอยู่ในตารางข้อมูลด้านล่าง`);
    await chart(canvas, { labels: labels.map((l) => l.tick), titles: labels.map((l) => l.title), values, format, name });
  }
}

/** ส่วนหัวที่ทุกรายงานใช้ร่วมกัน: ช่องวันที่ ปุ่มช่วงเวลา แท็บประเภทรายงาน หัวข้อ ลิงก์ CSV ข้อความช่วง */
function drawCommon(data, name) {
  const r = data.range;
  const meta = REPORT_META[name];
  form.elements.from.value = r.from;
  form.elements.to.value = r.to;
  form.elements.group.value = state.group || '';
  for (const a of qsa('[data-rp-presets] a')) {
    if (r.preset && a.dataset.preset === r.preset) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    a.href = `/admin/reports?${pageQuery({ report: name, preset: a.dataset.preset, group: state.group })}`;
  }
  for (const a of qsa('[data-rp-types] a')) {
    if (a.dataset.report === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    const q = pageQuery({ ...state, report: a.dataset.report });
    a.href = `/admin/reports${q ? `?${q}` : ''}`;
  }
  qs('[data-rp-title]').textContent = meta.title;
  qs('[data-rp-caption]').textContent = meta.caption;
  document.title = `${meta.title} — Dexsin Admin`;
  qs('[data-rp-export]').href = `/api/v1/admin/reports/${name}.csv?${query({ from: r.from, to: r.to, group: r.group })}`;
  const base = `${span(r.from, r.to)} (${formatNumber(r.days)} วัน · แสดงราย${PERIOD[r.group]})`;
  qs('[data-rp-range]').textContent = data.previousRange ? `${base} — เทียบกับ ${span(data.previousRange.from, data.previousRange.to)}` : base;
  qs('[data-rp-view="sales"]').hidden = name !== 'sales';
  qs('[data-rp-view="detail"]').hidden = name === 'sales';
}

function draw(data, name) {
  drawCommon(data, name);
  if (name !== 'sales') {
    render(qs('[data-rp-notes]'));
    const group = data.range.group;
    return renderDetail(qs('[data-rp-view="detail"]'), name, data, { unit: PERIOD[group], label: (b) => periodLabel(b, group) });
  }
  const s = data.summary;
  const r = data.range;

  render(qs('[data-rp-notes]'), s.demoOrders > 0
    ? h('p', { class: 'ed-note' }, `ยอดนี้รวมการชำระด้วย "บัตรเครดิต (จำลอง)" ${formatTHB(s.demoRevenue)} จาก ${formatNumber(s.demoOrders)} รายการ — ไม่ใช่เงินจริง (คำสั่งซื้อทดสอบ/ข้อมูลตัวอย่าง)`)
    : null);

  render(qs('[data-rp-stats]'), h('dl', {},
    tile('รายได้สุทธิ', s.revenue, data.change.revenue, data.previous.revenue, 'money'),
    tile('คำสั่งซื้อที่ชำระแล้ว', s.orders, data.change.orders, data.previous.orders),
    tile('เฉลี่ยต่อคำสั่งซื้อ', s.aov, data.change.aov, data.previous.aov, 'money'),
    tile('จำนวนคู่ที่ขายได้', s.items, data.change.items, data.previous.items)));
  render(qs('[data-rp-detail]'),
    [['ยอดสินค้า', formatTHB(s.productSales)], ['ส่วนลดโปรโมชั่น', formatTHB(s.promotionDiscount)], ['ส่วนลดวันเกิด', formatTHB(s.birthdayDiscount)],
      ['ค่าส่ง', formatTHB(s.shipping)], ['คะแนนที่ให้สมาชิก', `${formatNumber(s.pointsIssued)} คะแนน`]]
      .map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))));

  bars(qs('[data-rp-channel]'), data.byChannel, CHANNEL);
  bars(qs('[data-rp-method]'), data.byMethod, { ...PAYMENT_METHOD, unknown: 'ไม่พบข้อมูลการชำระ' });

  qs('[data-rp-period-head]').textContent = PERIOD[r.group];
  render(qs('[data-rp-rows]'),
    data.series.map((b) => h('tr', { class: b.orders ? null : 'is-off' },
      h('th', { scope: 'row' }, periodLabel(b, r.group).row),
      h('td', { class: 'is-num' }, formatNumber(b.orders)), h('td', { class: 'is-num' }, formatTHB(b.revenue)),
      h('td', { class: 'is-num' }, formatTHB(b.productSales)), h('td', { class: 'is-num' }, formatTHB(b.discounts)), h('td', { class: 'is-num' }, formatTHB(b.shipping)))),
    h('tr', { class: 'adm-table__total' },
      h('th', { scope: 'row' }, 'รวม'), h('td', { class: 'is-num' }, formatNumber(s.orders)), h('td', { class: 'is-num' }, formatTHB(s.revenue)),
      h('td', { class: 'is-num' }, formatTHB(s.productSales)), h('td', { class: 'is-num' }, formatTHB(s.discounts)), h('td', { class: 'is-num' }, formatTHB(s.shipping))));
  return drawCharts(data);
}

// ---------------------------------------------------------------- โหลด
async function load() {
  const my = ++seq;
  const body = qs('[data-rp-body]');
  const err = qs('[data-rp-error]');
  body.setAttribute('aria-busy', 'true');
  body.classList.add('is-loading');
  try {
    const q = query(state);
    const name = reportOf(state);
    const { data } = await api.get(`/api/v1/admin/reports/${name}${q ? `?${q}` : ''}`);
    if (my !== seq) return;
    err.hidden = true;
    body.hidden = false;
    await draw(data, name);
  } catch (error) {
    if (my !== seq || handleApiError(error)) return;
    if (error.status === 422 && apiErrorToForm(form, error)) { err.hidden = true; }
    else {
      render(err, `โหลดรายงานไม่สำเร็จ: ${error.message} `, h('button', { class: 'ed-link', type: 'button', on: { click: load } }, 'ลองใหม่'));
      err.hidden = false;
    }
  } finally {
    if (my === seq) { body.removeAttribute('aria-busy'); body.classList.remove('is-loading'); }
  }
}

if (await initAdmin('reports')) {
  enableLiveValidation(form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validateForm(form)) return;
    const from = form.elements.from.value;
    const to = form.elements.to.value;
    if (from > to) { setFieldError(form.elements.to, 'วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม'); form.elements.to.focus(); return; }
    go({ report: state.report, from, to, group: form.elements.group.value || undefined });
  });
  form.elements.group.addEventListener('change', () => go({ ...state, group: form.elements.group.value || undefined }));
  for (const a of qsa('[data-rp-presets] a')) {
    a.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      go({ report: state.report, preset: a.dataset.preset, group: state.group });
    });
  }
  for (const a of qsa('[data-rp-types] a')) {
    a.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      go({ ...state, report: a.dataset.report === 'sales' ? undefined : a.dataset.report });
    });
  }
  window.addEventListener('popstate', () => { state = readUrl(); load(); });
  state = readUrl();
  await load();
}
