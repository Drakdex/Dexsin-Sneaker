/**
 * public/assets/js/pages/product.js — หน้ารายละเอียดสินค้า /product?slug=…&color=… (Phase 5)
 * ข้อมูลจาก GET /api/v1/products/:slug
 *   - 3D Showcase (Layered Visual) หรือรูปจริง ตามสีที่เลือก
 *   - เลือกสี → ไซซ์และสต็อกของสีนั้น (สต็อกแยกตามสีและไซซ์) · สีที่เลือกอยู่ใน URL (แชร์ได้)
 *   - เลือกไซซ์ → แสดง SKU และสถานะคงเหลือ · ไซซ์ที่หมดเลือกไม่ได้
 *   - ตารางเทียบไซซ์, ข้อมูลจำเพาะ, สินค้าที่เกี่ยวข้อง
 * Phase 7
 *   - เลือกจำนวน → เพิ่มลงตะกร้า (POST /api/v1/cart/items) · ผู้เยี่ยมชมถูกพาไปเข้าสู่ระบบแล้วกลับมาหน้าเดิม
 *   - รายการโปรด (POST/DELETE /api/v1/account/wishlist)
 *   - จองลองที่ร้าน: เลือกวัน/เวลาจาก GET /api/v1/bookings/slots → POST /api/v1/bookings
 */

import { api, ApiError } from '../core/api.js';
import { h, qs, render } from '../core/dom.js';
import { initEditorial, initTilt3d } from '../core/editorial-motion.js';
import { initSite } from '../core/site.js';
import {
  productCard, priceBlock, badgeList, shopUrl, errorState, GENDER_LABELS, STOCK_LABELS,
} from '../core/catalog-ui.js';
import { createShowcase } from '../core/showcase.js';
import { silhouetteFor } from '../core/sneaker-art.js';
import { getSession, loginUrl } from '../core/session.js';
import { loadPublicSettings } from '../core/site.js';
import { toast, toastError, setBusy, openModal, closeModal } from '../core/ui.js';
import { bumpCart, thaiDay } from '../core/commerce.js';
import { initAura, initSpotlight, setStageAura, flash, auraRgba } from '../core/aura.js';

initSite();
initEditorial();
initAura();

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const main = qs('[data-product]');
const params = new URLSearchParams(window.location.search);
const slug = (params.get('slug') || '').trim().toLowerCase();

const state = { product: null, color: null, size: null, showcase: null, imageIndex: 0, qty: 1, maxQty: 5, wished: false };

// ---------------------------------------------------------------- สถานะพิเศษ
function showNotFound(message) {
  document.title = 'ไม่พบสินค้า — Dexsin Sneaker';
  main.removeAttribute('aria-busy');
  render(main, h('div', { class: 'ed-wrap pd__missing' }, h('div', { class: 'ed-empty' },
    h('h1', { class: 'ed-display' }, 'ไม่พบสินค้านี้'),
    h('p', {}, message),
    h('div', { class: 'pd__missing-actions' },
      h('a', { class: 'ed-btn', href: '/shop' }, 'ดูสินค้าทั้งหมด'),
      h('a', { class: 'ed-link', href: '/home' }, 'กลับหน้าแรก')))));
}

// ---------------------------------------------------------------- สีและไซซ์
function stockLine(size) {
  if (!size) {
    const color = state.color;
    if (color.stockStatus === 'out_of_stock') return { text: `สี ${color.name} หมดทุกไซซ์`, tone: 'out' };
    const n = color.sizes.filter((s) => s.stock !== 'out_of_stock').length;
    return { text: `เลือกไซซ์ · สีนี้มี ${n} จาก ${color.sizes.length} ไซซ์พร้อมขาย`, tone: '' };
  }
  if (size.stock === 'low_stock') return { text: `EU ${size.eu} · เหลือ ${size.remaining} คู่ · SKU ${size.sku}`, tone: 'low' };
  return { text: `EU ${size.eu} · ${STOCK_LABELS[size.stock]} · SKU ${size.sku}`, tone: 'ok' };
}

function renderStock() {
  const el = qs('[data-size-status]');
  const { text, tone } = stockLine(state.size);
  el.textContent = text;
  el.dataset.tone = tone;
  renderQty();
}

