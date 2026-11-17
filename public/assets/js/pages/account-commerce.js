/**
 * public/assets/js/pages/account-commerce.js — ส่วนเสริมหน้าบัญชี (Phase 7)
 *   คำสั่งซื้อ (GET /api/v1/orders) · การจอง (GET /api/v1/bookings, ยกเลิกได้)
 *   รายการโปรด (GET/DELETE /api/v1/account/wishlist) · ย้ายไปตะกร้า (เลือกสี/ไซซ์) → wishlist-move.js
 *   แลกคะแนน (GET /api/v1/rewards, POST /api/v1/rewards/:id/redeem) · คูปองของฉัน · สถานะสิทธิ์วันเกิด
 *   ประวัติการแลกรางวัล (GET /api/v1/account/redemptions)
 */

import { api } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { toast, toastError, setBusy, confirmModal } from '../core/ui.js';
import { productMedia, placeholderTag, productUrl, priceBlock } from '../core/catalog-ui.js';
import {
  ORDER_STATUS, PAYMENT_STATUS, BOOKING_STATUS, REDEMPTION_STATUS, money, thaiDate, thaiDateTime, thaiDay, orderUrl, isClosed,
} from '../core/commerce.js';
import { openMoveToCart } from './wishlist-move.js';

const empty = (text, link) => h('li', { class: 'acct__empty' }, text, link ? [' ', link] : null);
const failed = (box, error, retry) => render(box, h(box.tagName === 'UL' ? 'li' : 'p', { class: 'acct__empty' },
  `โหลดไม่สำเร็จ: ${error.message} `, h('button', { class: 'ed-link', type: 'button', on: { click: retry } }, 'ลองใหม่')));

// ---------------------------------------------------------------- คำสั่งซื้อ
async function loadOrders() {
  const box = qs('[data-orders]');
  try {
    const { data } = await api.get('/api/v1/orders');
    if (!data.orders.length) {
      render(box, empty('ยังไม่มีคำสั่งซื้อ', h('a', { class: 'ed-link', href: '/shop' }, 'เลือกดูสินค้า')));
      return;
    }
    render(box, data.orders.map((o) => h('li', { class: 'cx-row' },
      h('div', { class: 'cx-row__main' },
        h('a', { class: 'cx-row__title', href: orderUrl(o.orderNumber) }, o.orderNumber),
        h('span', { class: 'cx-row__meta' }, `${thaiDateTime(o.placedAt)} · ${o.firstItem}${o.itemCount > 1 ? ` และอื่น ๆ (${o.itemCount} คู่)` : ''}`)),
      h('div', { class: 'cx-row__mid' },
        h('span', { class: 'cx-status', dataset: { state: o.status } },
          o.status === 'pending_payment' && o.paymentStatus === 'pending_review' ? PAYMENT_STATUS.pending_review : ORDER_STATUS[o.status])),
      h('div', { class: 'cx-row__end' },
        h('span', { class: 'cx-row__amount' }, money(o.total)),
        h('a', { class: 'ed-link', href: orderUrl(o.orderNumber), 'aria-label': `ดูคำสั่งซื้อ ${o.orderNumber}` },
          o.status === 'pending_payment' && o.paymentStatus !== 'pending_review' ? 'ชำระเงิน' : 'ดู')))));
  } catch (error) { failed(box, error, loadOrders); }
}

// ---------------------------------------------------------------- การจอง
async function loadBookings() {
  const box = qs('[data-bookings]');
  try {
    const { data } = await api.get('/api/v1/bookings');
    if (!data.bookings.length) {
      render(box, empty('ยังไม่มีการจอง — กด "จองลองที่ร้าน" ในหน้าสินค้าเพื่อกันไซซ์ไว้ลองก่อนซื้อ'));
      return;
    }
    render(box, data.bookings.map((b) => {
      const cancel = b.canCancel ? h('button', { class: 'ed-link', type: 'button' }, 'ยกเลิก') : null;
      if (cancel) {
        cancel.addEventListener('click', async () => {
          const ok = await confirmModal({ title: `ยกเลิกการจอง ${b.bookingNumber}?`, message: 'สินค้าที่กันไว้จะถูกปล่อยคืนให้ลูกค้าคนอื่น', confirmText: 'ยกเลิกการจอง', cancelText: 'ไม่ยกเลิก', danger: true });
          if (!ok) return;
          setBusy(cancel, true);
          try {
            await api.post(`/api/v1/bookings/${encodeURIComponent(b.bookingNumber)}/cancel`, {});
            toast({ type: 'success', title: 'ยกเลิกการจองแล้ว' });
          } catch (error) { toastError(error, 'ยกเลิกไม่สำเร็จ'); }
          loadBookings();
        });
      }
      return h('li', { class: 'cx-row' },
        h('div', { class: 'cx-row__main' },
          h('a', { class: 'cx-row__title', href: productUrl(b.product.slug) }, b.product.name),
          h('span', { class: 'cx-row__meta' }, `${b.bookingNumber} · ${b.product.colorName} · ${b.product.sizeLabel} · ${b.quantity} คู่`)),
        h('div', { class: 'cx-row__mid' },
          h('span', { class: 'cx-status', dataset: { state: b.status } }, BOOKING_STATUS[b.status] || b.status),
          h('span', { class: 'cx-row__meta' }, isClosed(b.status) ? '' : ` นัดรับ ${thaiDay(b.pickupDate)} ${b.pickupTime} น.`)),
        h('div', { class: 'cx-row__end' }, cancel));
    }));
  } catch (error) { failed(box, error, loadBookings); }
}

