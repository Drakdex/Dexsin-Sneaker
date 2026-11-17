/**
 * public/assets/js/pages/cart.js — ตะกร้าสินค้า /cart (Phase 7)
 *   GET /api/v1/cart · PATCH/DELETE /api/v1/cart/items/:id
 *   - ปรับจำนวนได้ไม่เกินของที่เหลือและเพดานต่อรายการ (server ตรวจซ้ำ)
 *   - รายการที่หมด/ปิดขาย/เกินจำนวนคงเหลือ แสดงคำเตือนและปิดปุ่มชำระเงินจนกว่าจะแก้
 *   - ราคาในตะกร้าเป็นราคาปัจจุบันเสมอ ราคาจะถูกบันทึกตอนยืนยันคำสั่งซื้อ
 */

import { api } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { initEditorial } from '../core/editorial-motion.js';
import { initSite } from '../core/site.js';
import { toastError } from '../core/ui.js';
import { productUrl, errorState } from '../core/catalog-ui.js';
import { requireMember, lineThumb, money, bumpCart } from '../core/commerce.js';

initSite();
initEditorial();

const main = qs('[data-cart]');
const list = qs('[data-lines]');
const summary = qs('[data-summary]');
let busy = false;

const WARN = {
  unavailable: { text: 'สินค้านี้ปิดการขายแล้ว กรุณานำออกจากตะกร้า', out: true },
  out_of_stock: { text: 'สินค้าหมดแล้ว กรุณานำออกจากตะกร้า', out: true },
  insufficient: { text: null, out: false },
};

function warnFor(line) {
  if (line.status === 'insufficient') return { text: `เหลือ ${line.available} คู่ ลดจำนวนเพื่อสั่งซื้อ`, out: false };
  return WARN[line.status] || null;
}

async function mutate(task) {
  if (busy) return;
  busy = true;
  main.setAttribute('aria-busy', 'true');
  try {
    renderCart((await task()).data);
  } catch (error) {
    toastError(error, 'ปรับตะกร้าไม่สำเร็จ');
    await load();
  } finally {
    busy = false;
    main.removeAttribute('aria-busy');
  }
}

function qtyControl(line) {
  const max = Math.max(line.maxQuantity, 0);
  const label = `${line.name} ${line.size.label}`;
  return h('div', { class: 'cx-qty', role: 'group', 'aria-label': `จำนวน ${label}` },
    h('button', {
      type: 'button', 'aria-label': 'ลดจำนวน', disabled: line.quantity <= 1 || line.status === 'unavailable' || line.status === 'out_of_stock',
      on: { click: () => mutate(() => api.patch(`/api/v1/cart/items/${line.id}`, { quantity: Math.min(line.quantity - 1, Math.max(max, 1)) })) },
    }, '−'),
    h('output', { 'aria-live': 'polite' }, String(line.quantity)),
    h('button', {
      type: 'button', 'aria-label': 'เพิ่มจำนวน', disabled: line.quantity >= max,
      on: { click: () => mutate(() => api.patch(`/api/v1/cart/items/${line.id}`, { quantity: line.quantity + 1 })) },
    }, '+'));
}

function lineRow(line) {
  const warn = warnFor(line);
  const href = productUrl(line.slug, line.color.code);
  return h('li', { class: ['cx-line', warn ? 'is-problem' : null] },
    h('a', { href, tabindex: '-1', 'aria-hidden': 'true' }, lineThumb(line)),
    h('div', { class: 'cx-line__info' },
      h('span', { class: 'cx-line__brand' }, line.brandName),
      h('a', { class: 'cx-line__name', href }, line.name),
      h('span', { class: 'cx-line__meta' }, `${line.color.name} · ${line.size.label}`),
      warn ? h('span', { class: ['cx-line__warn', warn.out ? 'cx-line__warn--out' : null], role: 'status' }, warn.text) : null),
    qtyControl(line),
    h('div', { class: 'cx-line__end' },
      h('span', { class: 'cx-line__total' }, money(line.lineTotal)),
      line.quantity > 1 ? h('span', { class: 'cx-line__unit' }, `${money(line.unitPrice)} / คู่`) : null,
      h('button', {
        class: 'ed-link', type: 'button', 'aria-label': `นำ ${line.name} ${line.size.label} ออกจากตะกร้า`,
        on: { click: () => mutate(() => api.del(`/api/v1/cart/items/${line.id}`)) },
      }, 'นำออก')));
}