// ---------------------------------------------------------------- จำนวน / ตะกร้า / รายการโปรด (Phase 7)
function qtyLimit() {
  const s = state.size;
  if (!s || s.stock === 'out_of_stock') return 1;
  return s.stock === 'low_stock' && s.remaining ? Math.min(state.maxQty, s.remaining) : state.maxQty;
}

function renderQty() {
  const box = qs('[data-buy]');
  if (!box || box.hidden) return;
  const max = qtyLimit();
  state.qty = Math.min(Math.max(1, state.qty), max);
  qs('[data-qty-value]').textContent = String(state.qty);
  qs('[data-qty-minus]').disabled = state.qty <= 1;
  qs('[data-qty-plus]').disabled = state.qty >= max;
  const soldOut = state.color && state.color.stockStatus === 'out_of_stock';
  const add = qs('[data-add-cart]');
  add.disabled = !!soldOut;
  add.textContent = soldOut ? 'สีนี้หมดทุกไซซ์' : 'เพิ่มลงตะกร้า';
}

/** ต้องเลือกไซซ์ก่อน — แจ้งที่บรรทัดสถานะและพาไปที่ตัวเลือกไซซ์ */
function requireSize() {
  if (state.size) return true;
  const el = qs('[data-size-status]');
  el.textContent = 'กรุณาเลือกไซซ์ก่อน';
  el.dataset.tone = 'out';
  const first = qs('[data-sizes] input:not(:disabled)');
  if (first) first.focus();
  return false;
}

async function memberOrLogin() {
  const user = await getSession();
  if (!user) {
    const next = new URLSearchParams({ slug: state.product.slug });
    if (state.color) next.set('color', state.color.code);
    window.location.assign(loginUrl(`/product?${next}`));
    return null;
  }
  return user;
}

async function addToCart(button) {
  if (!requireSize()) return;
  if (!(await memberOrLogin())) return;
  setBusy(button, true);
  try {
    const { data } = await api.post('/api/v1/cart/items', { variantId: state.size.variantId, quantity: state.qty });
    bumpCart(data.count);
    flash(button);
    toast({
      type: 'success',
      title: 'เพิ่มลงตะกร้าแล้ว',
      message: `${state.product.name} · ${state.color.name} · EU ${state.size.eu} × ${state.qty} — ดูตะกร้าได้ที่ไอคอนถุงด้านบน`,
    });
  } catch (error) {
    toastError(error, 'เพิ่มลงตะกร้าไม่สำเร็จ');
  } finally {
    setBusy(button, false);
  }
}

function renderWish() {
  const btn = qs('[data-wish]');
  btn.setAttribute('aria-pressed', String(state.wished));
  btn.setAttribute('aria-label', state.wished ? 'นำออกจากรายการโปรด' : 'บันทึกไว้ในรายการโปรด');
}

async function toggleWish(button) {
  if (!(await memberOrLogin())) return;
  setBusy(button, true);
  try {
    if (state.wished) await api.del(`/api/v1/account/wishlist/${state.product.id}`);
    else await api.post('/api/v1/account/wishlist', { productId: state.product.id });
    state.wished = !state.wished;
    renderWish();
    toast({ type: 'success', title: state.wished ? 'บันทึกไว้ในรายการโปรดแล้ว' : 'นำออกจากรายการโปรดแล้ว' });
  } catch (error) {
    toastError(error, 'บันทึกรายการโปรดไม่สำเร็จ');
  } finally {
    setBusy(button, false);
  }
}

// ---------------------------------------------------------------- จองลองที่ร้าน
const booking = { slots: null, date: null };

function renderBookTimes() {
  const box = qs('[data-book-times]');
  const day = booking.slots.days.find((d) => d.date === booking.date);
  render(box, (day ? day.slots : []).map((t) => h('label', {},
    h('input', { type: 'radio', name: 'pickupTime', value: t.time, disabled: !t.available }),
    h('span', {}, t.available ? t.time : `${t.time} เต็ม`))));
}

function renderBookDays() {
  const box = qs('[data-book-days]');
  render(box, booking.slots.days.map((d) => h('label', {},
    h('input', {
      type: 'radio', name: 'pickupDate', value: d.date, checked: d.date === booking.date,
      on: { change: () => { booking.date = d.date; renderBookTimes(); } },
    }),
    h('span', {}, thaiDay(d.date)))));
}

