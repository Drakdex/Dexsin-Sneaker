/**
 * public/assets/js/pages/home.js — หน้าแรก (Phase 5 · Editorial v2)
 * ข้อมูลทั้งหมดจาก GET /api/v1/catalog/home
 *   รองเท้าแนะนำ (ฉากแรก) · แบนเนอร์ · โปรโมชั่น (คัดลอกโค้ด) · หมวดหมู่ · มาใหม่ · ขายดี · แบรนด์
 */

import { api } from '../core/api.js';
import { h, qs, render, formatTHB } from '../core/dom.js';
import { toast, skeletonCards } from '../core/ui.js';
import { initSite } from '../core/site.js';
import { productCard, productUrl, shopUrl, errorState } from '../core/catalog-ui.js';
import { sneakerLineSvg, silhouetteFor } from '../core/sneaker-art.js';
import { initEditorial, initTilt3d } from '../core/editorial-motion.js';
import { initAura, initSpotlight, startParticles, indexItems } from '../core/aura.js';

initSite();
initEditorial();
initAura();
startParticles(qs('[data-particles]'));

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const thDate = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeZone: 'Asia/Bangkok' });
const CATEGORY_SILHOUETTE = { lifestyle: 'low', basketball: 'high', running: 'runner', sportstyle: 'runner', streetwear: 'high', 'boots-outdoor': 'boot' };

// ---------------------------------------------------------------- hero: รองเท้าแนะนำ
const hero = { root: qs('[data-hero]'), items: [], index: 0, busy: false };

function heroArt(p, { mirror = false } = {}) {
  if (p.image) return h('img', { src: p.image.url, alt: mirror ? '' : p.name, decoding: 'async' });
  const c = p.colors[0] || {};
  return sneakerLineSvg({ hex: c.hex, silhouette: silhouetteFor(p), paper: '#0E0D14', title: mirror ? '' : `ภาพวาดแทนภาพถ่าย: ${p.name}` });
}

function applyHero(p) {
  render(qs('[data-hero-shoe]'), heroArt(p));
  render(qs('[data-hero-reflect]'), heroArt(p, { mirror: true })); // เงาสะท้อนบนพื้นมันวาว (aria-hidden)
  qs('[data-hero-brand]').textContent = p.brand.name;
  qs('[data-hero-name]').textContent = p.name;
  qs('[data-hero-lead]').textContent = p.shortDescription || '';
  render(qs('[data-hero-price]'), formatTHB(p.price.effective), p.price.sale !== null ? h('s', { class: 'ed-caption' }, ` ${formatTHB(p.price.base)}`) : null);
  qs('[data-hero-colors]').textContent = p.colors.map((c) => c.name).join(', ') || '-';
  qs('[data-hero-index]').textContent = String(hero.index + 1).padStart(2, '0');
  const link = qs('[data-hero-link]');
  link.href = productUrl(p.slug);
  link.setAttribute('aria-label', `ดูรายละเอียด ${p.name}`);
  qs('[data-hero-note]').hidden = !!p.image;
}

function selectHero(i) {
  if (hero.busy || !hero.items.length) return;
  hero.index = (i + hero.items.length) % hero.items.length;
  const p = hero.items[hero.index];
  if (reduced) { applyHero(p); return; }
  hero.busy = true;
  hero.root.classList.add('is-swapping');
  setTimeout(() => {
    applyHero(p);
    hero.root.classList.remove('is-swapping');
    hero.root.classList.add('is-arriving');
    setTimeout(() => { hero.root.classList.remove('is-arriving'); hero.busy = false; }, 900);
  }, 520);
}

function renderHero(data) {
  hero.items = (data.featured.length ? data.featured : data.newArrivals).slice(0, 5);
  hero.root.removeAttribute('aria-busy');
  if (!hero.items.length) {
    qs('[data-hero-name]').textContent = 'ยังไม่มีสินค้าวางจำหน่าย';
    qs('[data-hero-lead]').textContent = 'เมื่อร้านเพิ่มสินค้าในระบบ รองเท้าแนะนำจะแสดงที่นี่';
    qs('[data-hero-side]').hidden = true;
    qs('[data-hero-link]').hidden = true;
    qs('[data-hero-note]').hidden = true;
    hero.root.classList.add('is-ready');
    return;
  }
  qs('[data-hero-total]').textContent = String(hero.items.length).padStart(2, '0');
  qs('[data-hero-controls]').hidden = hero.items.length < 2;
  qs('[data-hero-prev]').addEventListener('click', () => selectHero(hero.index - 1));
  qs('[data-hero-next]').addEventListener('click', () => selectHero(hero.index + 1));
  applyHero(hero.items[0]);
  requestAnimationFrame(() => hero.root.classList.add('is-ready'));
}

