/**
 * public/assets/js/admin/loyalty.js — /admin/loyalty เงื่อนไขคะแนน · สิทธิ์วันเกิด · ของรางวัล (Phase 8.5)
 *   GET/POST/PUT /api/v1/admin/loyalty-rules(/:id) · /birthday-privileges(/:id) · /rewards(/:id) · DELETE /rewards/:id
 *   ทุกคำขอคืนรายการทั้งหมดของส่วนนั้น → วาดใหม่ทันที
 */

import { api } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { toast, confirmModal, withBusy } from '../core/ui.js';
import { money, thaiDateTime } from '../core/commerce.js';
import { initAdmin, loadFailed, tableMessage, handleApiError } from './shell.js';
import { openFormDialog } from './form-ui.js';

const SCOPE = { birth_day: 'ในวันเกิด', birth_week: 'สัปดาห์วันเกิด (±3 วัน)', birth_month: 'ทั้งเดือนเกิด' };
const DTYPE = [['percent', 'เปอร์เซ็นต์ (%)'], ['fixed', 'จำนวนเงิน (บาท)']];
const statusTag = (on, inUse, onText = 'เปิดอยู่') => h('span', { class: 'cx-status', dataset: { state: inUse ? 'confirmed' : on ? 'pending' : 'cancelled' } }, inUse ? 'กำลังใช้งาน' : on ? onText : 'ปิดอยู่');
const period = (s, e) => (s || e ? `${s ? thaiDateTime(`${s.replace(' ', 'T')}:00+07:00`) : 'ตอนนี้'} – ${e ? thaiDateTime(`${e.replace(' ', 'T')}:00+07:00`) : 'ไม่กำหนด'}` : 'ตลอด');
const editBtn = (onClick) => { const b = h('button', { class: 'ed-link', type: 'button' }, 'แก้ไข'); b.addEventListener('click', onClick); return b; };

// ---------------------------------------------------------------- เงื่อนไขคะแนน
function ruleDialog(r = null) {
  return openFormDialog({
    title: r ? `แก้ไข ${r.name}` : 'เพิ่มเงื่อนไขคะแนน',
    intro: 'คะแนน = ปัดลง(ยอดสินค้าหลังส่วนลด ÷ บาทต่อคะแนน) × ตัวคูณ — ใช้กับคำสั่งซื้อที่ชำระหลังบันทึก',
    fields: [
      { name: 'name', label: 'ชื่อเงื่อนไข', required: true, maxlength: 100, value: r && r.name, full: true },
      { name: 'amountPerPoint', label: 'ยอดซื้อกี่บาทได้ 1 คะแนน', type: 'number', required: true, min: 0.01, step: '0.01', value: r ? r.amountPerPoint : 25 },
      { name: 'multiplier', label: 'ตัวคูณ (แคมเปญคะแนนพิเศษ)', type: 'number', required: true, min: 0.01, max: 99.99, step: '0.01', value: r ? r.multiplier : 1 },
      { name: 'minOrderAmount', label: 'ยอดขั้นต่ำที่ได้คะแนน (บาท)', type: 'number', min: 0, step: '0.01', value: r ? r.minOrderAmount : 0 },
      { name: 'pointsExpiryDays', label: 'คะแนนหมดอายุหลัง (วัน, เว้นว่าง = ไม่หมด)', type: 'number', min: 1, max: 3650, step: 1, value: r && r.pointsExpiryDays },
      { name: 'startsAt', label: 'เริ่ม (ไม่บังคับ)', type: 'datetime', value: r && r.startsAt },
      { name: 'endsAt', label: 'สิ้นสุด (ไม่บังคับ)', type: 'datetime', value: r && r.endsAt },
      { name: 'isActive', label: 'เปิดใช้งาน', type: 'checkbox', value: r ? r.isActive : true },
    ],
    onSubmit: async (v) => (r ? await api.put(`/api/v1/admin/loyalty-rules/${r.id}`, v) : await api.post('/api/v1/admin/loyalty-rules', v)).data,
  });
}
function drawRules(rows) {
  const tb = qs('[data-ly-rules]');
  if (!rows.length) { tableMessage(tb, 'ยังไม่มีเงื่อนไข — สมาชิกจะยังไม่ได้คะแนนจากการซื้อ'); return; }
  render(tb, rows.map((r) => h('tr', { class: r.isActive ? null : 'is-off' },
    h('td', {}, r.name),
    h('td', {}, `ทุก ${money(r.amountPerPoint)} = 1 คะแนน${r.multiplier !== 1 ? ` × ${r.multiplier}` : ''}`, r.minOrderAmount ? [h('br'), h('small', { class: 'adm-muted' }, `ขั้นต่ำ ${money(r.minOrderAmount)}`)] : null),
    h('td', {}, r.pointsExpiryDays ? `${formatNumber(r.pointsExpiryDays)} วัน` : 'ไม่หมดอายุ'),
    h('td', {}, period(r.startsAt, r.endsAt)),
    h('td', {}, statusTag(r.isActive, r.inUse, 'เปิด (ไม่ได้ถูกใช้)')),
    h('td', {}, editBtn(async () => { const d = await ruleDialog(r); if (d) { drawRules(d); toast({ type: 'success', title: 'บันทึกเงื่อนไขแล้ว' }); } })))));
}

