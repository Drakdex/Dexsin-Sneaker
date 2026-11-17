/**
 * public/assets/js/pages/design-system.js — Design System v2 (Editorial) showcase
 *   - ฉากแรก: สไลด์รองเท้าแนะนำ 3 รุ่น (ภาพวาดลายเส้นแทนภาพถ่าย)
 *   - Studio: ข้อมูลสี/ไซซ์/สต็อกจริงจาก GET /api/v1/products/:slug
 *   - Product grid: สินค้าจริงจาก GET /api/v1/products
 *   - สาธิตปุ่ม ฟอร์ม การแจ้งเตือน และม่านเปลี่ยนหน้า
 */

import { api } from '../core/api.js';
import { h, qs, qsa, render, formatTHB } from '../core/dom.js';
import { sneakerLineSvg, silhouetteFor } from '../core/sneaker-art.js';
import { initEditorial, playCurtain, initTilt3d, initReveal } from '../core/editorial-motion.js';
import { checkValue } from '../core/forms.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- hero
const HERO = [
  { brand: 'Nike', name: 'Air Force 1 ’07', slug: 'nike-air-force-1-07', price: 3900, hex: '#ECE7DD', silhouette: 'low', material: 'หนัง, พื้นยาง', lead: 'ทรงคลาสสิกที่ยืนระยะมากว่าสี่ทศวรรษ หนังเต็มแผ่น พื้นคัพโซลหนักแน่น' },
  { brand: 'Jordan', name: 'Air Jordan 1 High', slug: 'air-jordan-1-retro-high-og', price: 6500, hex: '#B91C1C', silhouette: 'high', material: 'หนัง, พื้นยาง', lead: 'หุ้มข้อสูง สีดำแดงต้นฉบับจากคอร์ทบาส รองเท้าที่เปลี่ยนวัฒนธรรมสนีกเกอร์' },
  { brand: 'Timberland', name: '6-Inch Premium', slug: 'timberland-6-inch-premium-boot', price: 7900, hex: '#C68E3F', silhouette: 'boot', material: 'หนังนูบัค, พื้นยางลายดอก', lead: 'หนังนูบัคกันน้ำ พื้นลายดอกยึดเกาะ บู๊ตที่ใส่ได้ทั้งในเมืองและนอกเมือง' },
];
let heroIndex = 0;
let heroBusy = false;

function heroArt(item) {
  return sneakerLineSvg({ hex: item.hex, silhouette: item.silhouette, paper: '#0E0E10', title: `ภาพวาดแทนภาพถ่าย: ${item.brand} ${item.name}` });
}

function setHero(i, { animate = true } = {}) {
  if (heroBusy) return;
  const item = HERO[(i + HERO.length) % HERO.length];
  heroIndex = HERO.indexOf(item);
  const root = qs('[data-hero]');
  const apply = () => {
    render(qs('[data-hero-shoe]'), heroArt(item));
    qs('[data-hero-brand]').textContent = item.brand;
    qs('[data-hero-name]').textContent = item.name;
    qs('[data-hero-lead]').textContent = item.lead;
    qs('[data-hero-price]').textContent = formatTHB(item.price);
    qs('[data-hero-material]').textContent = item.material;
    qs('[data-hero-index]').textContent = String(heroIndex + 1).padStart(2, '0');
    const link = qs('[data-hero-link]');
    link.href = `/product?slug=${encodeURIComponent(item.slug)}`;
  };
  if (!animate || reduced) { apply(); return; }
  heroBusy = true;
  root.classList.add('is-swapping');
  setTimeout(() => {
    apply();
    root.classList.remove('is-swapping');
    root.classList.add('is-arriving');
    setTimeout(() => { root.classList.remove('is-arriving'); heroBusy = false; }, 900);
  }, 520);
}