// ---------------------------------------------------------------- รายการโปรด
async function loadWishlist() {
  const box = qs('[data-wishlist]');
  try {
    const { data } = await api.get('/api/v1/account/wishlist');
    if (!data.items.length) {
      render(box, h('p', { class: 'acct__empty' }, 'ยังไม่มีรายการโปรด — กดไอคอนหัวใจในหน้าสินค้าเพื่อบันทึกไว้ดูภายหลัง'));
      return;
    }
    render(box, data.items.map((i) => {
      const product = { name: i.name, model: i.model, category: { slug: i.categorySlug }, image: i.image };
      const remove = h('button', { class: 'ed-link', type: 'button', 'aria-label': `นำ ${i.name} ออกจากรายการโปรด` }, 'นำออก');
      remove.addEventListener('click', async () => {
        setBusy(remove, true);
        try { await api.del(`/api/v1/account/wishlist/${i.productId}`); } catch (error) { toastError(error, 'นำออกไม่สำเร็จ'); }
        loadWishlist();
      });
      const canBuy = i.stockStatus !== 'out_of_stock' && i.stockStatus !== 'unavailable';
      const move = canBuy
        ? h('button', { class: 'ed-btn ed-btn--line ed-btn--sm cx-wish__move', type: 'button', 'aria-label': `ย้าย ${i.name} ไปตะกร้า (เลือกสีและไซซ์)` }, 'ย้ายไปตะกร้า')
        : null;
      if (move) move.addEventListener('click', () => openMoveToCart(i, { onDone: loadWishlist }));
      return h('div', { class: 'cx-wish__item' },
        h('a', { href: productUrl(i.slug) },
          h('span', { class: 'cx-thumb' }, productMedia(product, { hex: i.colorHex }), i.image ? null : placeholderTag()),
          h('span', { class: 'cx-line__brand' }, i.brandName), h('br'),
          h('span', { class: 'cx-wish__name' }, i.name)),
        h('div', { class: 'cx-wish__foot' },
          i.stockStatus === 'out_of_stock' ? h('span', { class: 'cx-line__warn cx-line__warn--out' }, 'สินค้าหมด')
            : i.stockStatus === 'unavailable' ? h('span', { class: 'cx-line__warn cx-line__warn--out' }, 'ปิดการขาย')
              : priceBlock(i.price),
          remove),
        move);
    }));
  } catch (error) { failed(box, error, loadWishlist); }
}

// ---------------------------------------------------------------- สิทธิ์วันเกิด / คูปอง / ของรางวัล
const SCOPE = { birth_day: 'ในวันเกิด', birth_week: 'ในสัปดาห์วันเกิด', birth_month: 'ในเดือนเกิด' };

async function loadBirthday() {
  const box = qs('[data-birthday-status]');
  try {
    const { data } = await api.get('/api/v1/account/birthday');
    if (!data.privilege) { render(box); return; }
    const p = data.privilege;
    const state = {
      no_birth_date: 'ตั้งวันเกิดในส่วนข้อมูลส่วนตัวเพื่อรับสิทธิ์',
      outside_window: `ใช้ได้${SCOPE[p.scope]} ของคุณ`,
      in_window: data.discountUsed ? 'ใช้ส่วนลดวันเกิดของปีนี้แล้ว' : `ใช้ได้ตอนนี้ — เลือก "สิทธิ์วันเกิด" ในขั้นตอนชำระเงิน (ซื้อขั้นต่ำ ${money(p.minOrder)})`,
    }[data.state];
    render(box, h('div', { class: 'cx-coupon' },
      h('strong', {}, p.name),
      h('span', { class: 'cx-hint' }, p.description || ''),
      h('span', { class: 'cx-hint' }, state),
      p.bonusPoints > 0 ? h('span', { class: 'cx-hint' }, data.bonusReceived ? `รับโบนัส ${p.bonusPoints} คะแนนของปีนี้แล้ว` : `+${p.bonusPoints} คะแนนเมื่อชำระเงินครั้งแรกในช่วงสิทธิ์`) : null));
  } catch (error) { failed(box, error, loadBirthday); }
}

