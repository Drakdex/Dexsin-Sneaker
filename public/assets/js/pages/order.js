/**
 * public/assets/js/pages/order.js — รายละเอียดคำสั่งซื้อและการชำระเงิน /order?no=DX… (Phase 7)
 *   GET  /api/v1/orders/:no
 *   POST /api/v1/orders/:no/pay-demo   บัตรจำลอง (เฉพาะร้านที่เปิดโหมดทดลอง — ไม่มีการตัดเงินจริง)
 *   POST /api/v1/orders/:no/slip       แนบหลักฐานการโอน (multipart: slip, transferredAt, transferReference)
 *   POST /api/v1/orders/:no/cancel     ยกเลิกระหว่างรอชำระ (ก่อนแนบหลักฐาน)
 *   GET  /api/v1/orders/:no/promptpay-qr  รูป QR พร้อมเพย์ (SVG) ใส่ยอดของคำสั่งซื้อแล้ว
 */

import { api, ApiError } from '../core/api.js';
import { h, qs, render } from '../core/dom.js';
import { initEditorial } from '../core/editorial-motion.js';
import { initSite } from '../core/site.js';
import { toast, toastError, setBusy, confirmModal } from '../core/ui.js';
import { errorState, productUrl } from '../core/catalog-ui.js';
import {
  requireMember, lineThumb, money, thaiDateTime, ORDER_STATUS, PAYMENT_STATUS, PAYMENT_METHOD,
} from '../core/commerce.js';

initSite();
initEditorial();

// เลขที่ระบบสร้าง + เลขข้อมูลตัวอย่าง (DX-DEMO-0001) — ต้องตรงกับ server/validators/commerce.js
const ORDER_RE = /^(?:DX\d{6}[A-Z0-9]{5}|DX-DEMO-\d{4})$/;
const MAX_SLIP_BYTES = 5 * 1024 * 1024;
const SLIP_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const main = qs('[data-order-page]');
const params = new URLSearchParams(window.location.search);
const orderNumber = (params.get('no') || '').trim().toUpperCase();
let order = null;
let countdown = null;
let previewUrl = null;

function flash(text) {
  const el = qs('[data-flash]');
  el.textContent = text;
  el.hidden = !text;
}

function notFound(message) {
  qs('[data-order-no]').textContent = 'ไม่พบคำสั่งซื้อ';
  render(qs('[data-order-status]'));
  qs('[data-order-body]').hidden = false;
  render(qs('[data-order-body]'), h('div', { class: 'ed-empty' },
    h('p', {}, message),
    h('a', { class: 'ed-btn', href: '/account#orders' }, 'ดูคำสั่งซื้อทั้งหมด')));
}

// ---------------------------------------------------------------- เวลาที่เหลือ
function remainingText(iso) {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return null;
  const totalMin = Math.floor(ms / 60000);
  const hrs = Math.floor(totalMin / 60);
  const min = totalMin % 60;
  return hrs > 0 ? `อีก ${hrs} ชม. ${min} นาที` : `อีก ${min} นาที`;
}

function startCountdown(el) {
  clearInterval(countdown);
  const tick = () => {
    const left = remainingText(order.paymentDueAt);
    if (!left) { clearInterval(countdown); load(); return; }
    el.textContent = left;
  };
  tick();
  countdown = setInterval(tick, 30000);
}

// ---------------------------------------------------------------- ช่องชำระเงิน
function demoNotice() {
  return h('p', { class: 'ed-note', role: 'note' }, 'ร้านเปิดโหมดทดลอง: ข้อมูลบัญชีด้านล่างเป็นตัวอย่าง ห้ามโอนเงินจริง');
}

/**
 * QR พร้อมเพย์
 *   generated — ระบบสร้างจากเบอร์ร้าน ใส่ยอดของคำสั่งซื้อให้แล้ว
 *   image     — รูป QR ที่ร้านอัปโหลดเอง: QR แบบนี้ใส่ยอดไม่ได้ ลูกค้าต้องพิมพ์ยอดเอง → เน้นยอดให้เห็นชัด + ปุ่มคัดลอกยอด
 */