function initHero() {
  qs('[data-hero-total]').textContent = String(HERO.length).padStart(2, '0');
  setHero(0, { animate: false });
  qs('[data-hero-prev]').addEventListener('click', () => setHero(heroIndex - 1));
  qs('[data-hero-next]').addEventListener('click', () => setHero(heroIndex + 1));
  qs('[data-hero]').addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea')) return;
    if (e.key === 'ArrowRight') setHero(heroIndex + 1);
    if (e.key === 'ArrowLeft') setHero(heroIndex - 1);
  });
  if (!reduced) requestAnimationFrame(() => qs('[data-hero]').classList.add('is-ready'));
  else qs('[data-hero]').classList.add('is-ready');
}

// ---------------------------------------------------------------- studio (ข้อมูลจริง)
const STUDIO_SLUG = 'air-jordan-1-retro-high-og';
const LAYERS = [['shadow', -20], ['sole', 0], ['upper', 26], ['detail', 46]];

function studioArt(product, color) {
  const silhouette = silhouetteFor(product);
  return h('div', { class: 'dsx-layers', role: 'img', 'aria-label': `ภาพวาดซ้อนชั้นแทนภาพถ่าย: ${product.name} สี ${color.name}` },
    LAYERS.map(([layer, z]) => h('div', { class: 'dsx-layer', style: { '--z': `${z}px` } },
      sneakerLineSvg({ hex: color.hex, silhouette, layers: [layer], paper: '#0D0D0F' }))));
}

function initStudioTilt() {
  const stage = qs('[data-studio-stage]');
  if (reduced || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  stage.addEventListener('pointermove', (e) => {
    const r = stage.getBoundingClientRect();
    stage.style.setProperty('--ry', `${(((e.clientX - r.left) / r.width) - 0.5) * 36}deg`);
    stage.style.setProperty('--rx', `${(0.5 - ((e.clientY - r.top) / r.height)) * 14}deg`);
  });
  stage.addEventListener('pointerleave', () => { stage.style.setProperty('--ry', '0deg'); stage.style.setProperty('--rx', '0deg'); });
}

async function initStudio() {
  initStudioTilt();
  const status = qs('[data-studio-status]');
  let product;
  try {
    ({ data: product } = await api.get(`/api/v1/products/${STUDIO_SLUG}`));
  } catch (error) {
    render(qs('[data-studio-shoe]'), sneakerLineSvg({ hex: '#B91C1C', silhouette: 'high', paper: '#0D0D0F' }));
    status.textContent = `โหลดข้อมูลสินค้าไม่สำเร็จ: ${error.message}`;
    qs('[data-studio-colors]').hidden = true;
    qs('[data-studio-sizes]').hidden = true;
    return;
  }
  const colorsBox = qs('[data-studio-colors]');
  const sizesBox = qs('[data-studio-sizes]');
  let current = null;
  sizesBox.addEventListener('change', (e) => {
    const s = current && current.sizes.find((x) => String(x.variantId) === e.target.value);
    if (!s) return;
    status.textContent = s.stock === 'low_stock' ? `EU ${s.eu} เหลือ ${s.remaining} คู่ · SKU ${s.sku}` : `EU ${s.eu} มีสินค้า · SKU ${s.sku}`;
  });
  const showColor = (color) => {
    current = color;
    qs('[data-studio-color-name]').textContent = color.name;
    render(qs('[data-studio-shoe]'), studioArt(product, color));
    render(sizesBox, sizesBox.querySelector('legend'), color.sizes.map((s) => {
      const id = `st-size-${s.variantId}`;
      return h('div', { class: 'ed-size' },
        h('input', { type: 'radio', name: 'size', id, value: String(s.variantId), disabled: s.stock === 'out_of_stock' }),
        h('label', { for: id, class: s.stock === 'low_stock' ? 'is-low' : null }, String(s.eu),
          h('small', {}, s.stock === 'out_of_stock' ? 'หมด' : s.stock === 'low_stock' ? `เหลือ ${s.remaining}` : '')));
    }));
    status.textContent = 'เลือกไซซ์เพื่อดูสถานะสินค้า';
  };
  render(colorsBox, colorsBox.querySelector('legend'), product.colors.map((c, i) => h('div', { class: 'ed-swatch' },
    h('input', { type: 'radio', name: 'color', id: `st-color-${c.id}`, value: c.code, checked: i === 0, 'aria-label': c.name, on: { change: () => showColor(c) } }),
    h('label', { for: `st-color-${c.id}`, style: { '--swatch': c.hex || '#777' }, title: c.name }))));
  showColor(product.colors[0]);
}

// ---------------------------------------------------------------- collection grid (ข้อมูลจริง)
function tile(p, i) {
  const color = p.colors[0] || {};
  const tags = [];
  if (p.badges.isNew) tags.push(h('span', { class: 'ed-tag ed-tag--accent' }, 'มาใหม่'));
  if (p.price.discountPercent > 0) tags.push(h('span', { class: 'ed-tag ed-tag--sale' }, `ลด ${p.price.discountPercent}%`));
  if (p.badges.bestSeller) tags.push(h('span', { class: 'ed-tag' }, 'ขายดี'));
  return h('a', { class: `ed-tile dsx-tile dsx-tile--${i}`, href: `/product?slug=${encodeURIComponent(p.slug)}`, 'data-tilt3d': true, 'data-cinematic': true, 'data-reveal': true },
    h('div', { class: 'ed-tile__media' },
      h('div', { class: 'ed-plinth', 'data-tilt3d-target': true },
        h('div', { class: 'ed-plinth__art' },
          p.image ? h('img', { src: p.image.url, alt: p.name, loading: 'lazy' })
            : sneakerLineSvg({ hex: color.hex, silhouette: silhouetteFor(p), paper: '#0D0D0F', title: `ภาพวาดแทนภาพถ่าย: ${p.name}` })),
        p.image ? null : h('span', { class: 'ed-plinth__note' }, 'ภาพตัวอย่าง'),
        h('span', { class: 'ed-tile__view' }, 'ดูสินค้า'))),
    h('div', { class: 'ed-tile__info' },
      h('span', { class: 'ed-tile__brand' }, p.brand.name, tags.length ? h('span', { class: 'dsx-tile__tags' }, tags) : null),
      h('span', { class: 'ed-tile__name' }, p.name),
      h('span', { class: 'ed-price' }, formatTHB(p.price.effective), p.price.sale !== null ? h('s', {}, formatTHB(p.price.base)) : null)));
}

async function initCollection() {
  const grid = qs('[data-collection]');
  try {
    const { data } = await api.get('/api/v1/products', { query: { sort: 'featured', limit: 5 } });
    render(grid, data.map(tile));
    initTilt3d(grid, { max: 6 });
    initReveal(grid);
  } catch (error) {
    render(grid, h('p', { class: 'ed-caption', role: 'alert' }, `โหลดสินค้าไม่สำเร็จ: ${error.message}`));
  }
}

// ---------------------------------------------------------------- demos
let toastTimer = 0;
function toast(message) {
  const el = qs('[data-toast]');
  el.textContent = message;
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('is-shown'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.classList.remove('is-shown'); setTimeout(() => { el.hidden = true; }, 500); }, 2800);
}

