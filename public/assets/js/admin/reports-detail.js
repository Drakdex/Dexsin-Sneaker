/**
 * public/assets/js/admin/reports-detail.js — มุมมองรายงาน Phase 9.2 (ใช้ใน /admin/reports)
 *   products  สินค้าขายดี: อันดับรุ่น · แบรนด์ · หมวดหมู่ · ไซซ์ (กราฟ) · SKU ขายดี
 *   orders    คำสั่งซื้อ: สร้าง/ชำระ/ยกเลิก (กราฟตามช่วง) · ตามสถานะ · เหตุผลยกเลิก · ตารางรายช่วง
 *   bookings  การจอง: อัตรามารับ · ตามวันนัด (กราฟ) · สถานะ · ช่วงเวลา · วันในสัปดาห์ · สินค้าที่จองมาก
 *   members   สมาชิก: สมัครใหม่ (กราฟ) · ผู้ซื้อครั้งแรก/เดิม/ซื้อซ้ำ · คะแนนตามประเภท · ลูกค้ายอดซื้อสูงสุด
 * ทุกกราฟมีตารางข้อมูลคู่กัน · ข้อความทั้งหมดผ่าน h() (textContent) · นิยามตัวเลขอยู่ท้ายแต่ละรายงาน
 */

import { h, render, formatNumber, formatTHB } from '../core/dom.js';
import { ORDER_STATUS, BOOKING_STATUS } from '../core/commerce.js';
import { barChart, destroyChart } from './charts.js';

export const REPORT_META = Object.freeze({
  sales: { label: 'ยอดขาย', title: 'รายงานยอดขาย', caption: 'รายได้และคำสั่งซื้อที่ชำระเงินแล้ว ตามช่วงเวลา (เวลาร้าน)' },
  products: { label: 'สินค้าขายดี', title: 'รายงานสินค้าขายดี', caption: 'จำนวนคู่และยอดขายจากคำสั่งซื้อที่ชำระเงินแล้ว แยกตามรุ่น แบรนด์ หมวดหมู่ และไซซ์' },
  orders: { label: 'คำสั่งซื้อ', title: 'รายงานคำสั่งซื้อ', caption: 'คำสั่งซื้อทั้งหมดที่สร้างในช่วงนี้ แยกตามสถานะปัจจุบัน' },
  bookings: { label: 'การจอง', title: 'รายงานการจองลองที่ร้าน', caption: 'การจองตามวันนัดรับ อัตรามารับสินค้า และช่วงเวลาที่ลูกค้าเลือก' },
  members: { label: 'สมาชิก', title: 'รายงานสมาชิก', caption: 'สมาชิกใหม่ ผู้ซื้อ การซื้อซ้ำ และคะแนนสะสม' },
});

const POINT_TYPE = {
  earn: 'ได้จากการซื้อ', birthday_bonus: 'โบนัสวันเกิด', redeem: 'แลกของรางวัล',
  adjust: 'ร้านปรับคะแนน', expire: 'หมดอายุ', reversal: 'คืน / หักกลับ',
};
const WEEKDAY = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์'];
const pct = (v) => (v === null || v === undefined ? '–' : `${v.toLocaleString('th-TH')}%`);
const pairs = (v) => `${formatNumber(v)} คู่`;
const times = (v) => `${formatNumber(v)} รายการ`;

// ---------------------------------------------------------------- ชิ้นส่วนร่วม
function stats(items) {
  return h('section', { class: 'adm-section adm-stats', 'aria-label': 'สรุปตัวเลข' },
    h('dl', {}, items.map(([label, value, sub]) => h('div', { class: ['adm-stat', value === 0 || value === '0' ? 'is-zero' : null] },
      h('dt', {}, label),
      h('dd', {}, h('span', { class: 'adm-stat__num' }, typeof value === 'number' ? formatNumber(value) : value),
        sub ? h('small', { class: 'adm-muted' }, sub) : null)))));
}

function section(title, ...body) {
  return h('section', { class: 'adm-section' }, h('h2', { class: 'adm-subtitle' }, title), ...body);
}

