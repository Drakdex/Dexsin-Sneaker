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
// 12.2 (5 ธ.ค. 2026) เดิมสลับรุ่นแล้วสร้าง <img> ใหม่ที่ยังไม่โหลด → กรอบว่าง · transition ของฉากเปิดหน้า (หน่วง 350/700ms)
// ทับ animation ตอนสลับ → รองเท้า/ข้อความหายแล้วโผล่ · คลิกระหว่างสลับถูกทิ้ง
// ตอนนี้: โหลด + decode รูปก่อนเสมอ · crossfade 2 ชั้น (ชั้นเดิมอยู่จนชั้นใหม่พร้อม) · กดรัวได้ แสดงรุ่นล่าสุดที่กด
const hero = { root: qs('[data-hero]'), items: [], index: 0, token: 0, textTimer: 0 };
const SWAP_MS = 800;          // ตรงกับ transition ของ .ed-hero__layer (store.css)
const TEXT_OUT_MS = 220;      // ตรงกับ .ed-hero.is-swapping (store.css)
const FIRST_IMAGE_WAIT = 1500; // ฉากแรกรอรูปได้ไม่เกินนี้ แล้วแสดงต่อ (เน็ตช้ามาก)
// url → { main, mirror, ready } — เก็บตัว <img> ที่ถอดรหัสแล้วไว้ใช้ซ้ำ (ตัวรองเท้า + เงาสะท้อน)
// ห้ามสร้าง <img> ใหม่ตอนสลับ: server ส่ง no-cache → เบราว์เซอร์โหลดซ้ำและว่างหลายเฟรม (วัดจริง 5 ธ.ค.)
const imageCache = new Map();
const failedImages = new Set();

/** โหลดและถอดรหัสรูปล่วงหน้า — true เมื่อพร้อมวาดทันที (ไม่มีเฟรมว่าง) */
function preloadImage(url) {
  if (!imageCache.has(url)) {
    const make = () => { const img = new Image(); img.decoding = 'async'; img.src = url; return img; };
    const ok = (img) => img.decode().then(() => true, () => img.complete && img.naturalWidth > 0);
    const main = make();
    const mirror = make();
    imageCache.set(url, { main, mirror, ready: Promise.all([ok(main), ok(mirror)]).then(([a, b]) => a && b) });
  }
  return imageCache.get(url).ready;
}

async function prepareHero(p) {
  if (p.image && !(await preloadImage(p.image.url))) failedImages.add(p.image.url);
}

const hasPhoto = (p) => !!(p.image && !failedImages.has(p.image.url)); // รูปเสีย → ใช้ภาพวาดพร้อมป้าย "ภาพตัวอย่าง"

function heroArt(p, { mirror = false } = {}) {
  if (hasPhoto(p)) {
    // ตัวเดิมยังอยู่ในชั้นที่กำลังจางออก (กดกลับมารุ่นเดิมเร็ว ๆ) → ย้ายมาชั้นใหม่ได้เลย ชั้นเก่ากำลังหายอยู่แล้ว
    const cached = imageCache.get(p.image.url);
    const img = cached ? cached[mirror ? 'mirror' : 'main'] : h('img', { src: p.image.url });
    img.alt = mirror ? '' : p.name;
    return img;
  }
  const c = p.colors[0] || {};
  return sneakerLineSvg({ hex: c.hex, silhouette: silhouetteFor(p), paper: '#0E0D14', title: mirror ? '' : `ภาพวาดแทนภาพถ่าย: ${p.name}` });
}

/** ใส่ชั้นใหม่ซ้อนบนชั้นเดิม แล้ว crossfade — ลบชั้นเดิมหลังจางหายแล้วเท่านั้น */
function swapLayer(container, node, animate) {
  const layer = h('div', { class: 'ed-hero__layer' }, node);
  if (!animate) { container.replaceChildren(layer); return; }
  const old = [...container.children];
  layer.classList.add('is-in');
  container.append(layer);
  void layer.offsetWidth; // ให้เบราว์เซอร์เห็นสถานะเริ่มก่อน แล้วค่อยเลื่อนเข้า
  layer.classList.remove('is-in');
  for (const o of old) {
    o.classList.add('is-out');
    o.setAttribute('aria-hidden', 'true');
    setTimeout(() => o.remove(), SWAP_MS);
  }
}

function showArt(p, animate) {
  swapLayer(qs('[data-hero-shoe]'), heroArt(p), animate);
  swapLayer(qs('[data-hero-reflect]'), heroArt(p, { mirror: true }), animate); // เงาสะท้อนบนพื้นมันวาว (aria-hidden)
  qs('[data-hero-note]').hidden = hasPhoto(p);
}

function setHeroText(p) {
  qs('[data-hero-brand]').textContent = p.brand.name;
  qs('[data-hero-name]').textContent = p.name;
  qs('[data-hero-lead]').textContent = p.shortDescription || '';
  render(qs('[data-hero-price]'), formatTHB(p.price.effective), p.price.sale !== null ? h('s', { class: 'ed-caption' }, ` ${formatTHB(p.price.base)}`) : null);
  qs('[data-hero-colors]').textContent = p.colors.map((c) => c.name).join(', ') || '-';
  qs('[data-hero-index]').textContent = String(hero.index + 1).padStart(2, '0');
  const link = qs('[data-hero-link]');
  link.href = productUrl(p.slug);
  link.setAttribute('aria-label', `ดูรายละเอียด ${p.name}`);
}

/** ข้อความจางออกสั้น ๆ → เปลี่ยน → จางเข้า (กดรัว = เลื่อนเวลาเปลี่ยนไปที่รุ่นล่าสุด) */
function swapText(p) {
  if (reduced) { setHeroText(p); return; }
  clearTimeout(hero.textTimer);
  hero.root.classList.add('is-swapping');
  hero.textTimer = setTimeout(() => {
    setHeroText(p);
    hero.root.classList.remove('is-swapping');
  }, TEXT_OUT_MS);
}

async function selectHero(i) {
  if (!hero.items.length) return;
  hero.index = (i + hero.items.length) % hero.items.length;
  const token = ++hero.token;
  const p = hero.items[hero.index];
  hero.root.classList.add('is-settled'); // จบฉากเปิดหน้าแล้ว → ใช้ transition สั้นไม่มี delay
  qs('[data-hero-index]').textContent = String(hero.index + 1).padStart(2, '0'); // ตอบสนองทันทีแม้รูปยังโหลด
  await prepareHero(p);
  if (token !== hero.token) return; // มีการกดใหม่ระหว่างรอรูป → แสดงเฉพาะรุ่นล่าสุด
  showArt(p, !reduced);
  swapText(p);
}

async function revealFirst(p) {
  await Promise.race([prepareHero(p), new Promise((resolve) => setTimeout(resolve, FIRST_IMAGE_WAIT))]);
  if (hero.token === 0) showArt(p, false); // ผู้ใช้ยังไม่ได้กดเปลี่ยน
  requestAnimationFrame(() => hero.root.classList.add('is-ready'));
  hero.items.slice(1).forEach((item) => { prepareHero(item); }); // โหลดรุ่นถัดไปไว้ก่อน → สลับได้ทันที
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
  setHeroText(hero.items[0]);
  revealFirst(hero.items[0]).catch(() => hero.root.classList.add('is-ready'));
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
