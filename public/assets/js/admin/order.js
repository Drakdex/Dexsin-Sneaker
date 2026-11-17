/**
 * public/assets/js/admin/order.js — /admin/order?no=… รายละเอียดคำสั่งซื้อ (Phase 8.2)
 *   GET  /api/v1/admin/orders/:no            ข้อมูล + allowed (ปุ่มที่แสดงคำนวณจาก server — กติกาเดียวกัน)
 *   POST /api/v1/admin/orders/:no/approve    ตรวจสลิปผ่าน → ชำระแล้ว (ตัดสต็อก ให้คะแนน)
 *   POST /api/v1/admin/orders/:no/reject     { reason } สลิปไม่ผ่าน → ลูกค้าแนบใหม่
 *   POST /api/v1/admin/orders/:no/cancel     { reason } เฉพาะยังไม่ชำระ
 *   POST /api/v1/admin/orders/:no/refund     { reason, restock } คืนเงินคำสั่งซื้อที่ชำระแล้ว (11.2)
 *   POST /api/v1/admin/orders/:no/status     { to, carrier?, trackingNumber?, note? }
 *   PATCH /api/v1/admin/orders/:no/note      { adminNote }
 *   สลิปแสดงจาก GET /api/v1/admin/payments/:id/slip (ไฟล์ private ตรวจสิทธิ์ทุกครั้ง)
 */

import { api, ApiError } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { toast, withBusy, confirmModal } from '../core/ui.js';
import { validateForm, applyServerErrors, enableLiveValidation, formValues } from '../core/forms.js';
import { ORDER_STATUS, PAYMENT_METHOD, money, thaiDateTime } from '../core/commerce.js';
import { initAdmin, handleApiError, orderBadge } from './shell.js';

const orderNumber = (new URLSearchParams(window.location.search).get('no') || '').trim().toUpperCase();
const endpoint = (suffix = '') => `/api/v1/admin/orders/${encodeURIComponent(orderNumber)}${suffix}`;
const PAY_STATUS = { pending: 'รอชำระ', submitted: 'ส่งหลักฐานแล้ว รอตรวจ', approved: 'อนุมัติแล้ว', rejected: 'ไม่ผ่าน / ยกเลิก', refunded: 'คืนเงินแล้ว' };
const CARRIERS = ['Kerry Express', 'Flash Express', 'J&T Express', 'ไปรษณีย์ไทย (EMS)', 'ไปรษณีย์ไทย (ลงทะเบียน)', 'DHL eCommerce', 'Lalamove'];
let state = null;

const kv = (rows) => rows.filter(Boolean).map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v ?? '–')));

/** ฟิลด์ข้อความ + ข้อความ error ตามรูปแบบ forms.js (id ต้องไม่ซ้ำ) */
function field({ id, name, label, type = 'text', required = true, minlength, maxlength, textarea = false, list, hint }) {
  const attrs = { class: ['ed-input', textarea ? 'adm-textarea' : null], id, name, required, minlength, maxlength, 'aria-describedby': `${id}-error`, 'data-label': label.replace(/\s*\(.*\)$/, '') };
  const input = textarea ? h('textarea', { ...attrs, rows: 3 }) : h('input', { ...attrs, type, list, autocomplete: 'off' });
  return h('div', { class: 'ed-field' },
    h('label', { class: 'ed-label', for: id }, label), input,
    textarea ? null : h('span', { class: 'ed-field__line', 'aria-hidden': 'true' }),
    hint ? h('p', { class: 'ed-caption' }, hint) : null,
    h('p', { class: 'ed-error', id: `${id}-error` }));
}

/** เรียก API ของปุ่ม/ฟอร์ม — สำเร็จ: วาดใหม่ + toast · 422: error ราย field · 409: แจ้งแล้วโหลดใหม่ */
async function act(button, call, success, form = null) {
  await withBusy(button, async () => {
    try {
      const { data } = await call();
      state = data;
      draw();
      toast({ type: 'success', title: success });
    } catch (error) {
      if (handleApiError(error)) return;
      if (form && error instanceof ApiError && error.status === 422 && Object.keys(error.fieldErrors()).length) {
        applyServerErrors(form, error.fieldErrors());
        return;
      }
      toast({ type: 'error', title: 'ทำรายการไม่สำเร็จ', message: error.message, timeout: 8000 });
      if (error instanceof ApiError && error.status === 409) load();
    }
  });
}

