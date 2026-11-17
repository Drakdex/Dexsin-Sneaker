/**
 * public/assets/js/pages/checkout.js — ชำระเงิน /checkout (Phase 7)
 *   1) เลือกที่อยู่จัดส่ง (GET /api/v1/account/addresses)
 *   2) รหัสส่วนลด / สิทธิ์วันเกิด → คำนวณยอดใหม่ที่ server ทุกครั้ง (POST /api/v1/checkout/quote)
 *   3) เลือกช่องทางชำระเงินที่ร้านเปิด → POST /api/v1/checkout/orders → /order?no=…
 * ยอดเงินทั้งหมดคำนวณที่ server — หน้าเว็บแสดงผลอย่างเดียว
 */

import { api, ApiError } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { initEditorial } from '../core/editorial-motion.js';
import { initSite } from '../core/site.js';
import { toast, toastError, setBusy } from '../core/ui.js';
import { errorState } from '../core/catalog-ui.js';
import { requireMember, lineThumb, money, orderUrl, bumpCart } from '../core/commerce.js';

initSite();
initEditorial();

const main = qs('[data-checkout-page]');
const form = qs('[data-checkout-form]');
const state = { promoCode: null, useBirthday: false, quote: null, quoting: false };

// ---------------------------------------------------------------- error ราย field
function setError(field, message) {
  const el = qs(`[data-error-for="${field}"]`);
  if (el) el.textContent = message || '';
  const input = form.elements.namedItem(field);
  if (input && input.nodeType === 1) {
    if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  }
}
const clearErrors = () => ['addressId', 'promoCode', 'useBirthday', 'paymentMethod', 'note'].forEach((f) => setError(f, ''));

function showFieldErrors(error) {
  const fields = error instanceof ApiError ? error.fieldErrors() : {};
  let any = false;
  for (const [field, message] of Object.entries(fields)) {
    if (qs(`[data-error-for="${field}"]`)) { setError(field, message); any = true; }
  }
  return any;
}

// ---------------------------------------------------------------- ส่วนแสดงผล
function renderAddresses(addresses) {
  const box = qs('[data-addresses]');
  const legend = box.querySelector('legend');
  if (addresses.length === 0) {
    render(box, legend, h('p', { class: 'ed-note' }, 'ยังไม่มีที่อยู่จัดส่ง เพิ่มที่อยู่ในหน้าบัญชีก่อน แล้วกลับมาที่หน้านี้'));
    qs('[data-address-manage]').textContent = 'เพิ่มที่อยู่จัดส่ง';
    return;
  }
  const chosen = addresses.find((a) => a.isDefault) || addresses[0];
  render(box, legend, addresses.map((a) => h('label', { class: 'cx-option' },
    h('input', { type: 'radio', name: 'addressId', value: String(a.id), checked: a.id === chosen.id }),
    h('span', {},
      h('span', { class: 'cx-option__title' }, a.recipientName, a.label ? ` · ${a.label}` : ''),
      h('span', { class: 'cx-option__text' }, [a.line1, a.line2, a.subdistrict, a.district, a.province, a.postalCode].filter(Boolean).join(' ')),
      h('span', { class: 'cx-option__text' }, `โทร ${a.phone}`)))));
}

function renderPromo() {
  const box = qs('[data-promo-box]');
  const applied = qs('[data-promo-applied]');
  const q = state.quote;
  if (q && q.promotion) {
    box.hidden = true;
    applied.hidden = false;
    render(applied,
      h('span', {}, h('strong', {}, q.promotion.code), ` · ${q.promotion.name} · ลด ${money(q.promotion.discount)}`),
      h('button', { class: 'ed-link', type: 'button', on: { click: () => { state.promoCode = null; requote(); } } }, 'เอาออก'));
  } else {
    box.hidden = false;
    applied.hidden = true;
  }
}