async function openBooking() {
  if (!requireSize()) return;
  if (!(await memberOrLogin())) return;
  const dialog = qs('[data-book-dialog]');
  qs('[data-book-item]').textContent = `${state.product.name} · ${state.color.name} · EU ${state.size.eu}`;
  qs('[data-book-error]').textContent = '';
  try {
    const { data } = await api.get('/api/v1/bookings/slots');
    booking.slots = data;
  } catch (error) {
    toastError(error, 'โหลดช่วงเวลาไม่สำเร็จ');
    return;
  }
  if (!booking.slots.days.length) {
    toast({ type: 'warning', title: 'ยังไม่มีช่วงเวลาให้จอง', message: 'กรุณาติดต่อร้านโดยตรง' });
    return;
  }
  const firstOpen = booking.slots.days.find((d) => d.slots.some((t) => t.available)) || booking.slots.days[0];
  booking.date = firstOpen.date;
  renderBookDays();
  renderBookTimes();
  const max = Math.min(booking.slots.maxQty, qtyLimit());
  render(qs('[data-book-qty]'), Array.from({ length: max }, (_, i) => h('option', { value: String(i + 1) }, String(i + 1))));
  openModal(dialog);
}

function initBooking() {
  const form = qs('[data-book-form]');
  form.addEventListener('change', (e) => { if (e.target.name === 'pickupTime') qs('[data-book-error]').textContent = ''; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const time = form.querySelector('input[name="pickupTime"]:checked');
    const err = qs('[data-book-error]');
    if (!booking.date || !time) { err.textContent = 'กรุณาเลือกวันและเวลานัดรับ'; return; }
    err.textContent = '';
    const note = form.elements.namedItem('note').value.trim();
    const button = qs('[data-book-submit]');
    setBusy(button, true);
    try {
      const { data } = await api.post('/api/v1/bookings', {
        variantId: state.size.variantId,
        quantity: Number(form.elements.namedItem('quantity').value) || 1,
        pickupDate: booking.date,
        pickupTime: time.value,
        note: note || null,
      });
      closeModal(qs('[data-book-dialog]'), 'done');
      form.reset();
      toast({ type: 'success', title: `จองแล้ว ${data.booking.bookingNumber}`, message: `นัดรับ ${thaiDay(data.booking.pickupDate)} เวลา ${data.booking.pickupTime} น. ดูสถานะได้ที่หน้าบัญชี`, timeout: 8000 });
    } catch (error) {
      if (error.status === 422) {
        const f = error.fieldErrors();
        err.textContent = f.pickupTime || f.pickupDate || f.quantity || error.message;
      } else {
        err.textContent = error.message;
        if (error.code === 'SLOT_FULL') { try { booking.slots = (await api.get('/api/v1/bookings/slots')).data; renderBookTimes(); } catch { /* แสดงข้อความเดิม */ } }
      }
    } finally {
      setBusy(button, false);
    }
  });
}

async function initBuy(p) {
  const settings = await loadPublicSettings();
  const cap = Number(settings['order.max_qty_per_item']);
  if (Number.isFinite(cap) && cap > 0) state.maxQty = Math.min(10, Math.trunc(cap));
  qs('[data-buy]').hidden = false;
  qs('[data-qty-minus]').addEventListener('click', () => { state.qty -= 1; renderQty(); });
  qs('[data-qty-plus]').addEventListener('click', () => { state.qty += 1; renderQty(); });
  qs('[data-add-cart]').addEventListener('click', (e) => addToCart(e.currentTarget));
  qs('[data-wish]').addEventListener('click', (e) => toggleWish(e.currentTarget));
  if (p.isBookable) {
    qs('[data-book-row]').hidden = false;
    qs('[data-book-open]').addEventListener('click', openBooking);
    initBooking();
  }
  renderQty();
  const user = await getSession();
  if (user) {
    try {
      const { data } = await api.get('/api/v1/account/wishlist');
      state.wished = data.items.some((i) => i.productId === p.id);
      renderWish();
    } catch { /* ไม่แสดงสถานะถ้าโหลดไม่สำเร็จ */ }
  }
}