function promptpayBlock(option) {
  const qr = order.promptpayQr;
  const idRow = option.promptpayId ? h('ul', { class: 'cx-banks' }, h('li', {},
    h('span', {}, h('span', { class: 'cx-line__brand' }, 'พร้อมเพย์'), h('br'), h('span', { class: 'cx-banks__no' }, option.promptpayId)),
    h('span', { class: 'cx-line__total' }, money(order.total)))) : null;
  if (!qr) return idRow || h('p', { class: 'ed-note' }, 'ร้านยังไม่ได้ตั้งค่าพร้อมเพย์ กรุณาติดต่อร้านก่อนโอนเงิน');
  const fixed = qr.fixedAmount === true;
  const img = h('img', {
    class: 'cx-ppqr__img', src: qr.url, width: 220, height: 220,
    alt: fixed ? `QR พร้อมเพย์ สำหรับชำระ ${money(qr.amount)} คำสั่งซื้อ ${order.orderNumber}` : 'QR รับเงินของร้าน (กรอกยอดเองในแอปธนาคาร)',
  });
  const failed = h('p', { class: 'ed-note', hidden: true, role: 'alert' },
    option.promptpayId ? 'โหลด QR ไม่สำเร็จ — โอนผ่านพร้อมเพย์ด้วยหมายเลขด้านล่างได้ หรือรีเฟรชหน้านี้' : 'โหลด QR ไม่สำเร็จ — กรุณารีเฟรชหน้านี้ หรือติดต่อร้าน');
  img.addEventListener('error', () => { img.hidden = true; failed.hidden = false; });
  const plain = String(qr.amount.toFixed(2)).replace(/\.00$/, '');
  const copy = h('button', {
    class: 'ed-link', type: 'button', 'aria-label': `คัดลอกยอด ${plain} บาท`,
    on: { click: async () => { try { await navigator.clipboard.writeText(plain); toast({ type: 'success', title: `คัดลอกยอด ${plain} แล้ว` }); } catch { toast({ type: 'warning', title: 'คัดลอกไม่สำเร็จ', message: `กรุณาพิมพ์ยอด ${plain} เอง` }); } } },
  }, 'คัดลอกยอด');
  return h('div', { class: 'cx-ppqr' },
    h('figure', { class: 'cx-ppqr__card' },
      h('p', { class: 'cx-ppqr__brand' }, fixed ? 'Thai QR Payment · พร้อมเพย์' : 'QR รับเงินของร้าน'),
      img, failed,
      h('figcaption', { class: 'cx-ppqr__amount' }, fixed ? money(qr.amount) : `กรอกยอด ${money(qr.amount)}`)),
    h('div', { class: 'cx-ppqr__info' },
      fixed ? null : h('p', { class: 'cx-ppqr__must', role: 'note' }, `QR นี้ไม่มียอดเงิน — พิมพ์ยอด ${money(qr.amount)} ให้ตรงทุกบาทในแอปธนาคาร `, copy),
      h('ol', { class: 'cx-ppqr__steps' },
        h('li', {}, 'เปิดแอปธนาคาร → สแกน QR (หรือบันทึกรูปแล้วเลือกจากอัลบั้ม)'),
        fixed
          ? h('li', {}, `ตรวจชื่อผู้รับและยอด ${money(qr.amount)} — ระบบใส่ยอดให้แล้ว ไม่ต้องพิมพ์เอง`)
          : h('li', {}, `พิมพ์ยอด ${money(qr.amount)} แล้วตรวจชื่อผู้รับก่อนยืนยัน`),
        h('li', {}, 'โอนแล้ว แนบสลิปด้านล่าง ร้านจะตรวจและยืนยัน')),
      fixed
        ? h('a', { class: 'ed-link', href: `${qr.url}?format=png`, download: `promptpay-${order.orderNumber}.png` }, 'บันทึกรูป QR')
        : h('a', { class: 'ed-link', href: qr.url, download: `qr-shop.${(qr.url.split('.').pop() || 'png').toLowerCase()}` }, 'บันทึกรูป QR'),
      idRow));
}