function renderBirthday() {
  const box = qs('[data-birthday]');
  const b = state.quote && state.quote.birthday;
  if (!b || !b.privilege) { render(box); return; }
  if (!b.available) {
    render(box, h('p', { class: 'cx-hint' }, `สิทธิ์วันเกิด: ${b.reason}`));
    return;
  }
  const note = b.privilege.stackable ? '' : ' · ใช้ร่วมกับรหัสส่วนลดไม่ได้';
  render(box, h('label', { class: 'ed-check', title: b.privilege.name },
    h('input', {
      type: 'checkbox', name: 'useBirthday', checked: state.useBirthday,
      on: { change: (e) => { state.useBirthday = e.target.checked; requote(); } },
    }),
    h('span', {}, `ใช้สิทธิ์วันเกิด ลด ${money(b.discount)}${note}`)));
}

function renderPayments() {
  const box = qs('[data-payments]');
  const legend = box.querySelector('legend');
  const current = form.elements.namedItem('paymentMethod');
  const selected = current && current.value ? current.value : null;
  const options = state.quote.paymentOptions;
  const text = {
    bank_transfer: 'โอนเข้าบัญชีร้าน แล้วแนบหลักฐานในหน้าคำสั่งซื้อ',
    promptpay: 'สแกนจ่ายด้วยพร้อมเพย์ แล้วแนบหลักฐานในหน้าคำสั่งซื้อ',
    card_demo: 'ระบบจำลองสำหรับทดสอบ ไม่มีการตัดเงินจริงและไม่ต้องกรอกเลขบัตร',
  };
  render(box, legend, options.map((o, i) => h('label', { class: 'cx-option' },
    h('input', { type: 'radio', name: 'paymentMethod', value: o.method, checked: selected ? selected === o.method : i === 0 }),
    h('span', {},
      h('span', { class: 'cx-option__title' }, o.label),
      h('span', { class: 'cx-option__text' }, text[o.method] || '')))));
}

function renderSummary() {
  const q = state.quote;
  render(qs('[data-lines]'), q.items.map((l) => h('li', { class: 'cx-line cx-line--compact' },
    lineThumb(l),
    h('div', { class: 'cx-line__info' },
      h('span', { class: 'cx-line__name' }, l.name),
      h('span', { class: 'cx-line__meta' }, `${l.color.name} · ${l.size.label} · ${l.quantity} คู่`)),
    h('span', { class: 'cx-line__total' }, money(l.lineTotal)))));
  const count = q.items.reduce((n, l) => n + l.quantity, 0);
  render(qs('[data-sum]'),
    h('div', {}, h('dt', {}, `สินค้า ${formatNumber(count)} คู่`), h('dd', {}, money(q.subtotal))),
    q.promotionDiscount > 0 ? h('div', { class: 'is-discount' }, h('dt', {}, `รหัส ${q.promotion.code}`), h('dd', {}, `−${money(q.promotionDiscount)}`)) : null,
    q.birthdayDiscount > 0 ? h('div', { class: 'is-discount' }, h('dt', {}, 'สิทธิ์วันเกิด'), h('dd', {}, `−${money(q.birthdayDiscount)}`)) : null,
    h('div', {}, h('dt', {}, 'ค่าจัดส่ง'), h('dd', {}, q.shippingFee === 0 ? 'ฟรี' : money(q.shippingFee))),
    h('div', { class: 'is-total' }, h('dt', {}, 'ยอดชำระ'), h('dd', {}, money(q.total))));
  qs('[data-place-note]').textContent = `กดยืนยันแล้ว ร้านจะกันสินค้าไว้ให้ ${q.paymentWindowHours} ชั่วโมง หากไม่ชำระภายในเวลา คำสั่งซื้อจะถูกยกเลิกอัตโนมัติ`;
}

function renderAll() {
  renderPromo();
  renderBirthday();
  renderPayments();
  renderSummary();
}

function blocked(error) {
  const cartIssue = error instanceof ApiError && ['CART_EMPTY', 'CART_INVALID'].includes(error.code);
  render(form, h('div', { class: 'cx__main' }, cartIssue
    ? h('div', { class: 'ed-empty' },
      h('h2', { class: 'ed-title' }, error.code === 'CART_EMPTY' ? 'ตะกร้ายังว่าง' : 'ตะกร้ามีรายการที่ต้องแก้ไข'),
      h('p', {}, error.code === 'CART_EMPTY' ? 'เลือกสินค้าก่อนแล้วกลับมาชำระเงิน' : error.message),
      h('a', { class: 'ed-btn', href: error.code === 'CART_EMPTY' ? '/shop' : '/cart' }, error.code === 'CART_EMPTY' ? 'เลือกดูสินค้า' : 'กลับไปที่ตะกร้า'))
    : errorState(error, () => window.location.reload())));
}