function renderSizes() {
  const fieldset = qs('[data-sizes]');
  const legend = fieldset.querySelector('legend');
  const sizes = state.color.sizes;
  render(fieldset, legend, sizes.map((s) => {
    const id = `size-${s.variantId}`;
    const note = s.stock === 'out_of_stock' ? 'หมด' : s.stock === 'low_stock' ? `เหลือ ${s.remaining}` : `US ${sizeUs(s.eu)}`;
    return h('div', { class: 'ed-size' },
      h('input', {
        type: 'radio', name: 'size', id, value: String(s.variantId), disabled: s.stock === 'out_of_stock',
        checked: state.size && state.size.variantId === s.variantId,
        'aria-label': `EU ${s.eu} ${s.stock === 'out_of_stock' ? 'สินค้าหมด' : s.stock === 'low_stock' ? `เหลือ ${s.remaining} คู่` : 'มีสินค้า'}`,
      }),
      h('label', { for: id, class: s.stock === 'low_stock' ? 'is-low' : null }, String(s.eu), h('small', {}, note)));
  }));
  fieldset.hidden = sizes.length === 0;
  renderStock();
}

function sizeUs(eu) {
  const row = state.product.sizeChart.find((r) => r.eu === eu);
  return row && row.us !== null ? row.us : '-';
}

function renderThumbs() {
  const box = qs('[data-thumbs]');
  const images = state.color.images || [];
  if (images.length < 2) { box.hidden = true; render(box); return; }
  render(box, images.map((img, i) => h('button', {
    type: 'button',
    class: 'pd__thumb',
    'aria-pressed': String(i === state.imageIndex),
    'aria-label': `ภาพที่ ${i + 1}`,
    on: {
      click: () => {
        state.imageIndex = i;
        state.showcase.show(state.product, state.color, { imageIndex: i });
        renderThumbs();
      },
    },
  }, h('img', { src: img.url, alt: '', loading: 'lazy' }))));
  box.hidden = false;
}

// ---------------------------------------------------------------- 12.4 มุมมอง 2D / 3D
// โหมด 3D โหลด three.js + viewer3d.js ด้วย import() เมื่อกดเท่านั้น · ยังไม่มีไฟล์โมเดลจริงของรุ่น →
// สร้างรองเท้า 3D ตัวอย่างตามประเภท + สีที่เลือก และติดป้าย "ไม่ใช่รูปทรงจริงของรุ่นนี้" เสมอ (CLAUDE.md ข้อ 4)
const HINT_3D = 'ลากเพื่อหมุน 360° · ล้อเมาส์ สองนิ้ว หรือปุ่ม + − เพื่อซูม · โมเดล 3D ตัวอย่างสร้างจากประเภทรองเท้าและสีที่เลือก ไม่ใช่รูปทรงจริงของรุ่นนี้';
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const view = { mode: '2d', viewer: null, loading: false, hint2d: '' };

function viewerStatus(text) {
  const el = qs('[data-viewer-status]');
  el.textContent = text;
  el.hidden = !text;
}

function show2dHint() {
  const hint = qs('[data-stage-hint]');
  hint.textContent = view.hint2d;
  hint.hidden = !!(state.color && state.color.images && state.color.images.length);
}

async function setView(mode) {
  if (mode === view.mode || (mode === '3d' && view.loading)) return;
  const box = qs('[data-viewer]');
  const hint = qs('[data-stage-hint]');
  view.mode = mode;
  for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === mode));
  qs('[data-stage]').classList.toggle('is-3d', mode === '3d');
  if (mode === '2d') {
    if (view.viewer) { view.viewer.dispose(); view.viewer = null; }
    box.hidden = true;
    box.classList.remove('is-error');
    delete box.dataset.ready;
    qs('[data-shoe]').hidden = false;
    show2dHint();
    if (state.color) renderThumbs();
    return;
  }
  qs('[data-shoe]').hidden = true;
  qs('[data-thumbs]').hidden = true;
  box.hidden = false;
  hint.textContent = HINT_3D;
  hint.hidden = false;
  viewerStatus('กำลังโหลดโมเดล 3D…');
  const btn = qs('[data-view="3d"]');
  btn.setAttribute('aria-busy', 'true');
  view.loading = true;
  try {
    const { createSneakerViewer } = await import('../core/viewer3d.js');
    if (view.mode !== '3d') return; // กลับไป 2D ระหว่างโหลด
    const p = state.product;
    view.viewer = createSneakerViewer(box, {
      silhouette: silhouetteFor(p),
      hex: state.color && state.color.hex,
      label: `โมเดล 3D ตัวอย่างของ ${p.name} (รูปทรงทั่วไป ไม่ใช่รูปทรงจริงของรุ่นนี้)`,
      reducedMotion,
    });
    viewerStatus('');
    box.dataset.ready = 'true';
  } catch (error) {
    box.classList.add('is-error');
    viewerStatus(error && error.code === 'NO_WEBGL'
      ? 'เปิดมุมมอง 3D ไม่ได้ — อุปกรณ์หรือเบราว์เซอร์นี้ไม่รองรับ WebGL · กด "ภาพ 2D" เพื่อดูภาพสินค้า'
      : 'โหลดมุมมอง 3D ไม่สำเร็จ — ตรวจการเชื่อมต่อแล้วกด "ดูสินค้าแบบ 3D" อีกครั้ง');
    view.mode = 'error';
    for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === '3d'));
  } finally {
    view.loading = false;
    btn.removeAttribute('aria-busy');
  }
}