function formBlock({ title, fields, submitText, danger = false, onSubmit, intro }) {
  const submit = h('button', { class: ['ed-btn', 'ed-btn--sm', danger ? 'adm-btn--danger' : null], type: 'submit' }, submitText);
  const form = h('form', { class: 'adm-form', novalidate: true }, intro ? h('p', { class: 'ed-caption' }, intro) : null, ...fields, submit);
  enableLiveValidation(form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validateForm(form)) return;
    onSubmit(formValues(form), submit, form);
  });
  return h('div', { class: 'adm-action' }, title ? h('h3', { class: 'adm-action__title' }, title) : null, form);
}

function slipReview(d) {
  const p = d.payments[0];
  const approve = h('button', { class: 'ed-btn ed-btn--sm', type: 'button' }, 'อนุมัติการชำระเงิน');
  approve.addEventListener('click', async () => {
    const ok = await confirmModal({
      title: `ยืนยันว่าได้รับเงิน ${money(p.amount)} แล้ว?`,
      message: 'ระบบจะเปลี่ยนเป็น "ชำระเงินแล้ว" ตัดสต็อกจริง และให้คะแนนสะสมแก่ลูกค้า — ย้อนกลับไม่ได้',
      confirmText: 'อนุมัติ',
    });
    if (ok) act(approve, () => api.post(endpoint('/approve'), {}), 'อนุมัติการชำระเงินแล้ว');
  });
  return h('div', { class: 'adm-action adm-slip' },
    h('h3', { class: 'adm-action__title' }, 'ตรวจหลักฐานการโอน'),
    h('div', { class: 'adm-slip__body' },
      h('a', { class: 'adm-slip__img', href: p.slipUrl, target: '_blank', rel: 'noopener', 'aria-label': 'เปิดภาพหลักฐานการโอนขนาดเต็มในแท็บใหม่' },
        h('img', { src: p.slipUrl, alt: `หลักฐานการโอนของคำสั่งซื้อ ${d.orderNumber}`, loading: 'lazy' })),
      h('dl', { class: 'adm-kv' }, kv([
        ['ยอดที่ต้องได้รับ', h('strong', {}, money(p.amount))],
        ['ช่องทาง', PAYMENT_METHOD[p.method] || p.method],
        ['เวลาที่ลูกค้าแจ้งโอน', thaiDateTime(p.transferredAt)],
        ['เลขอ้างอิง', p.transferReference || '–'],
        ['ส่งหลักฐานเมื่อ', thaiDateTime(p.createdAt)],
      ])),
      h('div', { class: 'adm-action__row' }, approve)),
    formBlock({
      title: null,
      intro: 'ไม่ผ่าน? ระบุเหตุผลให้ลูกค้าเห็น ลูกค้าจะแนบหลักฐานใหม่ได้ (ขยายเวลาชำระให้อย่างน้อย 24 ชั่วโมง)',
      fields: [field({ id: 'od-reject', name: 'reason', label: 'เหตุผลที่ปฏิเสธ', textarea: true, minlength: 3, maxlength: 200 })],
      submitText: 'ปฏิเสธหลักฐาน',
      danger: true,
      onSubmit: (v, btn, form) => act(btn, () => api.post(endpoint('/reject'), { reason: v.reason }), 'ปฏิเสธหลักฐานแล้ว ลูกค้าแนบใหม่ได้', form),
    }));
}

