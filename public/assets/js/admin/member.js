/**
 * public/assets/js/admin/member.js — /admin/member?id= ข้อมูลสมาชิก (Phase 8.5)
 *   GET  /api/v1/admin/members/:id
 *   POST /api/v1/admin/members/:id/status  { status: active|suspended, reason }  — ระงับ = ออกจากระบบทุกอุปกรณ์ทันที
 *   POST /api/v1/admin/members/:id/points  { points (±), reason }
 */

import { api, ApiError } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { toast } from '../core/ui.js';
import { BOOKING_STATUS, money, thaiDate, thaiDateTime, thaiDay } from '../core/commerce.js';
import { initAdmin, handleApiError, orderBadge } from './shell.js';
import { openFormDialog } from './form-ui.js';

const id = Number(new URLSearchParams(window.location.search).get('id')) || -1;
const TYPE = { earn: 'ได้จากการซื้อ', redeem: 'แลกของรางวัล', birthday_bonus: 'โบนัสวันเกิด', adjust: 'ร้านปรับ', expire: 'หมดอายุ', reversal: 'คืนคะแนน' };
const kv = (rows) => h('dl', {}, rows.filter(Boolean).map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v ?? '–'))));
let state = null;

function stat(label, value) {
  return h('div', { class: 'adm-stat' }, h('dt', {}, label), h('dd', {}, h('span', { class: 'adm-stat__num' }, formatNumber(value))));
}

function actions(d) {
  const m = d.member;
  if (m.role !== 'member') return [h('span', { class: 'adm-muted' }, 'บัญชีผู้ดูแล — จัดการจากหน้านี้ไม่ได้')];
  const suspend = m.status === 'active';
  const status = h('button', { class: ['ed-btn', 'ed-btn--sm', suspend ? 'adm-btn--danger' : null], type: 'button' }, suspend ? 'ระงับบัญชี' : 'เปิดบัญชีอีกครั้ง');
  status.addEventListener('click', async () => {
    const out = await openFormDialog({
      title: suspend ? `ระงับบัญชี ${m.firstName} ${m.lastName}?` : `เปิดบัญชี ${m.firstName} ${m.lastName}?`,
      intro: suspend ? 'สมาชิกจะถูกออกจากระบบทุกอุปกรณ์ทันที และเข้าสู่ระบบไม่ได้จนกว่าจะเปิดบัญชีอีกครั้ง (คำสั่งซื้อ/การจองเดิมยังอยู่)' : 'สมาชิกจะเข้าสู่ระบบได้ตามปกติ',
      fields: [{ name: 'reason', label: 'เหตุผล (บันทึกในบันทึกการทำงาน)', type: 'textarea', required: true, minlength: 3, maxlength: 255, full: true }],
      submitText: suspend ? 'ระงับบัญชี' : 'เปิดบัญชี',
      danger: suspend,
      onSubmit: async (v) => (await api.post(`/api/v1/admin/members/${id}/status`, { status: suspend ? 'suspended' : 'active', reason: v.reason })).data,
    });
    if (out) { draw(out); toast({ type: 'success', title: suspend ? 'ระงับบัญชีแล้ว' : 'เปิดบัญชีแล้ว' }); }
  });
  const points = h('button', { class: 'ed-btn ed-btn--line ed-btn--sm', type: 'button' }, 'ปรับคะแนน');
  points.addEventListener('click', async () => {
    const out = await openFormDialog({
      title: 'ปรับคะแนนสะสม',
      intro: `คงเหลือ ${formatNumber(d.loyalty.balance)} คะแนน · ใส่จำนวนบวกเพื่อเพิ่ม ลบเพื่อหัก (หักเกินคงเหลือไม่ได้)`,
      fields: [
        { name: 'points', label: 'คะแนน (+/−)', type: 'number', required: true, min: -100000, max: 100000, step: 1 },
        { name: 'reason', label: 'เหตุผล (สมาชิกเห็นในประวัติคะแนน)', required: true, minlength: 3, maxlength: 200 },
      ],
      submitText: 'บันทึก',
      onSubmit: async (v) => {
        if (Number(v.points) === 0) throw new Error('จำนวนคะแนนต้องไม่เป็น 0');
        return (await api.post(`/api/v1/admin/members/${id}/points`, { points: Number(v.points), reason: v.reason })).data;
      },
    });
    if (out) { draw(out); toast({ type: 'success', title: 'ปรับคะแนนแล้ว', message: `คงเหลือ ${formatNumber(out.loyalty.balance)} คะแนน` }); }
  });
  return [points, status];
}