// ---------------------------------------------------------------- สิทธิ์วันเกิด
function birthdayDialog(b = null) {
  return openFormDialog({
    title: b ? `แก้ไข ${b.name}` : 'เพิ่มสิทธิ์วันเกิด',
    fields: [
      { name: 'name', label: 'ชื่อสิทธิ์', required: true, maxlength: 150, value: b && b.name, full: true },
      { name: 'description', label: 'คำอธิบาย (สมาชิกเห็น)', maxlength: 500, value: b && b.description, full: true },
      { name: 'validScope', label: 'ใช้ได้ช่วง', type: 'select', options: Object.entries(SCOPE), value: b ? b.validScope : 'birth_month' },
      { name: 'discountType', label: 'ส่วนลด', type: 'select', options: [['', 'ไม่มีส่วนลด (ให้คะแนนอย่างเดียว)'], ...DTYPE], value: b ? b.discountType || '' : 'percent' },
      { name: 'discountValue', label: 'มูลค่าส่วนลด', type: 'number', min: 0, step: '0.01', value: b && b.discountValue },
      { name: 'maxDiscount', label: 'ลดสูงสุด (บาท, แบบ %)', type: 'number', min: 0, step: '0.01', value: b && b.maxDiscount },
      { name: 'minOrderAmount', label: 'ยอดซื้อขั้นต่ำ (บาท)', type: 'number', min: 0, step: '0.01', value: b ? b.minOrderAmount : 0 },
      { name: 'bonusPoints', label: 'โบนัสคะแนน', type: 'number', min: 0, max: 100000, step: 1, value: b ? b.bonusPoints : 0 },
      { name: 'stackableWithPromo', label: 'ใช้ร่วมกับรหัสส่วนลดได้', type: 'checkbox', value: b ? b.stackableWithPromo : false },
      { name: 'isActive', label: 'เปิดใช้งาน', type: 'checkbox', value: b ? b.isActive : true },
    ],
    onSubmit: async (v) => {
      if (!v.discountType && !(Number(v.bonusPoints) > 0)) throw new Error('ต้องมีส่วนลดหรือโบนัสคะแนนอย่างน้อย 1 อย่าง');
      return (b ? await api.put(`/api/v1/admin/birthday-privileges/${b.id}`, v) : await api.post('/api/v1/admin/birthday-privileges', v)).data;
    },
  });
}
function drawBirthdays(rows) {
  const tb = qs('[data-ly-birthdays]');
  if (!rows.length) { tableMessage(tb, 'ยังไม่มีสิทธิ์วันเกิด'); return; }
  render(tb, rows.map((b) => h('tr', { class: b.isActive ? null : 'is-off' },
    h('td', {}, b.name, b.description ? [h('br'), h('small', { class: 'adm-muted' }, b.description)] : null),
    h('td', {}, SCOPE[b.validScope]),
    h('td', {}, [
      b.discountType ? `ลด ${b.discountType === 'percent' ? `${formatNumber(b.discountValue)}%${b.maxDiscount ? ` (สูงสุด ${money(b.maxDiscount)})` : ''}` : money(b.discountValue)}` : null,
      b.bonusPoints ? `+${formatNumber(b.bonusPoints)} คะแนน` : null,
    ].filter(Boolean).join(' · '), h('br'), h('small', { class: 'adm-muted' }, `${b.minOrderAmount ? `ขั้นต่ำ ${money(b.minOrderAmount)} · ` : ''}${b.stackableWithPromo ? 'ใช้ร่วมรหัสได้' : 'ใช้ร่วมรหัสไม่ได้'}`)),
    h('td', {}, statusTag(b.isActive, b.inUse, 'เปิด (สำรอง)')),
    h('td', {}, editBtn(async () => { const d = await birthdayDialog(b); if (d) { drawBirthdays(d); toast({ type: 'success', title: 'บันทึกสิทธิ์วันเกิดแล้ว' }); } })))));
}