/** แท่งสัดส่วนแนวนอน (ใช้ .adm-bars เดิม) · rows: [{ label, value, text }] */
function shareBars(rows, empty = 'ไม่มีข้อมูลในช่วงนี้') {
  if (!rows.length || rows.every((r) => !r.value)) return h('p', { class: 'adm-empty' }, empty);
  const max = Math.max(...rows.map((r) => r.value));
  const total = rows.reduce((s, r) => s + r.value, 0);
  return h('ul', { class: 'adm-bars' }, rows.map((r) => {
    const fill = h('span', { class: 'adm-bars__fill' });
    fill.style.width = `${max ? ((r.value / max) * 100).toFixed(1) : 0}%`;
    return h('li', { class: ['adm-bars__row', r.value ? null : 'is-zero'] },
      h('span', { class: 'adm-bars__label' }, r.label),
      h('span', { class: 'adm-bars__track', 'aria-hidden': 'true' }, fill),
      h('span', { class: 'adm-bars__value' }, r.text, h('small', { class: 'adm-muted' }, ` · ${total ? Math.round((r.value / total) * 100) : 0}%`)));
  }));
}

/** ตาราง · heads: [[ข้อความ, ตัวเลข?]] · rows: [[เซลล์...]] (เซลล์แรกเป็นหัวแถว) */
function table(caption, heads, rows, { total, empty = 'ไม่มีข้อมูลในช่วงนี้' } = {}) {
  const cell = (v, i, num, tag) => h(i === 0 ? 'th' : tag, { scope: i === 0 ? 'row' : null, class: num ? 'is-num' : null }, v);
  const body = rows.length
    ? rows.map((r) => h('tr', {}, r.map((v, i) => cell(v, i, heads[i][1], 'td'))))
    : [h('tr', {}, h('td', { colspan: heads.length, class: 'adm-empty' }, empty))];
  if (total && rows.length) body.push(h('tr', { class: 'adm-table__total' }, total.map((v, i) => cell(v, i, heads[i][1], 'td'))));
  return h('div', { class: 'dx-table-wrap' }, h('table', { class: 'dx-table adm-table' },
    h('caption', { class: 'ed-sr' }, caption),
    h('thead', {}, h('tr', {}, heads.map(([t, num]) => h('th', { scope: 'col', class: num ? 'is-num' : null }, t)))),
    h('tbody', {}, body)));
}

/** ตารางพับได้ (ข้อมูลเบื้องหลังกราฟ) */
function foldTable(title, ...args) {
  return h('section', { class: 'adm-section' }, h('details', { class: 'adm-report__table' },
    h('summary', {}, h('h2', { class: 'adm-subtitle' }, title)), table(title, ...args)));
}

function definition(text) {
  return h('aside', { class: 'adm-section ed-caption adm-foot' }, h('h2', { class: 'ed-label' }, 'นิยามตัวเลข'), h('p', {}, text));
}

/** กราฟแท่งหนึ่งชุด + ข้อความเมื่อไม่มีข้อมูล · คืน [element, ฟังก์ชันวาด] */
function chartBlock(title, aria, { labels, titles, values, format, name, empty }) {
  const canvas = h('canvas', { role: 'img', 'aria-label': aria });
  const none = values.every((v) => !v);
  const el = section(title, h('figure', { class: 'adm-chart adm-chart--short' },
    none ? h('p', { class: 'adm-chart__empty' }, empty) : h('div', { class: 'adm-chart__plot' }, canvas)));
  return [el, () => (none ? null : barChart(canvas, { labels, titles, values, format, name })), canvas];
}