function statusActions(d) {
  const out = [];
  for (const to of d.allowed.next) {
    if (to === 'shipped') {
      out.push(formBlock({
        title: 'บันทึกการจัดส่ง',
        fields: [
          field({ id: 'od-carrier', name: 'carrier', label: 'บริษัทขนส่ง', maxlength: 50, list: 'od-carriers' }),
          h('datalist', { id: 'od-carriers' }, CARRIERS.map((c) => h('option', { value: c }))),
          field({ id: 'od-track', name: 'trackingNumber', label: 'เลขพัสดุ', maxlength: 60, hint: 'ตัวอักษรอังกฤษ ตัวเลข และขีดเท่านั้น' }),
        ],
        submitText: 'บันทึก — จัดส่งแล้ว',
        onSubmit: (v, btn, form) => act(btn, () => api.post(endpoint('/status'), { to, carrier: v.carrier, trackingNumber: v.trackingNumber }), 'บันทึกการจัดส่งแล้ว', form),
      }));
      continue;
    }
    const text = {
      processing: 'เริ่มจัดเตรียมสินค้า',
      delivered: 'ลูกค้าได้รับสินค้าแล้ว',
      completed: d.status === 'processing' ? 'ลูกค้ารับสินค้าที่ร้านแล้ว (ปิดคำสั่งซื้อ)' : 'ปิดคำสั่งซื้อ (สำเร็จ)',
    }[to];
    const btn = h('button', { class: ['ed-btn', 'ed-btn--sm', to === 'completed' && d.status === 'processing' ? 'ed-btn--line' : null], type: 'button' }, text);
    btn.addEventListener('click', async () => {
      const ok = await confirmModal({ title: `${text}?`, message: `สถานะจะเปลี่ยนจาก "${ORDER_STATUS[d.status]}" เป็น "${ORDER_STATUS[to]}" — ย้อนกลับไม่ได้`, confirmText: 'ยืนยัน' });
      if (ok) act(btn, () => api.post(endpoint('/status'), { to }), `เปลี่ยนเป็น "${ORDER_STATUS[to]}" แล้ว`);
    });
    out.push(h('div', { class: 'adm-action adm-action__row' }, btn));
  }
  return out;
}

function cancelAction() {
  const block = formBlock({
    title: null,
    intro: 'คืนสต็อกที่กันไว้ คืนสิทธิ์รหัสส่วนลด/สิทธิ์วันเกิดให้ลูกค้า — ย้อนกลับไม่ได้',
    fields: [field({ id: 'od-cancel', name: 'reason', label: 'เหตุผลที่ยกเลิก (ลูกค้าเห็น)', textarea: true, minlength: 3, maxlength: 200 })],
    submitText: 'ยกเลิกคำสั่งซื้อ',
    danger: true,
    onSubmit: async (v, btn, form) => {
      const ok = await confirmModal({ title: `ยกเลิกคำสั่งซื้อ ${state.orderNumber}?`, message: v.reason, confirmText: 'ยกเลิกคำสั่งซื้อ', cancelText: 'ไม่ยกเลิก', danger: true });
      if (ok) act(btn, () => api.post(endpoint('/cancel'), { reason: v.reason }), 'ยกเลิกคำสั่งซื้อแล้ว', form);
    },
  });
  return h('details', { class: 'adm-danger-zone' }, h('summary', {}, 'ยกเลิกคำสั่งซื้อ…'), block);
}

/** 11.2 ยกเลิก + คืนเงินคำสั่งซื้อที่ชำระแล้ว (ร้านโอนเงินคืนเองนอกระบบ ระบบบันทึกผล) */
function refundAction(d) {
  const fields = [field({ id: 'od-refund', name: 'reason', label: 'เหตุผลที่คืนเงิน (ลูกค้าเห็น)', textarea: true, minlength: 3, maxlength: 200 })];
  if (d.allowed.restockChoice) {
    fields.push(h('div', { class: 'ed-field' },
      h('label', { class: 'ed-check', for: 'od-restock' },
        h('input', { type: 'checkbox', id: 'od-restock', name: 'restock' }),
        h('span', {}, 'ได้รับสินค้าคืนแล้ว — คืนเข้าสต็อกเพื่อขายต่อ'))));
  }
  const block = formBlock({
    title: null,
    intro: [
      `บันทึกว่าร้านคืนเงิน ${money(d.totals.total)} ให้ลูกค้า (โอนคืนเองตามช่องทางที่ตกลง — ระบบไม่ได้โอนเงิน)`,
      d.allowed.restockChoice ? 'สินค้าส่งออกไปแล้ว: เลือกได้ว่ารับคืนเข้าสต็อกหรือไม่' : 'สินค้ายังอยู่ที่ร้าน: คืนเข้าสต็อกอัตโนมัติ',
      'หักคะแนนที่ลูกค้าได้จากคำสั่งซื้อนี้ (ไม่เกินคงเหลือ) · คืนสิทธิ์รหัสส่วนลด/สิทธิ์วันเกิด · ย้อนกลับไม่ได้',
    ].join(' · '),
    fields,
    submitText: 'คืนเงินและยกเลิกคำสั่งซื้อ',
    danger: true,
    onSubmit: async (v, btn, form) => {
      const ok = await confirmModal({
        title: `คืนเงินคำสั่งซื้อ ${state.orderNumber}?`,
        message: `${v.reason}${d.allowed.restockChoice ? (v.restock ? ' · รับสินค้าคืนเข้าสต็อก' : ' · ไม่คืนเข้าสต็อก') : ''}`,
        confirmText: 'บันทึกการคืนเงิน', cancelText: 'ไม่ทำ', danger: true,
      });
      if (!ok) return;
      act(btn, () => api.post(endpoint('/refund'), { reason: v.reason, restock: v.restock === true }), 'บันทึกการคืนเงินแล้ว', form);
    },
  });
  return h('details', { class: 'adm-danger-zone' }, h('summary', {}, 'คืนเงิน / ยกเลิกหลังชำระ…'), block);
}