// ---------------------------------------------------------------- banners & promotions
function renderBanners(banners) {
  if (!banners.length) return;
  render(qs('[data-banner-list]'), banners.map((b) => {
    const inner = [
      h('img', { src: b.image.url, alt: '', width: b.image.width || 1920, height: b.image.height || 800, loading: 'lazy' }),
      h('div', { class: 'ed-banner__text' },
        h('h2', { class: 'ed-title' }, b.title),
        b.subtitle ? h('p', { class: 'ed-caption' }, b.subtitle) : null,
        b.link && b.ctaLabel ? h('span', { class: 'ed-link' }, b.ctaLabel) : null),
    ];
    return b.link ? h('a', { class: 'ed-banner', href: b.link, 'data-cinematic': true }, inner) : h('div', { class: 'ed-banner' }, inner);
  }));
  qs('[data-banners]').hidden = false;
}

async function copyCode(code, button) {
  try {
    await navigator.clipboard.writeText(code);
    toast({ type: 'success', title: 'คัดลอกโค้ดแล้ว', message: `${code} พร้อมใช้ในขั้นตอนชำระเงิน` });
    button.textContent = 'คัดลอกแล้ว';
    setTimeout(() => { button.textContent = 'คัดลอกโค้ด'; }, 2200);
  } catch {
    const range = document.createRange();
    range.selectNodeContents(button.parentElement.querySelector('code'));
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    toast({ type: 'warning', title: 'คัดลอกอัตโนมัติไม่ได้', message: 'เลือกโค้ดไว้ให้แล้ว กด Ctrl+C เพื่อคัดลอก' });
  }
}

function renderPromotions(promotions) {
  if (!promotions.length) return;
  render(qs('[data-promo-list]'), promotions.map((p) => {
    const value = p.discountType === 'percent' ? `${p.discountValue}%` : formatTHB(p.discountValue);
    const terms = [
      p.minOrder > 0 ? `ซื้อขั้นต่ำ ${formatTHB(p.minOrder)}` : 'ไม่มียอดขั้นต่ำ',
      p.discountType === 'percent' && p.maxDiscount ? `ลดสูงสุด ${formatTHB(p.maxDiscount)}` : null,
      p.appliesTo === 'targets' && p.targets.length ? `เฉพาะ ${p.targets.join(', ')}` : null,
      p.endsAt ? `ใช้ได้ถึง ${thDate.format(new Date(p.endsAt))}` : null,
    ].filter(Boolean);
    return h('article', { class: 'ed-promo' },
      h('p', { class: 'ed-promo__value' }, value),
      h('div', { class: 'ed-promo__body' },
        h('h3', { class: 'ed-promo__name' }, p.name),
        p.description ? h('p', { class: 'ed-caption' }, p.description) : null,
        h('ul', { class: 'ed-promo__terms' }, terms.map((t) => h('li', {}, t))),
        p.code
          ? h('div', { class: 'ed-promo__code' }, h('code', {}, p.code),
            h('button', { type: 'button', class: 'ed-link', 'aria-label': `คัดลอกโค้ด ${p.code}`, on: { click: (e) => copyCode(p.code, e.currentTarget) } }, 'คัดลอกโค้ด'))
          // โปรโมชั่นไม่มีรหัส = ประกาศอย่างเดียว (checkout ลดราคาเฉพาะเมื่อกรอกรหัส) — ห้ามอ้างว่าระบบหักส่วนลดเอง
          : h('p', { class: 'ed-caption' }, 'ประกาศจากร้าน — ไม่มีรหัสส่วนลด และไม่ได้ลดราคาอัตโนมัติเมื่อสั่งซื้อออนไลน์')));
  }));
  qs('[data-promotions]').hidden = false;
}