// ---------------------------------------------------------------- รายงาน
function products(d) {
  const s = d.summary;
  const [sizeChart, drawSize, canvas] = chartBlock('จำนวนคู่ที่ขายได้ตามไซซ์',
    `กราฟแท่งจำนวนคู่ตามไซซ์ รวม ${pairs(s.items)} — ข้อมูลอยู่ในตารางด้านล่าง`,
    { labels: d.bySize.map((x) => x.size), titles: d.bySize.map((x) => `ไซซ์ ${x.size}`), values: d.bySize.map((x) => x.qty), format: (v, axis) => (axis ? formatNumber(v) : pairs(v)), name: 'จำนวนคู่', empty: 'ยังไม่มีการขายในช่วงนี้' });
  return {
    canvases: [canvas],
    draw: drawSize,
    nodes: [
      stats([['จำนวนคู่ที่ขายได้', s.items], ['ยอดขายสินค้า', formatTHB(s.revenue)], ['จำนวนรุ่นที่ขายได้', s.products]]),
      section('อันดับสินค้าขายดี', table('อันดับสินค้าขายดี',
        [['อันดับ'], ['สินค้า'], ['แบรนด์'], ['คู่', true], ['คำสั่งซื้อ', true], ['ยอดขาย', true], ['สัดส่วน', true]],
        d.top.map((x) => [String(x.rank), h('a', { class: 'ed-link', href: `/admin/product?${new URLSearchParams({ id: x.productId })}` }, x.name), x.brand,
          formatNumber(x.qty), formatNumber(x.orders), formatTHB(x.revenue), `${s.items ? Math.round((x.qty / s.items) * 100) : 0}%`]),
        { empty: 'ยังไม่มีการขายในช่วงนี้' })),
      h('div', { class: 'adm-split' },
        section('ตามแบรนด์ (ยอดขาย)', shareBars(d.byBrand.map((x) => ({ label: x.name, value: x.revenue, text: `${formatTHB(x.revenue)} · ${pairs(x.qty)}` })))),
        section('ตามหมวดหมู่ (ยอดขาย)', shareBars(d.byCategory.map((x) => ({ label: x.name, value: x.revenue, text: `${formatTHB(x.revenue)} · ${pairs(x.qty)}` }))))),
      sizeChart,
      section('SKU ขายดี 10 อันดับ (สี × ไซซ์)', table('SKU ขายดี',
        [['SKU'], ['สินค้า'], ['สี'], ['ไซซ์'], ['คู่', true]],
        d.topVariants.map((x) => [x.sku, x.name, x.color, x.size, formatNumber(x.qty)]),
        { empty: 'ยังไม่มีการขายในช่วงนี้' })),
      foldTable('ตารางจำนวนคู่ตามไซซ์', [['ไซซ์'], ['คู่', true]], d.bySize.map((x) => [x.size, formatNumber(x.qty)]),
        { total: ['รวม', formatNumber(s.items)] }),
      definition('นับจากรายการสินค้าในคำสั่งซื้อที่ชำระเงินแล้ว ตามวันที่ชำระ (เวลาร้าน) รวมคำสั่งซื้อรับที่ร้านจากการจองลอง · ยอดขายสินค้า = ราคาขาย × จำนวน ก่อนหักส่วนลดระดับคำสั่งซื้อ (โปรโมชั่น/วันเกิด) จึงอาจสูงกว่ารายได้สุทธิในรายงานยอดขาย · ไม่นับคำสั่งซื้อที่ยกเลิกหรือยังไม่ชำระ · ชื่อสินค้า/แบรนด์เป็นค่า ณ วันที่สั่งซื้อ'),
    ],
  };
}

function orders(d, period) {
  const s = d.summary;
  const [chart, draw, canvas] = chartBlock(`คำสั่งซื้อที่สร้างราย${period.unit}`,
    `กราฟแท่งจำนวนคำสั่งซื้อที่สร้างราย${period.unit} รวม ${times(s.placed)} — ข้อมูลอยู่ในตารางด้านล่าง`,
    { labels: d.series.map((b) => period.label(b).tick), titles: d.series.map((b) => period.label(b).title), values: d.series.map((b) => b.placed), format: (v, axis) => (axis ? formatNumber(v) : times(v)), name: 'คำสั่งซื้อ', empty: 'ไม่มีคำสั่งซื้อในช่วงนี้' });
  return {
    canvases: [canvas],
    draw,
    nodes: [
      stats([
        ['สร้างคำสั่งซื้อ', s.placed, `มูลค่ารวม ${formatTHB(s.placedAmount)}`],
        ['ชำระเงินแล้ว', s.paid, `${pct(s.paidRate)} ของที่สร้าง`],
        ['ยกเลิก', s.cancelled, `${pct(s.cancelRate)} ของที่สร้าง`],
        ['ยังรอชำระ', s.awaitingPayment, s.pendingReview ? `รอตรวจหลักฐาน ${formatNumber(s.pendingReview)} รายการ` : null],
      ]),
      s.storePickup ? h('p', { class: 'ed-note' }, `รวมคำสั่งซื้อรับที่ร้าน (จากการจองลอง) ${times(s.storePickup)}`) : null,
      chart,
      h('div', { class: 'adm-split' },
        section('ตามสถานะปัจจุบัน', shareBars(d.byStatus.map((x) => ({ label: ORDER_STATUS[x.status] || x.status, value: x.orders, text: `${times(x.orders)} · ${formatTHB(x.amount)}` })))),
        section('เหตุผลการยกเลิก (5 อันดับ)', d.cancelReasons.length
          ? h('ul', { class: 'adm-bars' }, d.cancelReasons.map((x) => h('li', { class: 'adm-bars__row' },
            h('span', { class: 'adm-bars__label' }, x.reason || 'ไม่ระบุเหตุผล'), h('span', { class: 'adm-bars__value' }, times(x.orders)))))
          : h('p', { class: 'adm-empty' }, 'ไม่มีคำสั่งซื้อที่ยกเลิกในช่วงนี้'))),
      foldTable('ตารางข้อมูลรายช่วง', [[period.unit], ['สร้าง', true], ['ชำระแล้ว', true], ['ยกเลิก', true], ['มูลค่าที่สร้าง', true]],
        d.series.map((b) => [period.label(b).row, formatNumber(b.placed), formatNumber(b.paid), formatNumber(b.cancelled), formatTHB(b.amount)]),
        { total: ['รวม', formatNumber(s.placed), formatNumber(s.paid), formatNumber(s.cancelled), formatTHB(s.placedAmount)] }),
      definition('นับทุกคำสั่งซื้อที่ "สร้าง" ในช่วงนี้ (ตามวันที่สั่ง เวลาร้าน) แล้วแยกตามสถานะปัจจุบัน — ต่างจากรายงานยอดขายที่นับตามวันที่ชำระ · อัตราชำระ/ยกเลิก = จำนวนนั้น ÷ คำสั่งซื้อที่สร้างทั้งหมด · คำสั่งซื้อที่หมดเวลาชำระจะถูกยกเลิกอัตโนมัติและนับเป็นยกเลิก'),
    ],
  };
}