function bankBlock(option) {
  if (order.payment.method === 'promptpay') return promptpayBlock(option);
  if (!option.accounts || option.accounts.length === 0) {
    return h('p', { class: 'ed-note' }, 'ร้านยังไม่ได้ตั้งค่าบัญชีรับโอน กรุณาติดต่อร้านก่อนโอนเงิน');
  }
  return h('ul', { class: 'cx-banks' }, option.accounts.map((b) => h('li', {},
    h('span', {},
      h('span', { class: 'cx-line__brand' }, `${b.bank}${b.account_name ? ` · ${b.account_name}` : ''}`), h('br'),
      h('span', { class: 'cx-banks__no' }, b.account_no)),
    h('button', {
      class: 'ed-link', type: 'button', 'aria-label': `คัดลอกเลขบัญชี ${b.account_no}`,
      on: {
        click: async () => {
          try { await navigator.clipboard.writeText(b.account_no.replace(/[^0-9]/g, '')); toast({ type: 'success', title: 'คัดลอกเลขบัญชีแล้ว' }); } catch { toast({ type: 'warning', title: 'คัดลอกไม่สำเร็จ', message: 'กรุณาคัดลอกเลขบัญชีเอง' }); }
        },
      },
    }, 'คัดลอก'))));
}

function localNow() {
  const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}