function drawActions(d) {
  const blocks = [];
  if (d.allowed.approve) blocks.push(slipReview(d));
  else if (d.status === 'pending_payment') {
    blocks.push(h('p', { class: 'adm-action' }, d.paymentStatus === 'rejected'
      ? `หลักฐานไม่ผ่าน รอลูกค้าแนบใหม่ภายใน ${thaiDateTime(d.paymentDueAt)} (ระบบยกเลิกอัตโนมัติเมื่อเลยเวลา)`
      : `รอลูกค้าชำระเงินภายใน ${thaiDateTime(d.paymentDueAt)} (ระบบยกเลิกอัตโนมัติเมื่อเลยเวลา)`));
  }
  blocks.push(...statusActions(d));
  if (d.allowed.cancel) blocks.push(cancelAction());
  if (!blocks.length) {
    blocks.push(h('p', { class: 'adm-action adm-muted' }, ['completed', 'cancelled', 'refunded'].includes(d.status)
      ? `ไม่มีงานค้าง — คำสั่งซื้อนี้${ORDER_STATUS[d.status]}`
      : 'ไม่มีงานค้าง'));
  }
  if (d.allowed.refund) blocks.push(refundAction(d));
  render(qs('[data-od-actions]'), blocks);
}

function draw() {
  const d = state;
  document.title = `${d.orderNumber} — Dexsin Admin`;
  qs('[data-od-title]').textContent = d.orderNumber;
  qs('[data-od-meta]').textContent = `สั่งเมื่อ ${thaiDateTime(d.placedAt)}${d.channel === 'store_pickup' ? ` · รับที่ร้าน (จากการจอง ${d.bookingNumber || ''})` : ''}`;
  render(qs('[data-od-status]'), orderBadge(d.status, d.paymentStatus),
    d.cancelReason ? h('span', { class: 'adm-muted' }, ` · ${d.cancelReason}`) : null);
  drawActions(d);

  render(qs('[data-od-items]'), d.items.map((i) => h('tr', {},
    h('td', {}, h('a', { class: 'ed-link', href: `/product?${new URLSearchParams({ slug: i.slug })}`, target: '_blank', rel: 'noopener' }, i.productName),
      h('br'), h('small', { class: 'adm-muted' }, `${i.brandName} · ${i.colorName} · ${i.sizeLabel}`)),
    h('td', { class: 'adm-muted' }, i.sku, h('br'), h('small', {}, `พร้อมขายตอนนี้ ${formatNumber(i.available)}`)),
    h('td', { class: 'is-num' }, money(i.unitPrice)),
    h('td', { class: 'is-num' }, formatNumber(i.quantity)),
    h('td', { class: 'is-num' }, money(i.lineTotal)))));
  const t = d.totals;
  render(qs('[data-od-totals]'), kv([
    ['ยอดสินค้า', money(t.subtotal)],
    t.promotionDiscount ? [`ส่วนลด ${t.promotionCode || ''}`.trim(), `−${money(t.promotionDiscount)}`] : null,
    t.birthdayDiscount ? ['ส่วนลดวันเกิด', `−${money(t.birthdayDiscount)}`] : null,
    ['ค่าจัดส่ง', t.shippingFee ? money(t.shippingFee) : 'ฟรี'],
    ['ยอดสุทธิ', money(t.total)],
    t.pointsEarned ? ['คะแนนที่ลูกค้าได้', `${formatNumber(t.pointsEarned)} คะแนน`] : null,
  ]));
  for (const row of qs('[data-od-totals]').children) if (row.firstChild.textContent === 'ยอดสุทธิ') row.classList.add('is-total');

  render(qs('[data-od-payments]'), d.payments.length ? d.payments.map((p) => h('tr', {},
    h('td', {}, PAYMENT_METHOD[p.method] || p.method, p.isDemo ? h('small', { class: 'ed-tag' }, ' จำลอง') : null, h('br'), h('small', { class: 'adm-muted' }, money(p.amount))),
    h('td', {}, PAY_STATUS[p.status] || p.status, p.rejectReason ? [h('br'), h('small', { class: 'adm-danger' }, p.rejectReason)] : null),
    h('td', {}, p.hasSlip ? h('a', { class: 'ed-link', href: p.slipUrl, target: '_blank', rel: 'noopener' }, 'ดูสลิป') : '–',
      p.transferredAt ? [h('br'), h('small', { class: 'adm-muted' }, `โอน ${thaiDateTime(p.transferredAt)}${p.transferReference ? ` · ${p.transferReference}` : ''}`)] : null),
    h('td', {}, p.reviewer || '–', p.reviewedAt ? [h('br'), h('small', { class: 'adm-muted' }, thaiDateTime(p.reviewedAt))] : null)))
    : h('tr', {}, h('td', { colspan: 4, class: 'adm-empty' }, 'ไม่มีข้อมูลการชำระเงิน')));

  const c = d.customer;
  render(qs('[data-od-customer]'), h('dl', {}, kv([
    ['ชื่อ', c ? c.name : '–'],
    ['อีเมล', c ? h('a', { class: 'ed-link', href: `mailto:${c.email}` }, c.email) : '–'],
    ['โทร', c && c.phone ? h('a', { class: 'ed-link', href: `tel:${c.phone}` }, c.phone) : '–'],
    c && c.status === 'suspended' ? ['สถานะบัญชี', h('span', { class: 'adm-danger' }, 'ถูกระงับ')] : null,
  ])));
  const s = d.shipping;
  render(qs('[data-od-shipping]'), h('dl', {}, kv([
    ['ผู้รับ', s.recipientName ? `${s.recipientName} · ${s.phone}` : (d.channel === 'store_pickup' ? 'รับที่ร้าน' : '–')],
    s.address ? ['ที่อยู่', `${s.address} ${s.province || ''} ${s.postalCode || ''}`.trim()] : null,
    s.trackingNumber ? ['ขนส่ง', `${s.carrier} · ${s.trackingNumber}`] : null,
    d.customerNote ? ['หมายเหตุจากลูกค้า', d.customerNote] : null,
  ])));
  qs('[data-od-note-form]').elements.adminNote.value = d.adminNote || '';

  render(qs('[data-od-timeline]'), d.timeline.map((x) => h('li', {},
    h('span', {}, ORDER_STATUS[x.to] || x.to, x.note ? ` — ${x.note}` : ''),
    h('time', {}, `${thaiDateTime(x.at)} · ${x.by}`))));

  qs('[data-od-body]').hidden = false;
}