function draw(d) {
  state = d;
  const m = d.member;
  document.title = `${m.firstName} ${m.lastName} — Dexsin Admin`;
  qs('[data-md-title]').textContent = `${m.firstName} ${m.lastName}`;
  qs('[data-md-meta]').textContent = `${m.role === 'admin' ? 'ผู้ดูแล' : 'สมาชิก'} #${m.id} · ${m.email}`;
  render(qs('[data-md-status]'), h('span', { class: 'cx-status', dataset: { state: m.status === 'active' ? 'confirmed' : 'cancelled' } }, m.status === 'active' ? 'ใช้งานได้' : 'ถูกระงับ'));
  render(qs('[data-md-actions]'), actions(d));
  render(qs('[data-md-points]'), h('dl', {}, stat('คงเหลือ', d.loyalty.balance), stat('ได้รับทั้งหมด', d.loyalty.lifetimeEarned), stat('ใช้ไปแล้ว', d.loyalty.lifetimeRedeemed)));
  render(qs('[data-md-history]'), d.pointHistory.length ? d.pointHistory.map((p) => h('tr', {},
    h('td', {}, thaiDateTime(p.at)),
    h('td', {}, TYPE[p.type] || p.type, h('br'), h('small', { class: 'adm-muted' }, p.description)),
    h('td', { class: ['is-num', p.points > 0 ? 'adm-plus' : 'adm-minus'] }, `${p.points > 0 ? '+' : ''}${formatNumber(p.points)}`),
    h('td', { class: 'is-num' }, formatNumber(p.balanceAfter)),
    h('td', {}, p.by))) : h('tr', {}, h('td', { colspan: 5, class: 'adm-empty' }, 'ยังไม่มีประวัติคะแนน')));
  render(qs('[data-md-orders]'), d.orders.length ? d.orders.map((o) => h('tr', {},
    h('td', {}, h('a', { class: 'ed-link', href: `/admin/order?${new URLSearchParams({ no: o.orderNumber })}` }, o.orderNumber), h('br'),
      h('small', { class: 'adm-muted' }, `${thaiDateTime(o.placedAt)}${o.channel === 'store_pickup' ? ' · รับที่ร้าน' : ''}`)),
    h('td', {}, orderBadge(o.status, o.paymentStatus)),
    h('td', { class: 'is-num' }, money(o.total)))) : h('tr', {}, h('td', { colspan: 3, class: 'adm-empty' }, 'ยังไม่มีคำสั่งซื้อ')));
  render(qs('[data-md-info]'), kv([
    ['อีเมล', h('a', { class: 'ed-link', href: `mailto:${m.email}` }, m.email)],
    ['เบอร์โทร', m.phone ? h('a', { class: 'ed-link', href: `tel:${m.phone}` }, m.phone) : '–'],
    ['วันเกิด', m.birthDate ? thaiDate(`${m.birthDate}T12:00:00+07:00`) : 'ยังไม่ระบุ'],
    ['สมาชิกตั้งแต่', thaiDateTime(m.memberSince)],
    ['เข้าระบบล่าสุด', m.lastLoginAt ? thaiDateTime(m.lastLoginAt) : '–'],
    ['ยอดซื้อที่ชำระแล้ว', money(m.spent)],
    ['ที่อยู่จัดส่ง', `${formatNumber(m.addressCount)} ที่อยู่`],
  ]));
  render(qs('[data-md-bookings]'), d.bookings.length ? d.bookings.map((b) => h('li', {},
    h('span', {}, `${b.product}`), h('small', { class: 'adm-muted' }, `${b.bookingNumber} · ${thaiDay(b.pickupDate)} ${b.pickupTime} · ${BOOKING_STATUS[b.status] || b.status}`)))
    : h('li', { class: 'adm-empty' }, 'ยังไม่มีการจอง'));
  qs('[data-md-body]').hidden = false;
}

async function load() {
  try { draw((await api.get(`/api/v1/admin/members/${id}`)).data); } catch (error) {
    if (handleApiError(error)) return;
    const err = qs('[data-md-error]');
    const notFound = error instanceof ApiError && [404, 422].includes(error.status);
    qs('[data-md-title]').textContent = notFound ? 'ไม่พบสมาชิก' : 'โหลดไม่สำเร็จ';
    render(err, notFound ? ['ไม่พบสมาชิกนี้ — ', h('a', { class: 'ed-link', href: '/admin/members' }, 'กลับไปหน้ารายชื่อ')]
      : [`โหลดไม่สำเร็จ: ${error.message} `, h('button', { class: 'ed-link', type: 'button', on: { click: load } }, 'ลองใหม่')]);
    err.hidden = false;
  }
}

if (await initAdmin('member')) load();