async function loadCoupons() {
  const box = qs('[data-coupons]');
  try {
    const { data } = await api.get('/api/v1/account/coupons');
    if (!data.coupons.length) { render(box, h('p', { class: 'acct__empty' }, 'ยังไม่มีคูปอง — แลกคะแนนด้านล่างเพื่อรับคูปองส่วนลด')); return; }
    render(box, data.coupons.map((c) => h('div', { class: 'cx-coupon' },
      h('code', {}, c.code),
      h('span', {}, c.discountType === 'percent' ? `ลด ${c.discountValue}%` : `ลด ${money(c.discountValue)}`),
      h('span', { class: 'cx-hint' }, `${c.minOrder > 0 ? `ขั้นต่ำ ${money(c.minOrder)} · ` : ''}ใช้ได้ถึง ${thaiDate(c.endsAt)} · ใช้ได้ 1 ครั้ง`))));
  } catch (error) { failed(box, error, loadCoupons); }
}

async function loadRedemptions() {
  const box = qs('[data-redemptions]');
  try {
    const { data } = await api.get('/api/v1/account/redemptions');
    if (!data.redemptions.length) { render(box, empty('ยังไม่เคยแลกของรางวัล')); return; }
    render(box, data.redemptions.map((x) => {
      const coupon = x.type === 'coupon';
      const status = coupon && x.status === 'fulfilled' ? 'ออกคูปองแล้ว' : REDEMPTION_STATUS[x.status] || x.status;
      return h('li', { class: 'cx-row' },
        h('div', { class: 'cx-row__main' },
          h('span', { class: 'cx-row__title' }, x.reward),
          h('span', { class: 'cx-row__meta' }, `${x.code} · ${thaiDateTime(x.createdAt)} · ${coupon ? 'คูปองส่วนลด' : 'ของรางวัล'}`)),
        h('div', { class: 'cx-row__mid' },
          h('span', { class: 'cx-status', dataset: { state: x.status } }, status),
          x.couponCode ? h('span', { class: 'cx-row__meta' }, ' รหัส ', h('code', {}, x.couponCode)) : null),
        h('div', { class: 'cx-row__end' },
          h('span', { class: 'cx-row__amount' }, `−${formatNumber(x.pointsSpent)} คะแนน`)));
    }));
  } catch (error) { failed(box, error, loadRedemptions); }
}

async function loadRewards(onPointsChanged) {
  const box = qs('[data-rewards]');
  try {
    const { data } = await api.get('/api/v1/rewards');
    if (!data.rewards.length) { render(box, h('p', { class: 'acct__empty' }, 'ร้านยังไม่เปิดของรางวัลให้แลกในตอนนี้')); return; }
    render(box, data.rewards.map((r) => {
      const btn = h('button', { class: 'ed-btn ed-btn--line ed-btn--sm', type: 'button', disabled: !r.canRedeem }, r.canRedeem ? 'แลก' : r.reason);
      btn.addEventListener('click', async () => {
        const ok = await confirmModal({
          title: `แลก ${r.name}?`,
          message: `ใช้ ${formatNumber(r.pointsRequired)} คะแนน (คงเหลือ ${formatNumber(data.points - r.pointsRequired)} คะแนน)${r.type === 'coupon' ? ` คูปองใช้ได้ ${r.coupon.validDays} วัน` : ' ร้านจะติดต่อเพื่อนัดรับของรางวัล'}`,
          confirmText: 'แลกคะแนน',
        });
        if (!ok) return;
        setBusy(btn, true);
        try {
          const { data: out } = await api.post(`/api/v1/rewards/${r.id}/redeem`, {});
          toast({ type: 'success', title: 'แลกคะแนนแล้ว', message: out.couponCode ? `รหัสคูปอง ${out.couponCode} — ใช้ได้ในขั้นตอนชำระเงิน` : `รหัสการแลก ${out.redemptionCode}`, timeout: 9000 });
        } catch (error) { toastError(error, 'แลกคะแนนไม่สำเร็จ'); }
        await Promise.all([loadRewards(onPointsChanged), loadCoupons(), loadRedemptions(), onPointsChanged()]);
      });
      return h('div', { class: 'cx-reward' },
        h('div', {},
          h('p', { class: 'cx-reward__pts' }, formatNumber(r.pointsRequired), h('small', {}, 'คะแนน')),
          h('p', { class: 'cx-wish__name' }, r.name),
          r.description ? h('p', { class: 'cx-hint' }, r.description) : null,
          r.remaining !== null ? h('p', { class: 'cx-hint' }, `เหลือ ${formatNumber(r.remaining)} สิทธิ์`) : null),
        btn);
    }));
  } catch (error) { failed(box, error, () => loadRewards(onPointsChanged)); }
}

/** @param {{ onPointsChanged: () => Promise<void> }} options */
export function initAccountCommerce({ onPointsChanged }) {
  return Promise.all([loadOrders(), loadBookings(), loadWishlist(), loadBirthday(), loadCoupons(), loadRewards(onPointsChanged), loadRedemptions()]);
}