function slipForm() {
  const form = h('form', { class: 'acct__form', novalidate: true },
    h('div', { class: 'cx-file' },
      h('label', { class: 'ed-label', for: 'slip-file' }, 'หลักฐานการโอน (JPG, PNG หรือ WebP ไม่เกิน 5 MB)'),
      h('input', { id: 'slip-file', type: 'file', name: 'slip', accept: SLIP_TYPES.join(','), required: true, 'aria-describedby': 'slip-file-error' }),
      h('img', { class: 'cx-file__preview', alt: 'ตัวอย่างหลักฐานที่เลือก', hidden: true, 'data-slip-preview': true }),
      h('p', { class: 'ed-error', id: 'slip-file-error' })),
    h('div', { class: 'acct__pair' },
      h('div', { class: 'ed-field' },
        h('label', { class: 'ed-label', for: 'slip-at' }, 'วันเวลาที่โอน'),
        h('input', { class: 'ed-input', id: 'slip-at', type: 'datetime-local', name: 'transferredAt', required: true, value: localNow(), max: localNow(), 'aria-describedby': 'slip-at-error' }),
        h('span', { class: 'ed-field__line', 'aria-hidden': 'true' }),
        h('p', { class: 'ed-error', id: 'slip-at-error' })),
      h('div', { class: 'ed-field' },
        h('label', { class: 'ed-label', for: 'slip-ref' }, 'เลขอ้างอิง (ไม่บังคับ)'),
        h('input', { class: 'ed-input', id: 'slip-ref', type: 'text', name: 'transferReference', maxlength: '100', autocomplete: 'off', 'aria-describedby': 'slip-ref-error' }),
        h('span', { class: 'ed-field__line', 'aria-hidden': 'true' }),
        h('p', { class: 'ed-error', id: 'slip-ref-error' }))),
    h('button', { class: 'ed-btn ed-btn--sm', type: 'submit' }, 'ส่งหลักฐานการโอน'));

  const fileInput = form.elements.namedItem('slip');
  const error = (id, msg, input) => {
    form.querySelector(`#${id}`).textContent = msg || '';
    if (input) { if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); }
  };
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    const preview = form.querySelector('[data-slip-preview]');
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    preview.hidden = true;
    error('slip-file-error', '', fileInput);
    if (!file) return;
    if (!SLIP_TYPES.includes(file.type)) { error('slip-file-error', 'รองรับเฉพาะไฟล์ JPG, PNG หรือ WebP', fileInput); return; }
    if (file.size > MAX_SLIP_BYTES) { error('slip-file-error', 'ไฟล์ใหญ่เกิน 5 MB', fileInput); return; }
    previewUrl = URL.createObjectURL(file);
    preview.src = previewUrl;
    preview.hidden = false;
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = fileInput.files[0];
    const at = form.elements.namedItem('transferredAt');
    const ref = form.elements.namedItem('transferReference');
    let bad = null;
    error('slip-file-error', '', fileInput);
    error('slip-at-error', '', at);
    error('slip-ref-error', '', ref);
    if (!file) { error('slip-file-error', 'กรุณาเลือกไฟล์หลักฐานการโอน', fileInput); bad = bad || fileInput; }
    else if (!SLIP_TYPES.includes(file.type) || file.size > MAX_SLIP_BYTES) { error('slip-file-error', 'ไฟล์ต้องเป็น JPG, PNG หรือ WebP ไม่เกิน 5 MB', fileInput); bad = bad || fileInput; }
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at.value)) { error('slip-at-error', 'กรุณาระบุวันเวลาที่โอน', at); bad = bad || at; }
    if (ref.value.trim().length > 100) { error('slip-ref-error', 'ต้องไม่เกิน 100 ตัวอักษร', ref); bad = bad || ref; }
    if (bad) { bad.focus(); return; }

    const body = new FormData();
    body.append('slip', file);
    body.append('transferredAt', at.value.replace('T', ' '));
    if (ref.value.trim()) body.append('transferReference', ref.value.trim());
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true);
    try {
      const { data } = await api.post(`/api/v1/orders/${encodeURIComponent(order.orderNumber)}/slip`, body, { timeoutMs: 60000 });
      toast({ type: 'success', title: 'ส่งหลักฐานแล้ว', message: 'ร้านจะตรวจสอบและยืนยันการชำระเงิน' });
      renderOrder(data.order);
    } catch (err) {
      setBusy(button, false);
      const fields = err instanceof ApiError ? err.fieldErrors() : {};
      if (fields.transferredAt) error('slip-at-error', fields.transferredAt, at);
      if (fields.transferReference) error('slip-ref-error', fields.transferReference, ref);
      if (!fields.transferredAt && !fields.transferReference) toastError(err, 'ส่งหลักฐานไม่สำเร็จ');
    }
  });
  return form;
}

