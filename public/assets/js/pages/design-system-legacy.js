/**
 * public/assets/js/pages/design-system.js
 * ---------------------------------------------------------------------------
 * ทำให้ทุกปุ่มในหน้า /design-system ทำงานจริง และใช้ core modules เหมือนหน้าจริง
 */

import { h, qs, qsa, render, formatTHB, discountPercent } from '../core/dom.js';
import { api, ApiError } from '../core/api.js';
import { toast, withBusy, initModals, confirmModal, skeletonCards } from '../core/ui.js';
import { enableLiveValidation, validateForm, formValues } from '../core/forms.js';
import { initTilt } from '../core/motion.js';

// ---------------------------------------------------------------- contrast (WCAG)
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

function initSwatches() {
  for (const btn of qsa('.ds-swatch')) {
    const { hex, name, role } = btn.dataset;
    const copyValue = btn.dataset.copy || hex;
    const ratio = contrast(hex, '#080808');
    btn.style.setProperty('--swatch', hex);
    btn.setAttribute('aria-label', `${name} ${copyValue} — คลิกเพื่อคัดลอก`);
    render(btn,
      h('span', { class: 'ds-swatch__chip', 'aria-hidden': 'true' }),
      h('span', { class: 'ds-swatch__name' }, name),
      h('span', { class: 'ds-swatch__hex' }, copyValue),
      h('span', { class: 'ds-swatch__role' }, role),
      !('text' in btn.dataset) ? h('span', { class: 'ds-swatch__ratio' }, 'สีพื้น/เส้น')
        : h('span', { class: ['ds-swatch__ratio', ratio >= 4.5 ? 'is-pass' : 'is-fail'] }, `${ratio.toFixed(2)} : 1 ${ratio >= 4.5 ? 'AA' : 'ใช้กับข้อความใหญ่/พื้นเท่านั้น'}`));
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(copyValue);
        toast({ type: 'success', title: 'คัดลอกแล้ว', message: `${name} ${copyValue}` });
      } catch {
        toast({ type: 'warning', title: 'คัดลอกอัตโนมัติไม่ได้', message: `เลือกข้อความ ${copyValue} แล้วคัดลอกเอง` });
      }
    });
  }
}

// ---------------------------------------------------------------- buttons
const TOASTS = {
  success: { title: 'บันทึกแล้ว', message: 'ข้อมูลของคุณถูกบันทึกเรียบร้อย' },
  error: { title: 'ชำระเงินไม่สำเร็จ', message: 'บัตรถูกปฏิเสธ ลองช่องทางอื่นหรือติดต่อธนาคาร' },
  warning: { title: 'สินค้าเหลือน้อย', message: 'ไซซ์ EU 42 เหลือ 1 คู่ในสต็อก' },
  info: { title: 'ยังไม่เปิดใช้งาน', message: 'ฟังก์ชันนี้จะเชื่อมกับระบบจริงใน Phase ถัดไป' },
};

function initButtons() {
  qsa('[data-demo-toast]').forEach((btn) => {
    btn.addEventListener('click', () => toast({ type: btn.dataset.demoToast, ...TOASTS[btn.dataset.demoToast] }));
  });
  qsa('[data-demo-busy]').forEach((btn) => {
    btn.addEventListener('click', () => withBusy(btn, async () => {
      await new Promise((r) => setTimeout(r, 1400));
      toast({ type: 'success', title: `${btn.textContent.trim()} เรียบร้อย`, message: 'ตัวอย่างสถานะกำลังโหลด 1.4 วินาที' });
    }));
  });
  qsa('[data-demo-confirm]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ok = await confirmModal({
        title: 'ลบออกจากตะกร้า?',
        message: "Nike Air Force 1 '07 สี White ไซซ์ EU 42 จะถูกนำออกจากตะกร้า",
        confirmText: 'ลบออก',
        danger: true,
      });
      toast(ok ? { type: 'success', title: 'ลบออกจากตะกร้าแล้ว' } : { type: 'info', title: 'ยกเลิกการลบ' });
    });
  });
  document.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-wishlist]');
    if (!btn) return;
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'นำออกจากรายการโปรด' : 'เพิ่มในรายการโปรด');
    toast({ type: on ? 'success' : 'info', title: on ? 'เพิ่มในรายการโปรดแล้ว' : 'นำออกจากรายการโปรดแล้ว', timeout: 2500 });
  });
  const modal = qs('#demo-modal');
  if (modal) {
    modal.addEventListener('close', () => {
      if (modal.returnValue === 'confirm') toast({ type: 'success', title: 'ยืนยันการจองแล้ว', message: 'ตัวอย่าง — ระบบจองจริงอยู่ใน Phase 7' });
    });
  }
  initModals();
}