// ---------------------------------------------------------------- คำนวณยอด
async function requote({ promoCode = state.promoCode } = {}) {
  if (state.quoting) return false;
  state.quoting = true;
  main.setAttribute('aria-busy', 'true');
  try {
    const { data } = await api.post('/api/v1/checkout/quote', { promoCode, useBirthday: state.useBirthday });
    state.quote = data;
    state.promoCode = data.promotion ? data.promotion.code : null;
    setError('promoCode', '');
    setError('useBirthday', '');
    renderAll();
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.status === 422 && showFieldErrors(error)) {
      if (error.fieldErrors().useBirthday) { state.useBirthday = false; renderBirthday(); }
      return false;
    }
    if (error instanceof ApiError && error.status === 409) { blocked(error); return false; }
    toastError(error, 'คำนวณยอดไม่สำเร็จ');
    return false;
  } finally {
    state.quoting = false;
    main.removeAttribute('aria-busy');
  }
}

qs('[data-promo-apply]').addEventListener('click', async (e) => {
  const button = e.currentTarget; // currentTarget เป็น null หลัง await
  const input = form.elements.namedItem('promoCode');
  const code = input.value.trim().toUpperCase();
  if (!code) { setError('promoCode', 'กรุณากรอกรหัสส่วนลด'); input.focus(); return; }
  if (!/^[A-Z0-9_-]{1,40}$/.test(code)) { setError('promoCode', 'รหัสส่วนลดมีอักขระที่ไม่ถูกต้อง'); input.focus(); return; }
  setBusy(button, true);
  const ok = await requote({ promoCode: code });
  setBusy(button, false);
  if (ok) { input.value = ''; toast({ type: 'success', title: 'ใช้รหัสส่วนลดแล้ว' }); }
});
form.elements.namedItem('promoCode').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); qs('[data-promo-apply]').click(); }
});

// ---------------------------------------------------------------- ยืนยันคำสั่งซื้อ
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearErrors();
  const address = form.querySelector('input[name="addressId"]:checked');
  const payment = form.querySelector('input[name="paymentMethod"]:checked');
  const note = form.elements.namedItem('note').value.trim();
  let first = null;
  if (!address) { setError('addressId', 'กรุณาเลือกที่อยู่จัดส่ง'); first = first || qs('[data-addresses]'); }
  if (!payment) { setError('paymentMethod', 'กรุณาเลือกช่องทางชำระเงิน'); first = first || qs('[data-payments]'); }
  if (note.length > 500) { setError('note', 'หมายเหตุต้องไม่เกิน 500 ตัวอักษร'); first = first || form.elements.namedItem('note'); }
  if (first) { first.scrollIntoView({ block: 'center' }); return; }

  const button = qs('[data-place]');
  setBusy(button, true);
  try {
    const { data } = await api.post('/api/v1/checkout/orders', {
      addressId: Number(address.value),
      promoCode: state.promoCode,
      useBirthday: state.useBirthday,
      paymentMethod: payment.value,
      note: note || null,
    });
    bumpCart(0);
    window.location.assign(`${orderUrl(data.order.orderNumber)}&placed=1`);
  } catch (error) {
    setBusy(button, false);
    if (error instanceof ApiError && error.status === 422 && showFieldErrors(error)) return;
    toastError(error, 'สั่งซื้อไม่สำเร็จ');
    if (error instanceof ApiError && error.status === 409) await requote();
  }
});

// ---------------------------------------------------------------- เริ่ม
async function init() {
  try {
    const [addresses, quote] = await Promise.all([
      api.get('/api/v1/account/addresses').then((r) => r.data),
      api.post('/api/v1/checkout/quote', {}).then((r) => r.data),
    ]);
    state.quote = quote;
    renderAddresses(addresses);
    renderAll();
  } catch (error) {
    blocked(error);
  } finally {
    main.removeAttribute('aria-busy');
  }
}

requireMember().then((user) => { if (user) init(); });