function renderPay() {
  const box = qs('[data-pay]');
  clearInterval(countdown);
  if (order.status !== 'pending_payment' || !order.payment) { box.hidden = true; render(box); return; }
  box.hidden = false;
  const option = order.payment.option || {};
  const left = h('strong', {});
  const head = [
    h('h2', { class: 'cx-step__title', id: 'pay-title' }, PAYMENT_METHOD[order.payment.method] || 'ชำระเงิน'),
    h('p', { class: 'cx-pay__due' }, 'ชำระ ', money(order.total), ' ภายใน ', thaiDateTime(order.paymentDueAt), ' · ', left),
  ];

  if (order.paymentStatus === 'pending_review') {
    render(box, head[0],
      h('p', { class: 'cx-pay__due' }, 'ได้รับหลักฐานการโอนแล้ว'),
      h('p', { class: 'cx-hint' }, 'ร้านจะตรวจสอบและยืนยันการชำระเงิน เมื่อยืนยันแล้วสถานะจะเปลี่ยนเป็น "ชำระเงินแล้ว" และคุณจะได้รับคะแนนสะสม'));
    return;
  }

  if (order.canPayDemo) {
    const pay = h('button', { class: 'ed-btn', type: 'button' }, `ชำระเงิน ${money(order.total)} (จำลอง)`);
    pay.addEventListener('click', async () => {
      const ok = await confirmModal({
        title: 'ยืนยันการชำระเงินแบบจำลอง',
        message: 'นี่คือระบบทดลอง ไม่มีการตัดเงินจริงและไม่ต้องกรอกเลขบัตร ระบบจะบันทึกว่าคำสั่งซื้อนี้ชำระแล้ว',
        confirmText: 'ชำระเงิน (จำลอง)',
      });
      if (!ok) return;
      setBusy(pay, true);
      try {
        const { data } = await api.post(`/api/v1/orders/${encodeURIComponent(order.orderNumber)}/pay-demo`, {});
        toast({ type: 'success', title: 'ชำระเงินแล้ว', message: data.order.pointsEarned ? `ได้รับ ${data.order.pointsEarned} คะแนนสะสม` : undefined });
        renderOrder(data.order);
      } catch (err) {
        setBusy(pay, false);
        toastError(err, 'ชำระเงินไม่สำเร็จ');
        if (err instanceof ApiError && err.status === 409) load();
      }
    });
    render(box, head, h('p', { class: 'ed-note', role: 'note' }, 'ระบบชำระเงินจำลองสำหรับทดสอบ — ไม่ได้เชื่อมต่อ Payment Gateway จริง'), pay);
    startCountdown(left);
    return;
  }

  if (order.canSubmitSlip) {
    render(box, head,
      option.demoMode ? demoNotice() : null,
      order.paymentStatus === 'rejected'
        ? h('p', { class: 'ed-note', role: 'alert' }, `หลักฐานก่อนหน้าไม่ผ่าน: ${order.payment.rejectReason || 'กรุณาแนบใหม่'}`) : null,
      bankBlock(option),
      slipForm());
    startCountdown(left);
    return;
  }
  box.hidden = true;
  render(box);
}