// ---------------------------------------------------------------- form
function initForm() {
  const form = qs('[data-demo-form]');
  if (!form) return;
  enableLiveValidation(form);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!validateForm(form)) {
      toast({ type: 'error', title: 'ข้อมูลยังไม่ครบ', message: 'แก้ไขช่องที่มีข้อความสีแดงแล้วลองอีกครั้ง' });
      return;
    }
    const values = formValues(form);
    toast({ type: 'success', title: 'ข้อมูลถูกต้องทั้งหมด', message: `${values.first_name} (${values.email}) — ยังไม่บันทึก ฟอร์มจริงอยู่ใน Phase 6` });
  });
  form.addEventListener('reset', () => {
    qsa('[aria-invalid]', form).forEach((el) => el.removeAttribute('aria-invalid'));
    qsa('.dx-error', form).forEach((el) => { el.textContent = ''; });
  });
}

// ---------------------------------------------------------------- picker (สี / ไซซ์ / จำนวน)
function initPicker() {
  const form = qs('[data-picker]');
  if (!form) return;
  qsa('.dx-swatch input', form).forEach((input) => {
    input.nextElementSibling.style.setProperty('--swatch', input.dataset.hex);
  });
  const qtyBox = qs('[data-qty]', form);
  const qty = qs('input', qtyBox);
  const min = Number(qtyBox.dataset.min);
  const max = Number(qtyBox.dataset.max);
  const dec = qs('[data-qty-dec]', qtyBox);
  const inc = qs('[data-qty-inc]', qtyBox);

  const update = () => {
    let n = Math.round(Number(qty.value));
    if (!Number.isFinite(n)) n = min;
    n = Math.min(max, Math.max(min, n));
    qty.value = String(n);
    dec.disabled = n <= min;
    inc.disabled = n >= max;
    const color = (qs('input[name="color"]:checked', form) || {}).value || '-';
    const size = (qs('input[name="size"]:checked', form) || {}).value || 'ยังไม่เลือกไซซ์';
    qs('[data-picked-color]', form).textContent = color;
    qs('[data-picked-summary]', form).textContent = `${color}, ${size}, ${n} คู่`;
  };
  dec.addEventListener('click', () => { qty.value = Number(qty.value) - 1; update(); });
  inc.addEventListener('click', () => {
    if (Number(qty.value) >= max) toast({ type: 'warning', title: `สั่งได้สูงสุด ${max} คู่ต่อรายการ` });
    qty.value = Number(qty.value) + 1;
    update();
  });
  form.addEventListener('change', update);
  qty.addEventListener('blur', update);
  update();
}

// ---------------------------------------------------------------- product cards (ข้อมูลตัวอย่างจาก seed.sql)
const SAMPLE_PRODUCTS = [
  { brand: 'Nike', name: "Nike Air Force 1 '07", base: 3900, sale: null, colors: ['#F5F5F5', '#111111'], badges: [['best', 'ขายดี']] },
  { brand: 'Adidas', name: 'Adidas Samba OG', base: 3800, sale: 3400, colors: ['#FAFAFA', '#0A0A0A'], badges: [['sale', null]] },
  { brand: 'ASICS', name: 'ASICS GEL-KAYANO 14', base: 5800, sale: null, colors: ['#C0C0C0'], badges: [['new', 'ใหม่'], ['low', 'เหลือ 2 คู่']] },
  { brand: 'Timberland', name: 'Timberland 6-Inch Premium Boot', base: 7900, sale: null, colors: ['#C68E3F'], badges: [['out', 'สินค้าหมด']], soldOut: true },
];

const HEART = () => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.8');
  path.setAttribute('stroke-linejoin', 'round');
  path.setAttribute('d', 'M12 20.5s-7.5-4.4-9.3-9.2C1.4 7.6 3.8 4 7.4 4c2 0 3.4 1.1 4.6 2.6C13.2 5.1 14.6 4 16.6 4c3.6 0 6 3.6 4.7 7.3-1.8 4.8-9.3 9.2-9.3 9.2z');
  svg.append(path);
  return svg;
};