function bookings(d, period) {
  const s = d.summary;
  const [chart, draw, canvas] = chartBlock(`การจองตามวันนัดรับ ราย${period.unit}`,
    `กราฟแท่งจำนวนการจองตามวันนัดรับราย${period.unit} รวม ${times(s.total)} — ข้อมูลอยู่ในตารางด้านล่าง`,
    { labels: d.series.map((b) => period.label(b).tick), titles: d.series.map((b) => period.label(b).title), values: d.series.map((b) => b.total), format: (v, axis) => (axis ? formatNumber(v) : times(v)), name: 'การจอง', empty: 'ไม่มีการจองที่นัดรับในช่วงนี้' });
  return {
    canvases: [canvas],
    draw,
    nodes: [
      stats([
        ['การจองทั้งหมด', s.total],
        ['รับสินค้าแล้ว', s.completed, s.completedValue ? `มูลค่า ${formatTHB(s.completedValue)}` : null],
        ['อัตรามารับ', s.showRate === null ? '–' : pct(s.showRate), s.showRate === null ? 'ยังไม่มีการจองที่ปิดแล้ว' : 'ของการจองที่ถึงวันนัดแล้ว'],
        ['ไม่มารับ / เลยเวลา', s.noShow + s.expired],
        ['ยังเปิดอยู่', s.open, 'รอยืนยัน · ยืนยันแล้ว · พร้อมให้ลอง'],
      ]),
      chart,
      h('div', { class: 'adm-split' },
        section('ตามสถานะ', shareBars(d.byStatus.map((x) => ({ label: BOOKING_STATUS[x.status] || x.status, value: x.bookings, text: times(x.bookings) })))),
        section('ตามช่วงเวลานัด', shareBars(d.byTime.map((x) => ({ label: `${x.time} น.`, value: x.bookings, text: times(x.bookings) }))))),
      h('div', { class: 'adm-split' },
        section('ตามวันในสัปดาห์', shareBars(d.byWeekday.map((x) => ({ label: WEEKDAY[x.weekday], value: x.bookings, text: times(x.bookings) })))),
        section('สินค้าที่จองลองมากที่สุด', table('สินค้าที่จองลองมากที่สุด', [['สินค้า'], ['จอง', true], ['รับสินค้า', true]],
          d.topProducts.map((x) => [h('a', { class: 'ed-link', href: `/admin/product?${new URLSearchParams({ id: x.productId })}` }, x.name), formatNumber(x.bookings), formatNumber(x.completed)]),
          { empty: 'ไม่มีการจองในช่วงนี้' }))),
      foldTable('ตารางข้อมูลรายช่วง', [[period.unit], ['ทั้งหมด', true], ['รับแล้ว', true], ['ไม่มารับ', true], ['เลยเวลา', true], ['ยกเลิก', true]],
        d.series.map((b) => [period.label(b).row, formatNumber(b.total), formatNumber(b.completed || 0), formatNumber(b.no_show || 0), formatNumber(b.expired || 0), formatNumber(b.cancelled || 0)]),
        { total: ['รวม', formatNumber(s.total), formatNumber(s.completed), formatNumber(s.noShow), formatNumber(s.expired), formatNumber(s.cancelled)] }),
      definition('นับการจองที่มีวันนัดรับอยู่ในช่วงนี้ แยกตามสถานะปัจจุบัน · อัตรามารับ = รับสินค้าแล้ว ÷ (รับสินค้าแล้ว + ไม่มารับ + เลยเวลานัด) — ไม่นับที่ยกเลิกก่อนวันนัดและที่ยังไม่ถึงวัน · มูลค่า = ราคา ณ วันที่จอง × จำนวน'),
    ],
  };
}