// ---------------------------------------------------------------- render
function renderOrder(o) {
  order = o;
  document.title = `คำสั่งซื้อ ${o.orderNumber} — Dexsin Sneaker`;
  qs('[data-order-no]').textContent = o.orderNumber;
  const status = qs('[data-order-status]');
  status.dataset.state = o.status;
  status.textContent = o.status === 'pending_payment' && o.paymentStatus !== 'unpaid'
    ? `${ORDER_STATUS[o.status]} · ${PAYMENT_STATUS[o.paymentStatus]}`
    : ORDER_STATUS[o.status] || o.status;
  qs('[data-order-body]').hidden = false;

  renderPay();
  render(qs('[data-lines]'), o.items.map((i) => h('li', { class: 'cx-line cx-line--compact' },
    lineThumb(i),
    h('div', { class: 'cx-line__info' },
      h('span', { class: 'cx-line__brand' }, i.brandName),
      i.slug ? h('a', { class: 'cx-line__name', href: productUrl(i.slug) }, i.productName) : h('span', { class: 'cx-line__name' }, i.productName),
      h('span', { class: 'cx-line__meta' }, `${i.colorName} · ${i.sizeLabel} · ${i.quantity} คู่ × ${money(i.unitPrice)}`),
      h('span', { class: 'cx-line__unit' }, `SKU ${i.sku}`)),
    h('span', { class: 'cx-line__total' }, money(i.lineTotal)))));

  const s = o.shipping;
  // คำสั่งซื้อจากการจองลองที่ร้าน (Phase 8.3) ไม่มีที่อยู่จัดส่ง
  if (!s.recipientName) render(qs('[data-ship-to]'), 'รับสินค้าที่ร้าน (จากการจองลองที่ร้าน)');
  else {
    render(qs('[data-ship-to]'), s.recipientName, h('br'), s.address, h('br'), `${s.province} ${s.postalCode}`, h('br'), `โทร ${s.phone}`,
      s.trackingNumber ? [h('br'), `เลขพัสดุ ${s.carrier || ''} ${s.trackingNumber}`] : null);
  }
  render(qs('[data-timeline]'), o.timeline.map((t) => h('li', {},
    h('span', {}, t.note || ORDER_STATUS[t.status] || t.status),
    h('time', { datetime: t.at }, thaiDateTime(t.at)))));

  render(qs('[data-sum]'),
    h('div', {}, h('dt', {}, 'สินค้า'), h('dd', {}, money(o.subtotal))),
    o.promotionDiscount > 0 ? h('div', { class: 'is-discount' }, h('dt', {}, `รหัส ${o.promotionCode}`), h('dd', {}, `−${money(o.promotionDiscount)}`)) : null,
    o.birthdayDiscount > 0 ? h('div', { class: 'is-discount' }, h('dt', {}, 'สิทธิ์วันเกิด'), h('dd', {}, `−${money(o.birthdayDiscount)}`)) : null,
    h('div', {}, h('dt', {}, 'ค่าจัดส่ง'), h('dd', {}, o.shippingFee === 0 ? 'ฟรี' : money(o.shippingFee))),
    h('div', { class: 'is-total' }, h('dt', {}, 'ยอดสุทธิ'), h('dd', {}, money(o.total))),
    o.pointsEarned > 0 ? h('div', {}, h('dt', {}, 'คะแนนที่ได้รับ'), h('dd', {}, `+${o.pointsEarned}`)) : null,
    o.payment ? h('div', {}, h('dt', {}, 'ช่องทาง'), h('dd', {}, PAYMENT_METHOD[o.payment.method])) : null);

  const actions = qs('[data-order-actions]');
  render(actions);
  if (o.canCancel) {
    const cancel = h('button', { class: 'ed-btn ed-btn--line ed-btn--sm', type: 'button' }, 'ยกเลิกคำสั่งซื้อ');
    cancel.addEventListener('click', async () => {
      const ok = await confirmModal({ title: 'ยกเลิกคำสั่งซื้อนี้?', message: 'สินค้าที่กันไว้จะถูกปล่อยคืน รหัสส่วนลดและสิทธิ์วันเกิดที่ใช้จะได้คืน', confirmText: 'ยกเลิกคำสั่งซื้อ', cancelText: 'ไม่ยกเลิก', danger: true });
      if (!ok) return;
      setBusy(cancel, true);
      try {
        const { data } = await api.post(`/api/v1/orders/${encodeURIComponent(o.orderNumber)}/cancel`, {});
        toast({ type: 'success', title: 'ยกเลิกคำสั่งซื้อแล้ว' });
        renderOrder(data.order);
      } catch (err) {
        setBusy(cancel, false);
        toastError(err, 'ยกเลิกไม่สำเร็จ');
        load();
      }
    });
    actions.append(cancel);
  }
  if (o.status === 'cancelled' && o.cancelReason) flash(`คำสั่งซื้อถูกยกเลิก: ${o.cancelReason}`);
}

async function load() {
  main.setAttribute('aria-busy', 'true');
  try {
    const { data } = await api.get(`/api/v1/orders/${encodeURIComponent(orderNumber)}`);
    renderOrder(data.order);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 422)) notFound('ไม่พบคำสั่งซื้อนี้ในบัญชีของคุณ');
    else {
      qs('[data-order-body]').hidden = false;
      render(qs('[data-order-body]'), errorState(error, load));
    }
  } finally {
    main.removeAttribute('aria-busy');
  }
}

async function init() {
  if (!ORDER_RE.test(orderNumber)) { main.removeAttribute('aria-busy'); notFound('ลิงก์คำสั่งซื้อไม่ถูกต้อง'); return; }
  if (params.has('placed')) {
    flash('สั่งซื้อเรียบร้อย ร้านกันสินค้าไว้ให้แล้ว กรุณาชำระเงินภายในเวลาที่กำหนด');
    history.replaceState(null, '', `/order?no=${encodeURIComponent(orderNumber)}`);
  }
  await load();
}

requireMember().then((user) => { if (user) init(); });