// ---------------------------------------------------------------- categories, rails, brands
function renderCategories(categories) {
  const list = qs('[data-categories]');
  list.removeAttribute('aria-busy');
  if (!categories.length) { render(list, h('li', { class: 'ed-caption' }, 'ยังไม่มีหมวดหมู่ที่มีสินค้า')); return; }
  render(list, categories.map((c) => h('li', {},
    h('a', { class: 'ed-index__row', href: shopUrl({ category: c.slug }), 'data-cinematic': true },
      h('span', { class: 'ed-index__name' }, c.name),
      c.description ? h('span', { class: 'ed-index__desc' }, c.description) : h('span'),
      h('span', { class: 'ed-index__count' }, `${c.productCount} รุ่น`),
      h('span', { class: 'ed-index__art', 'aria-hidden': 'true' },
        c.image ? h('img', { src: c.image.url, alt: '', loading: 'lazy' }) : sneakerLineSvg({ hex: '#8B5CF6', silhouette: CATEGORY_SILHOUETTE[c.slug] || 'low' }))))));
}

function setupRail(rail) {
  const thumb = qs('[data-rail-thumb]');
  const prev = qs('[data-rail-prev]');
  const next = qs('[data-rail-next]');
  const update = () => {
    const max = rail.scrollWidth - rail.clientWidth;
    const ratio = rail.scrollWidth ? rail.clientWidth / rail.scrollWidth : 1;
    thumb.style.setProperty('--w', `${Math.max(8, ratio * 100)}%`);
    const track = thumb.parentElement.clientWidth * (1 - ratio);
    thumb.style.setProperty('--x', `${max > 0 ? (rail.scrollLeft / max) * track : 0}px`);
    prev.disabled = rail.scrollLeft <= 4;
    next.disabled = rail.scrollLeft >= max - 4;
  };
  const step = (dir) => rail.scrollBy({ left: dir * rail.clientWidth * 0.8, behavior: reduced ? 'auto' : 'smooth' });
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  rail.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  update();
}

function renderRail(items) {
  const rail = qs('[data-rail]');
  rail.removeAttribute('aria-busy');
  if (!items.length) { render(rail, h('p', { class: 'ed-caption' }, 'ยังไม่มีสินค้าใหม่')); return; }
  render(rail, items.map((p) => productCard(p)));
  initTilt3d(rail, { max: 6 });
  initSpotlight(rail);
  setupRail(rail);
}

function renderBest(items) {
  const box = qs('[data-best]');
  box.removeAttribute('aria-busy');
  if (!items.length) { render(box, h('p', { class: 'ed-caption' }, 'ยังไม่มีสินค้าขายดี')); return; }
  render(box, items.slice(0, 5).map((p) => productCard(p)));
  initTilt3d(box, { max: 6 });
  initSpotlight(box);
}

function renderBrands(brands) {
  const list = qs('[data-brands]');
  list.removeAttribute('aria-busy');
  render(list, brands.map((b) => h('li', {},
    h('a', { href: shopUrl({ brand: b.slug }), 'data-cinematic': true },
      h('span', { class: 'ed-brands__name' }, b.name),
      h('span', { class: 'ed-brands__count' }, String(b.productCount))))));
}

// ---------------------------------------------------------------- load
async function load() {
  render(qs('[data-rail]'), skeletonCards(4));
  render(qs('[data-best]'), skeletonCards(3));
  try {
    const { data } = await api.get('/api/v1/catalog/home');
    renderHero(data);
    renderBanners(data.banners);
    renderPromotions(data.promotions);
    renderCategories(data.categories);
    renderRail(data.newArrivals);
    renderBest(data.bestSellers);
    renderBrands(data.brands);
    qs('[data-new-sub]').textContent = `รุ่นที่วางจำหน่ายภายใน ${data.newArrivalDays} วันล่าสุดมีป้าย “มาใหม่”`;
    document.querySelectorAll('[data-seq]').forEach(indexItems); // ลำดับ --i ของรายการที่เพิ่งโหลด
  } catch (error) {
    hero.root.removeAttribute('aria-busy');
    hero.root.classList.add('is-ready');
    qs('[data-hero-name]').textContent = 'โหลดหน้าร้านไม่สำเร็จ';
    qs('[data-hero-lead]').textContent = error.message;
    qs('[data-hero-side]').hidden = true;
    qs('[data-hero-link]').hidden = true;
    for (const sel of ['[data-rail]', '[data-best]', '[data-categories]', '[data-brands]']) {
      const el = qs(sel);
      el.removeAttribute('aria-busy');
      render(el);
    }
    render(qs('[data-rail]'), errorState(error, () => window.location.reload()));
  }
}

load();
