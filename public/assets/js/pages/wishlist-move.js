/**
 * public/assets/js/pages/wishlist-move.js — ย้ายสินค้าจากรายการโปรดไปตะกร้า (หน้าบัญชี)
 *   รายการโปรดเก็บระดับสินค้า (ไม่มีสี/ไซซ์) → เปิด dialog ให้เลือกสี × ไซซ์ × จำนวน ก่อน
 *   GET /api/v1/products/:slug (ตัวเลือก + สต็อกล่าสุด) → POST /api/v1/cart/items
 *   → (ถ้าเลือก) DELETE /api/v1/account/wishlist/:productId
 *   server ตรวจสต็อก/จำนวนสูงสุดซ้ำเสมอ — ถ้าไม่ผ่านแสดงข้อความใน dialog แล้วโหลดตัวเลือกใหม่
 */

import { api, ApiError } from '../core/api.js';
import { h, qs, render } from '../core/dom.js';
import { toast, setBusy, openModal } from '../core/ui.js';
import { loadPublicSettings } from '../core/site.js';
import { loginUrl } from '../core/session.js';
import { bumpCart, money } from '../core/commerce.js';

let seq = 0;

/**
 * @param {{ productId: number, slug: string, name: string }} item  แถวจาก GET /account/wishlist
 * @param {{ onDone?: () => void }} [options]  เรียกหลังเพิ่มลงตะกร้าสำเร็จ (โหลดรายการโปรดใหม่)
 */