function initViewSwitch() {
  view.hint2d = qs('[data-stage-hint]').textContent;
  for (const b of document.querySelectorAll('[data-view]')) {
    b.addEventListener('click', () => {
      if (view.mode === 'error' && b.dataset.view === '3d') { view.mode = '2d'; setView('3d'); return; } // ลองใหม่
      setView(b.dataset.view === '3d' ? '3d' : '2d');
    });
  }
  qs('[data-viewer-zoom="in"]').addEventListener('click', () => view.viewer?.zoomBy(1.25));
  qs('[data-viewer-zoom="out"]').addEventListener('click', () => view.viewer?.zoomBy(0.8));
  qs('[data-viewer-reset]').addEventListener('click', () => view.viewer?.reset());
  qs('[data-view-switch]').hidden = false;
}

function selectColor(color, { updateUrl = true } = {}) {
  state.color = color;
  state.imageIndex = 0;
  if (state.size && !color.sizes.some((s) => s.variantId === state.size.variantId)) state.size = null;
  // คงไซซ์ EU เดิมไว้ถ้าสีใหม่มีและยังไม่หมด
  if (state.size === null && state.lastEu !== undefined) {
    const same = color.sizes.find((s) => s.eu === state.lastEu && s.stock !== 'out_of_stock');
    if (same) state.size = same;
  }
  qs('[data-color-name]').textContent = color.name;
  setStageAura(qs('[data-stage]'), color.hex);
  state.showcase.show(state.product, color);
  if (view.viewer) view.viewer.setColor(color.hex); // 12.4 โมเดล 3D เปลี่ยนสีตาม
  if (view.mode === '2d') { qs('[data-stage-hint]').hidden = !!(color.images && color.images.length); renderThumbs(); }
  renderSizes();
  if (updateUrl) {
    const url = new URLSearchParams({ slug: state.product.slug });
    if (state.product.colors.length > 1) url.set('color', color.code);
    history.replaceState(null, '', `/product?${url}`);
  }
}

function renderColors() {
  const fieldset = qs('[data-colors]');
  const legend = fieldset.querySelector('legend');
  const colors = state.product.colors;
  render(fieldset, legend, colors.map((c) => {
    const id = `color-${c.id}`;
    return h('div', { class: ['ed-swatch', c.stockStatus === 'out_of_stock' ? 'is-out' : null] },
      h('input', {
        type: 'radio', name: 'color', id, value: c.code, checked: c === state.color,
        'aria-label': `${c.name}${c.stockStatus === 'out_of_stock' ? ' (หมด)' : ''}`,
        on: { change: () => selectColor(c) },
      }),
      h('label', { for: id, title: c.name, style: { '--swatch': c.hex || '#777', '--swatch-glow': auraRgba(c.hex, 0.5) } }));
  }));
  fieldset.hidden = colors.length === 0;
}