function members(d, period) {
  const s = d.summary;
  const [chart, draw, canvas] = chartBlock(`สมาชิกสมัครใหม่ ราย${period.unit}`,
    `กราฟแท่งจำนวนสมาชิกสมัครใหม่ราย${period.unit} รวม ${formatNumber(s.newMembers)} คน — ข้อมูลอยู่ในตารางด้านล่าง`,
    { labels: d.series.map((b) => period.label(b).tick), titles: d.series.map((b) => period.label(b).title), values: d.series.map((b) => b.newMembers), format: (v, axis) => (axis ? formatNumber(v) : `${formatNumber(v)} คน`), name: 'สมาชิกใหม่', empty: 'ไม่มีสมาชิกสมัครใหม่ในช่วงนี้' });
  return {
    canvases: [canvas],
    draw,
    nodes: [
      stats([
        ['สมาชิกทั้งหมด', s.totalMembers, `ใช้งานได้ ${formatNumber(s.activeMembers)} คน`],
        ['สมัครใหม่ในช่วงนี้', s.newMembers],
        ['ผู้ซื้อ', s.buyers, `ครั้งแรก ${formatNumber(s.firstTimeBuyers)} · ลูกค้าเดิม ${formatNumber(s.returningBuyers)}`],
        ['อัตราซื้อซ้ำในช่วง', s.repeatRate === null ? '–' : pct(s.repeatRate), `ซื้อตั้งแต่ 2 ครั้ง ${formatNumber(s.repeatBuyers)} คน`],
        ['ยอดซื้อเฉลี่ยต่อผู้ซื้อ', formatTHB(s.revenuePerBuyer)],
      ]),
      chart,
      section('คะแนนสะสมในช่วงนี้', table('คะแนนตามประเภท', [['ประเภท'], ['ได้รับ', true], ['ใช้ / หัก', true], ['รายการ', true]],
        d.points.map((x) => [POINT_TYPE[x.type] || x.type, formatNumber(x.plus), formatNumber(x.minus), formatNumber(x.transactions)]),
        { total: ['รวม', formatNumber(s.pointsIssued), formatNumber(s.pointsRedeemed + s.pointsDeducted), formatNumber(d.points.reduce((t, x) => t + x.transactions, 0))] })),
      section('ลูกค้ายอดซื้อสูงสุด 10 อันดับ', table('ลูกค้ายอดซื้อสูงสุด', [['อันดับ'], ['ชื่อ'], ['อีเมล'], ['คำสั่งซื้อ', true], ['ยอดซื้อสุทธิ', true], ['ประเภท']],
        d.topCustomers.map((x) => [String(x.rank), h('a', { class: 'ed-link', href: `/admin/member?${new URLSearchParams({ id: x.userId })}` }, x.name), x.email || '–',
          formatNumber(x.orders), formatTHB(x.revenue), x.firstTime ? 'ซื้อครั้งแรก' : 'ลูกค้าเดิม']),
        { empty: 'ไม่มีผู้ซื้อในช่วงนี้' })),
      foldTable('ตารางสมาชิกสมัครใหม่รายช่วง', [[period.unit], ['สมัครใหม่', true]],
        d.series.map((b) => [period.label(b).row, formatNumber(b.newMembers)]), { total: ['รวม', formatNumber(s.newMembers)] }),
      definition('สมัครใหม่ = บัญชีสมาชิกที่สร้างในช่วงนี้ · ผู้ซื้อ = สมาชิกที่มีคำสั่งซื้อชำระแล้วในช่วงนี้ (ตามวันที่ชำระ) · ซื้อครั้งแรก = คำสั่งซื้อที่ชำระครั้งแรกของสมาชิกคนนั้นอยู่ในช่วงนี้ · อัตราซื้อซ้ำ = ผู้ซื้อที่ชำระตั้งแต่ 2 คำสั่งซื้อในช่วง ÷ ผู้ซื้อทั้งหมด · คะแนน "ใช้ / หัก" รวมการแลก การปรับลด การหมดอายุ และการหักกลับ'),
    ],
  };
}

const VIEWS = { products, orders, bookings, members };
let current = [];

/**
 * วาดรายงาน 9.2 ลงใน box · period = { unit: 'วัน'|..., label(b) → { tick, title, row } }
 * คืน Promise ที่เสร็จเมื่อกราฟวาดเสร็จ
 */
export async function renderDetail(box, name, data, period) {
  for (const c of current) destroyChart(c);
  const view = VIEWS[name](data, period);
  current = view.canvases;
  render(box, view.nodes.filter(Boolean));
  await view.draw();
}