export function openMoveToCart(item, { onDone = () => {} } = {}) {
  seq += 1;
  const titleId = `wm-title-${seq}`;
  const state = { product: null, color: null, size: null, qty: 1, maxQty: 5, done: false };

  const body = h('div', { class: 'dx-modal__body cx-move' }, h('p', { class: 'cx-hint', role: 'status' }, 'กำลังโหลดตัวเลือกสินค้า…'));
  const errorBox = h('p', { class: 'ed-error', role: 'alert' });
  const removeBox = h('input', { type: 'checkbox', name: 'removeFromWishlist', checked: true });
  const submit = h('button', { type: 'submit', class: 'dx-btn dx-btn--primary', disabled: true }, 'เพิ่มลงตะกร้า');
  const cancel = h('button', { type: 'button', class: 'dx-btn dx-btn--ghost' }, 'ยกเลิก');
  const form = h('form', { novalidate: true },
    h('div', { class: 'dx-modal__head' }, h('h3', { id: titleId }, `ย้ายไปตะกร้า: ${item.name}`)),
    body,
    h('div', { class: 'dx-modal__body cx-move__opts' },
      h('label', { class: 'ed-check' }, removeBox, h('span', {}, 'นำออกจากรายการโปรดเมื่อเพิ่มลงตะกร้าแล้ว')),
      errorBox),
    h('div', { class: 'dx-modal__foot' }, cancel, submit));
  const dialog = h('dialog', { class: 'dx-modal', 'aria-labelledby': titleId }, form);

  const showError = (message) => { errorBox.textContent = message || ''; };
  cancel.addEventListener('click', () => dialog.close('cancel'));
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close('cancel'); });
  dialog.addEventListener('close', () => {
    const back = dialog.__returnFocus;
    dialog.remove();
    if (back && back.isConnected && typeof back.focus === 'function') back.focus();
    if (state.done) onDone();
  });

  // ---------------------------------------------------------------- ตัวเลือก
  const sellable = (s) => s.stock !== 'out_of_stock';
  const limitFor = (size) => Math.max(1, Math.min(state.maxQty, size && size.remaining ? Number(size.remaining) : state.maxQty));

  function renderQty() {
    const select = qs('select[name="quantity"]', body);
    if (!select) return;
    const max = limitFor(state.size);
    state.qty = Math.min(state.qty, max);
    render(select, Array.from({ length: max }, (_, i) => h('option', { value: String(i + 1), selected: i + 1 === state.qty }, `${i + 1} คู่`)));
  }

  function renderSizes() {
    const box = qs('[data-move-sizes]', body);
    const legend = h('legend', {}, `ไซซ์ (EU) · สี ${state.color.name}`);
    const sizes = state.color.sizes;
    if (!sizes.length) { render(box, legend, h('p', { class: 'cx-hint' }, 'สีนี้ยังไม่มีไซซ์ที่เปิดขาย')); return; }
    render(box, legend, sizes.map((s) => {
      const id = `wm-size-${seq}-${s.variantId}`;
      const note = s.stock === 'out_of_stock' ? 'หมด' : s.stock === 'low_stock' ? `เหลือ ${s.remaining}` : 'มีสินค้า';
      return h('div', { class: 'ed-size' },
        h('input', {
          type: 'radio', name: 'size', id, value: String(s.variantId), disabled: !sellable(s),
          checked: state.size && state.size.variantId === s.variantId,
          'aria-label': `EU ${s.eu} ${note}`,
          on: { change: () => { state.size = s; showError(''); renderQty(); updateSubmit(); } },
        }),
        h('label', { for: id, class: s.stock === 'low_stock' ? 'is-low' : null }, String(s.eu), h('small', {}, note)));
    }));
  }

  function selectColor(color) {
    state.color = color;
    if (state.size && !color.sizes.some((s) => s.variantId === state.size.variantId)) state.size = null;
    qs('[data-move-color-name]', body).textContent = `${color.name}${color.stockStatus === 'out_of_stock' ? ' (หมดทุกไซซ์)' : ''}`;
    renderSizes();
    renderQty();
    updateSubmit();
  }

  function updateSubmit() {
    submit.disabled = !state.product || !state.size || !sellable(state.size);
  }

  function renderOptions() {
    const p = state.product;
    const colors = p.colors || [];
    if (!colors.some((c) => c.sizes.some(sellable))) {
      render(body, h('p', {}, 'สินค้านี้หมดทุกสีทุกไซซ์ในตอนนี้'),
        h('p', { class: 'cx-hint' }, 'เก็บไว้ในรายการโปรดก่อน แล้วกลับมาดูใหม่เมื่อร้านเติมสต็อก'));
      state.size = null;
      updateSubmit();
      return;
    }
    const keep = state.color && colors.find((c) => c.id === state.color.id);
    const initial = keep || colors.find((c) => c.sizes.some(sellable)) || colors[0];
    render(body,
      h('p', { class: 'cx-move__price' }, money(p.price.effective),
        p.price.sale !== null && p.price.sale < p.price.base ? h('s', {}, money(p.price.base)) : null),
      h('fieldset', { class: 'ed-swatches cx-move__colors' },
        h('legend', {}, 'สี · ', h('span', { 'data-move-color-name': '' }, '')),
        colors.map((c) => {
          const id = `wm-color-${seq}-${c.id}`;
          return h('div', { class: ['ed-swatch', c.stockStatus === 'out_of_stock' ? 'is-out' : null] },
            h('input', {
              type: 'radio', name: 'color', id, value: c.code, checked: c === initial,
              'aria-label': `${c.name}${c.stockStatus === 'out_of_stock' ? ' (หมด)' : ''}`,
              on: { change: () => selectColor(c) },
            }),
            h('label', { for: id, title: c.name, style: { '--swatch': c.hex || '#777' } }));
        })),
      h('fieldset', { class: 'ed-sizes cx-move__sizes', 'data-move-sizes': '' }),
      h('div', { class: 'ed-field cx-move__qty' },
        h('label', { class: 'ed-label', for: `wm-qty-${seq}` }, 'จำนวน'),
        h('select', { class: 'ed-select', id: `wm-qty-${seq}`, name: 'quantity', on: { change: (e) => { state.qty = Number(e.target.value) || 1; } } })));
    selectColor(initial);
  }

  async function loadOptions() {
    render(body, h('p', { class: 'cx-hint', role: 'status' }, 'กำลังโหลดตัวเลือกสินค้า…'));
    submit.disabled = true;
    try {
      const [{ data }, settings] = await Promise.all([
        api.get(`/api/v1/products/${encodeURIComponent(item.slug)}`),
        loadPublicSettings(),
      ]);
      const max = Number(settings['order.max_qty_per_item']);
      state.maxQty = Number.isInteger(max) && max > 0 ? Math.min(max, 10) : 5;
      state.product = data;
      if (state.size) {
        // หลังโหลดใหม่: ใช้ข้อมูลสต็อกล่าสุดของไซซ์เดิม (ถ้ายังมีขาย)
        const fresh = data.colors.flatMap((c) => c.sizes).find((s) => s.variantId === state.size.variantId);
        state.size = fresh && sellable(fresh) ? fresh : null;
      }
      renderOptions();
    } catch (error) {
      state.product = null;
      const retry = h('button', { class: 'ed-link', type: 'button', on: { click: loadOptions } }, 'ลองใหม่');
      render(body, h('p', { class: 'acct__empty' },
        error instanceof ApiError && error.status === 404 ? 'สินค้านี้หยุดจำหน่ายแล้ว ' : `โหลดตัวเลือกไม่สำเร็จ: ${error.message} `,
        error instanceof ApiError && error.status === 404 ? null : retry));
    }
  }

  // ---------------------------------------------------------------- ส่ง
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError('');
    if (!state.size) { showError('กรุณาเลือกไซซ์'); return; }
    if (submit.getAttribute('aria-busy') === 'true') return;
    setBusy(submit, true);
    const label = `${item.name} · ${state.color.name} · EU ${state.size.eu} × ${state.qty}`;
    try {
      const { data } = await api.post('/api/v1/cart/items', { variantId: state.size.variantId, quantity: state.qty });
      bumpCart(data.count);
      state.done = true;
      let removeFailed = false;
      if (removeBox.checked) {
        try { await api.del(`/api/v1/account/wishlist/${item.productId}`); } catch { removeFailed = true; }
      }
      dialog.close('ok');
      toast({ type: 'success', title: 'เพิ่มลงตะกร้าแล้ว', message: `${label} — ดูตะกร้าได้ที่ไอคอนถุงด้านบน` });
      if (removeFailed) toast({ type: 'warning', title: 'ยังไม่ได้นำออกจากรายการโปรด', message: 'กด "นำออก" ที่รายการนั้นอีกครั้งได้' });
    } catch (error) {
      setBusy(submit, false);
      if (error instanceof ApiError && error.status === 401) { window.location.assign(loginUrl('/account#wishlist')); return; }
      showError(error.message || 'เพิ่มลงตะกร้าไม่สำเร็จ');
      // สต็อก/จำนวนสูงสุดเปลี่ยน → โหลดตัวเลือกล่าสุดให้เลือกใหม่
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) await loadOptions();
      updateSubmit();
    }
  });

  document.body.append(dialog);
  openModal(dialog);
  loadOptions();
  return dialog;
}