function renderSummary(cart) {
  const ready = cart.items.filter((l) => l.status === 'ok').reduce((n, l) => n + l.quantity, 0);
  render(qs('[data-sum]'),
    h('div', {}, h('dt', {}, `สินค้า ${formatNumber(ready)} คู่`), h('dd', {}, money(cart.subtotal))),
    h('div', {}, h('dt', {}, 'ค่าจัดส่ง'), h('dd', {}, cart.shippingFee === 0 ? 'ฟรี' : money(cart.shippingFee))),
    h('div', { class: 'is-total' }, h('dt', {}, 'รวมโดยประมาณ'), h('dd', {}, money(cart.total))));

  const ship = qs('[data-ship]');
  if (cart.freeShippingThreshold) {
    const ratio = Math.min(1, cart.subtotal / cart.freeShippingThreshold);
    render(ship,
      h('span', {}, cart.freeShippingRemaining > 0
        ? `ซื้อเพิ่มอีก ${money(cart.freeShippingRemaining)} ส่งฟรี`
        : `ส่งฟรีเมื่อซื้อครบ ${money(cart.freeShippingThreshold)} — คำสั่งซื้อนี้ส่งฟรี`),
      h('span', { class: 'cx-ship__bar', 'aria-hidden': 'true' }, h('span', { style: { '--p': ratio.toFixed(3) } })));
  } else render(ship);

  const go = qs('[data-checkout]');
  go.setAttribute('aria-disabled', String(!cart.canCheckout));
  if (!cart.canCheckout) go.setAttribute('tabindex', '-1'); else go.removeAttribute('tabindex');
  qs('[data-checkout-note]').textContent = cart.canCheckout
    ? 'ใส่รหัสส่วนลดและใช้สิทธิ์วันเกิดได้ในขั้นตอนชำระเงิน'
    : 'แก้ไขรายการที่มีคำเตือนก่อนไปชำระเงิน';
}

function renderCart(cart) {
  bumpCart(cart.count);
  const sub = qs('[data-cart-sub]');
  if (cart.items.length === 0) {
    sub.textContent = 'ยังไม่มีสินค้า';
    summary.hidden = true;
    render(list, h('li', { class: 'ed-empty' },
      h('h2', { class: 'ed-title' }, 'ตะกร้ายังว่าง'),
      h('p', {}, 'เลือกรุ่นที่ชอบ เลือกสีและไซซ์ แล้วกด "เพิ่มลงตะกร้า" ที่หน้าสินค้า'),
      h('a', { class: 'ed-btn', href: '/shop' }, 'เลือกดูสินค้า')));
    return;
  }
  sub.textContent = `${formatNumber(cart.count)} คู่ · ${cart.items.length} รายการ`;
  render(list, cart.items.map(lineRow));
  summary.hidden = false;
  renderSummary(cart);
}

async function load() {
  try {
    const { data } = await api.get('/api/v1/cart');
    renderCart(data);
  } catch (error) {
    summary.hidden = true;
    render(list, h('li', {}, errorState(error, load)));
  } finally {
    main.removeAttribute('aria-busy');
  }
}

qs('[data-checkout]').addEventListener('click', (e) => {
  if (e.currentTarget.getAttribute('aria-disabled') === 'true') e.preventDefault();
});

requireMember().then((user) => { if (user) load(); });