function productCard(p) {
  const off = discountPercent(p.base, p.sale);
  return h('article', { class: ['dx-product-card', p.soldOut ? 'is-soldout' : null], 'data-tilt': true },
    h('div', { class: 'dx-product-card__stage dx-frame' },
      h('div', { class: 'dx-product-card__badges' },
        p.badges.map(([kind, label]) => h('span', { class: ['dx-badge', `dx-badge--${kind}`] },
          kind === 'best' ? h('span', { class: 'dx-sparkle', 'aria-hidden': 'true' }) : null,
          kind === 'sale' ? `ลด ${off}%` : label))),
      h('div', { class: 'dx-product-card__placeholder' },
        h('img', { src: '/assets/images/brand/mark-shoe.png', alt: '', width: 277, height: 255, loading: 'lazy' }),
        h('span', {}, 'ยังไม่มีรูปสินค้า')),
      h('span', { class: 'dx-glare', 'aria-hidden': 'true' })),
    h('button', { type: 'button', class: 'dx-icon-btn dx-product-card__wish', 'aria-pressed': 'false', 'aria-label': 'เพิ่มในรายการโปรด', 'data-wishlist': true }, HEART()),
    h('div', { class: 'dx-product-card__body' },
      h('span', { class: 'dx-product-card__brand' }, p.brand),
      h('h4', { class: 'dx-product-card__name' }, p.name),
      h('div', { class: 'dx-product-card__meta' },
        h('p', { class: 'dx-price' },
          h('span', { class: 'dx-price__now' }, formatTHB(p.sale ?? p.base)),
          p.sale ? h('span', { class: 'dx-price__was' }, formatTHB(p.base)) : null),
        h('span', { class: 'dx-product-card__colors', 'aria-label': `${p.colors.length} สี` },
          p.colors.map((c) => h('i', { style: { '--swatch': c } })),
          p.colors.length > 1 ? `${p.colors.length} สี` : null))));
}

function initCards() {
  const grid = qs('[data-cards]');
  if (!grid) return;
  const show = () => { render(grid, SAMPLE_PRODUCTS.map(productCard)); initTilt(grid); };
  show();
  const btn = qs('[data-demo-skeleton]');
  btn.addEventListener('click', () => withBusy(btn, async () => {
    grid.setAttribute('aria-busy', 'true');
    render(grid, skeletonCards(SAMPLE_PRODUCTS.length));
    await new Promise((r) => setTimeout(r, 1800));
    grid.removeAttribute('aria-busy');
    show();
  }));
}

// ---------------------------------------------------------------- live API health
async function loadHealth() {
  const box = qs('[data-health]');
  if (!box) return;
  const status = qs('[data-health-status]', box);
  const list = qs('[data-health-list]', box);
  const btn = qs('[data-health-refresh]', box);
  const row = (k, v) => [h('dt', {}, k), h('dd', {}, v)];

  await withBusy(btn, async () => {
    status.className = 'dx-status dx-status--loading';
    status.textContent = 'กำลังตรวจสอบ…';
    let data;
    try {
      ({ data } = await api.get('/api/v1/health', { timeoutMs: 8000 }));
    } catch (error) {
      if (error instanceof ApiError && error.payload && error.payload.data) {
        data = error.payload.data;
      } else {
        status.className = 'dx-status dx-status--error';
        status.textContent = error.message;
        render(list);
        return;
      }
    }
    const db = data.database || {};
    const ok = data.status === 'ok';
    status.className = `dx-status ${ok ? 'dx-status--ok' : 'dx-status--warn'}`;
    status.textContent = ok ? 'ระบบพร้อมใช้งาน' : 'ระบบทำงานไม่ครบ';
    render(list,
      row('เวอร์ชันแอป', data.app ? data.app.version : '-'),
      row('ฐานข้อมูล', db.connected ? `เชื่อมต่อแล้ว (${db.latencyMs} ms)` : `เชื่อมต่อไม่ได้ (${db.error || '-'})`),
      row('Schema', db.schema ? `${db.schema.current || '-'}${db.schema.ok ? '' : ` — ต้องการ ${db.schema.required}`}` : '-'));
  });
}

// ---------------------------------------------------------------- boot
initSwatches();
initButtons();
initForm();
initPicker();
initCards();
loadHealth();
qs('[data-health-refresh]').addEventListener('click', loadHealth);