// ---------------------------------------------------------------- ของรางวัล
function rewardDialog(r = null) {
  const out = openFormDialog({
    title: r ? `แก้ไข ${r.name}` : 'เพิ่มของรางวัล',
    wide: true,
    intro: r && r.redeemed ? `ถูกแลกไปแล้ว ${formatNumber(r.redeemed)} ครั้ง — เปลี่ยนประเภทไม่ได้` : null,
    fields: [
      { name: 'name', label: 'ชื่อของรางวัล', required: true, maxlength: 150, value: r && r.name, full: true },
      { name: 'description', label: 'รายละเอียด (สมาชิกเห็น)', type: 'textarea', maxlength: 1000, value: r && r.description, full: true },
      { name: 'rewardType', label: 'ประเภท', type: 'select', options: [['item', 'ของรางวัล (ร้านจัดเตรียม/ส่งมอบ)'], ['coupon', 'คูปองส่วนลดส่วนตัว (ออกทันที)']], value: r ? r.rewardType : 'item' },
      { name: 'pointsRequired', label: 'คะแนนที่ใช้แลก', type: 'number', required: true, min: 1, step: 1, value: r && r.pointsRequired },
      { name: 'couponDiscountType', label: 'คูปอง: ประเภทส่วนลด', type: 'select', options: [['', '—'], ...DTYPE], value: r ? r.couponDiscountType || '' : '' },
      { name: 'couponDiscountValue', label: 'คูปอง: มูลค่า', type: 'number', min: 0, step: '0.01', value: r && r.couponDiscountValue },
      { name: 'couponValidDays', label: 'คูปอง: ใช้ได้กี่วัน', type: 'number', min: 1, max: 3650, step: 1, value: r && r.couponValidDays },
      { name: 'couponMinOrder', label: 'คูปอง: ยอดขั้นต่ำ (บาท)', type: 'number', min: 0, step: '0.01', value: r && r.couponMinOrder },
      { name: 'stockQuantity', label: 'จำนวนคงเหลือ (เว้นว่าง = ไม่จำกัด)', type: 'number', min: 0, step: 1, value: r && r.stockQuantity },
      { name: 'perUserLimit', label: 'แลกได้ต่อคน (เว้นว่าง = ไม่จำกัด)', type: 'number', min: 1, step: 1, value: r && r.perUserLimit },
      { name: 'sortOrder', label: 'ลำดับ', type: 'number', min: 0, max: 999, step: 1, value: r ? r.sortOrder : 0 },
      { name: 'startsAt', label: 'เริ่ม (ไม่บังคับ)', type: 'datetime', value: r && r.startsAt },
      { name: 'endsAt', label: 'สิ้นสุด (ไม่บังคับ)', type: 'datetime', value: r && r.endsAt },
      { name: 'isActive', label: 'เปิดให้แลก', type: 'checkbox', value: r ? r.isActive : true },
    ],
    onSubmit: async (v) => {
      if (v.rewardType === 'coupon' && (!v.couponDiscountType || !(Number(v.couponDiscountValue) > 0) || !v.couponValidDays)) throw new Error('คูปองต้องระบุประเภท มูลค่า และจำนวนวันที่ใช้ได้');
      return (r ? await api.put(`/api/v1/admin/rewards/${r.id}`, v) : await api.post('/api/v1/admin/rewards', v)).data;
    },
  });
  const f = document.querySelector('dialog.dx-modal[open] form');
  const sync = () => {
    const coupon = f.elements.rewardType.value === 'coupon';
    for (const n of ['couponDiscountType', 'couponDiscountValue', 'couponValidDays', 'couponMinOrder']) f.elements[n].closest('.ed-field').hidden = !coupon;
  };
  f.elements.rewardType.addEventListener('change', sync);
  sync();
  return out;
}
function drawRewards(rows) {
  const tb = qs('[data-ly-rewards]');
  if (!rows.length) { tableMessage(tb, 'ยังไม่มีของรางวัล — สมาชิกจะเห็นข้อความ "ร้านยังไม่เปิดของรางวัลให้แลก"'); return; }
  render(tb, rows.map((r) => {
    const del = h('button', { class: 'ed-link adm-danger', type: 'button', disabled: r.redeemed > 0, title: r.redeemed > 0 ? 'เคยถูกแลกแล้ว ลบไม่ได้ — ปิดการแลกแทน' : null }, 'ลบ');
    del.addEventListener('click', async () => {
      if (!(await confirmModal({ title: `ลบ ${r.name}?`, message: 'ย้อนกลับไม่ได้', confirmText: 'ลบ', danger: true }))) return;
      await withBusy(del, async () => {
        try { drawRewards((await api.del(`/api/v1/admin/rewards/${r.id}`)).data); toast({ type: 'success', title: 'ลบของรางวัลแล้ว' }); } catch (e) { if (!handleApiError(e)) toast({ type: 'error', title: 'ลบไม่สำเร็จ', message: e.message }); }
      });
    });
    return h('tr', { class: r.isActive ? null : 'is-off' },
      h('td', {}, r.name, h('br'), h('small', { class: 'adm-muted' }, r.rewardType === 'coupon'
        ? `คูปอง ${r.couponDiscountType === 'percent' ? `${formatNumber(r.couponDiscountValue)}%` : money(r.couponDiscountValue)} · ใช้ได้ ${r.couponValidDays} วัน`
        : 'ของรางวัล (ร้านส่งมอบ)')),
      h('td', { class: 'is-num' }, `${formatNumber(r.pointsRequired)} คะแนน`),
      h('td', {}, r.stockQuantity === null ? 'ไม่จำกัด' : `เหลือ ${formatNumber(r.stockQuantity)}`, h('br'), h('small', { class: 'adm-muted' }, r.perUserLimit ? `คนละ ${r.perUserLimit} ครั้ง` : 'ไม่จำกัดต่อคน')),
      h('td', {}, `แลกแล้ว ${formatNumber(r.redeemed)}`, r.pending ? [h('br'), h('a', { class: 'ed-link', href: '/admin/redemptions?status=pending' }, `รอจัดเตรียม ${r.pending}`)] : null),
      h('td', {}, statusTag(r.isActive, false, 'เปิดให้แลก')),
      h('td', {}, h('div', { class: 'adm-row-actions' },
        editBtn(async () => { const d = await rewardDialog(r); if (d) { drawRewards(d); toast({ type: 'success', title: 'บันทึกของรางวัลแล้ว' }); } }), del)));
  }));
}

const SECTIONS = {
  rule: { url: '/api/v1/admin/loyalty-rules', draw: drawRules, box: '[data-ly-rules]', dialog: ruleDialog, added: 'เพิ่มเงื่อนไขแล้ว' },
  birthday: { url: '/api/v1/admin/birthday-privileges', draw: drawBirthdays, box: '[data-ly-birthdays]', dialog: birthdayDialog, added: 'เพิ่มสิทธิ์วันเกิดแล้ว' },
  reward: { url: '/api/v1/admin/rewards', draw: drawRewards, box: '[data-ly-rewards]', dialog: rewardDialog, added: 'เพิ่มของรางวัลแล้ว' },
};

async function load(key) {
  const s = SECTIONS[key];
  try { s.draw((await api.get(s.url)).data); } catch (error) { loadFailed(qs(s.box), error, () => load(key)); }
}

if (await initAdmin('loyalty')) {
  for (const btn of document.querySelectorAll('[data-ly-add]')) {
    btn.addEventListener('click', async () => {
      const s = SECTIONS[btn.dataset.lyAdd];
      const d = await s.dialog();
      if (d) { s.draw(d); toast({ type: 'success', title: s.added }); }
    });
  }
  await Promise.all(Object.keys(SECTIONS).map(load));
}