// ---------------------------------------------------------------- ข้อมูลจำเพาะ
function renderSpecs(p) {
  const rows = [
    ['แบรนด์', h('a', { href: shopUrl({ brand: p.brand.slug }) }, p.brand.name)],
    ['รุ่น', p.modelCode ? `${p.model} (${p.modelCode})` : p.model],
    ['หมวดหมู่', h('a', { href: shopUrl({ category: p.category.slug }) }, p.category.name)],
    ['วัสดุ', p.material || '-'],
    ['เหมาะกับ', GENDER_LABELS[p.gender] || p.gender],
    ['จัดส่ง', p.shipping.minDays === p.shipping.maxDays ? `ภายใน ${p.shipping.maxDays} วัน` : `${p.shipping.minDays}–${p.shipping.maxDays} วัน`],
    ['สถานะสินค้า', p.stockStatus === 'low_stock' && p.remaining ? `ใกล้หมด (เหลือ ${p.remaining} คู่ทุกไซซ์รวมกัน)` : STOCK_LABELS[p.stockStatus]],
    ['จองรับที่ร้าน', p.isBookable ? 'รองรับ' : 'ไม่รองรับ'],
  ];
  render(qs('[data-specs]'), rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
}

function renderSizeChart(p) {
  render(qs('[data-size-chart]'), p.sizeChart.map((r) => h('tr', {},
    h('th', { scope: 'row' }, String(r.eu)),
    h('td', { class: 'is-num' }, r.us ?? '-'),
    h('td', { class: 'is-num' }, r.uk ?? '-'),
    h('td', { class: 'is-num' }, r.cm ?? '-'))));
}

function renderRelated(p) {
  const wrap = qs('[data-related-wrap]');
  if (!p.related.length) { wrap.hidden = true; return; }
  const grid = qs('[data-related]');
  render(grid, p.related.map((r) => productCard(r, { headingLevel: 3 })));
  initTilt3d(grid, { max: 6 });
  initSpotlight(grid);
  wrap.hidden = false;
}

// ---------------------------------------------------------------- render หลัก
function renderProduct(p) {
  state.product = p;
  document.title = `${p.name} — Dexsin Sneaker`;
  main.removeAttribute('aria-busy');

  render(qs('[data-crumbs]'),
    h('li', {}, h('a', { href: '/home' }, 'หน้าแรก')),
    h('li', {}, h('a', { href: '/shop' }, 'สินค้า')),
    h('li', {}, h('a', { href: shopUrl({ category: p.category.slug }) }, p.category.name)),
    h('li', { 'aria-current': 'page' }, p.name));
  render(qs('[data-brand]'), h('a', { href: shopUrl({ brand: p.brand.slug }), 'data-cinematic': true }, p.brand.name));
  render(qs('[data-title]'), p.name);
  render(qs('[data-badges]'), badgeList(p, { limit: 5 }));
  render(qs('[data-price]'), priceBlock(p.price, { large: true }));
  render(qs('[data-short]'), p.shortDescription || '');
  if (p.description) {
    render(qs('[data-description]'), p.description);
    qs('[data-about]').hidden = false;
  }
  renderSpecs(p);
  renderSizeChart(p);

  state.showcase = createShowcase(qs('[data-shoe]'), { keyboard: true });
  initViewSwitch();
  const wanted = (params.get('color') || '').toUpperCase();
  const initial = p.colors.find((c) => c.code === wanted)
    || p.colors.find((c) => c.stockStatus !== 'out_of_stock')
    || p.colors[0];
  if (!initial) {
    qs('[data-size-status]').textContent = 'สินค้านี้ยังไม่มีสีที่เปิดขาย';
    setStageAura(qs('[data-stage]'), null);
    state.showcase.show(p, null);
  } else {
    state.color = initial;
    renderColors();
    selectColor(initial, { updateUrl: !!wanted && wanted !== initial.code });
  }

  qs('[data-pick-form]').addEventListener('change', (e) => {
    if (e.target.name !== 'size') return;
    state.size = state.color.sizes.find((s) => String(s.variantId) === e.target.value) || null;
    state.lastEu = state.size ? state.size.eu : undefined;
    renderStock();
  });
  renderRelated(p);
  if (initial) initBuy(p);
}

async function load() {
  if (!slug || slug.length > 220 || !SLUG_RE.test(slug)) {
    showNotFound('ลิงก์สินค้าไม่ถูกต้อง กรุณาเลือกสินค้าจากหน้ารายการ');
    return;
  }
  try {
    const { data } = await api.get(`/api/v1/products/${encodeURIComponent(slug)}`);
    renderProduct(data);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      showNotFound('สินค้านี้อาจหยุดจำหน่ายแล้ว หรือลิงก์ไม่ถูกต้อง');
      return;
    }
    main.removeAttribute('aria-busy');
    render(main, h('div', { class: 'ed-wrap pd__missing' }, errorState(error, () => window.location.reload())));
  }
}

load();