function initDemos() {
  qs('[data-demo-curtain]').addEventListener('click', () => playCurtain());
  qs('[data-demo-toast]').addEventListener('click', () => toast('เพิ่มลงรายการโปรดแล้ว — ตัวอย่างการแจ้งเตือน'));
  qs('[data-demo-busy]').addEventListener('click', (e) => {
    const b = e.currentTarget;
    b.setAttribute('aria-busy', 'true');
    setTimeout(() => { b.removeAttribute('aria-busy'); toast('บันทึกแล้ว — ตัวอย่างสถานะกำลังทำงาน'); }, 1400);
  });
  const form = qs('[data-demo-form]');
  const input = qs('#demo-email');
  const error = qs('#demo-email-error');
  const validate = () => {
    const msg = checkValue(input.value, { required: true, type: 'email', maxLength: 254 }, 'อีเมล');
    error.textContent = msg || '';
    input.setAttribute('aria-invalid', String(!!msg));
    return !msg;
  };
  input.addEventListener('blur', () => { if (input.value) validate(); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (validate()) toast(`รูปแบบอีเมล ${input.value.trim()} ถูกต้อง`);
    else input.focus();
  });
}

initEditorial();
initHero();
initStudio();
initCollection();
initDemos();
qsa('a[href="/design-system"]').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()));