async function load() {
  const err = qs('[data-od-error]');
  err.hidden = true;
  try {
    const { data } = await api.get(endpoint());
    state = data;
    draw();
  } catch (error) {
    if (handleApiError(error)) return;
    qs('[data-od-title]').textContent = orderNumber || 'ไม่พบคำสั่งซื้อ';
    const notFound = error instanceof ApiError && [404, 422].includes(error.status);
    render(err, notFound
      ? ['ไม่พบคำสั่งซื้อนี้ — ', h('a', { class: 'ed-link', href: '/admin/orders' }, 'กลับไปหน้ารายการ')]
      : [`โหลดไม่สำเร็จ: ${error.message} `, h('button', { class: 'ed-link', type: 'button', on: { click: load } }, 'ลองใหม่')]);
    err.hidden = false;
  }
}

if (await initAdmin('order')) {
  const noteForm = qs('[data-od-note-form]');
  enableLiveValidation(noteForm);
  noteForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validateForm(noteForm)) return;
    const btn = qs('button[type="submit"]', noteForm);
    act(btn, () => api.patch(endpoint('/note'), { adminNote: noteForm.elements.adminNote.value.trim() || null }), 'บันทึกหมายเหตุแล้ว', noteForm);
  });
  // กลับไปหน้ารายการพร้อมตัวกรองเดิม (เฉพาะ referrer จากเว็บเดียวกัน)
  try {
    const ref = new URL(document.referrer);
    if (ref.origin === window.location.origin && ref.pathname === '/admin/orders') qs('[data-od-back]').href = `${ref.pathname}${ref.search}`;
  } catch { /* ไม่มี referrer */ }
  load();
}
