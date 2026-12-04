/**
 * public/assets/js/core/catalog-ui.js
 * ---------------------------------------------------------------------------
 * คอมโพเนนต์หน้าร้านที่ใช้ร่วมกัน (หน้าแรก, รายการสินค้า, หน้าสินค้า)
 *   productCard()   การ์ดสินค้า — คลิกทั้งใบไปหน้ารายละเอียด
 *   productMedia()  รูปจริงจาก API หรือภาพแทน (ติดป้าย "ภาพตัวอย่าง" เสมอ)
 *   priceBlock(), badgeList(), labels ภาษาไทย
 * ทุกข้อความจาก API ผ่าน h() → textContent (ไม่ใช้ innerHTML)
 */

import { h, formatTHB } from './dom.js';
import { sneakerLineSvg, silhouetteFor } from './sneaker-art.js';
import { auraRgba } from './aura.js';

/** กลุ่มสี (product_colors.color_family) → ชื่อไทย + สีตัวอย่างของตัวกรอง */
export const COLOR_FAMILIES = Object.freeze({
  black: { label: 'ดำ', hex: '#111111' },
  white: { label: 'ขาว', hex: '#F4F4F5' },
  grey: { label: 'เทา', hex: '#9CA3AF' },
  brown: { label: 'น้ำตาล', hex: '#8B5A2B' },
  beige: { label: 'เบจ', hex: '#E8DCC4' },
  red: { label: 'แดง', hex: '#DC2626' },
  pink: { label: 'ชมพู', hex: '#F472B6' },
  orange: { label: 'ส้ม', hex: '#F97316' },
  yellow: { label: 'เหลือง', hex: '#FACC15' },
  green: { label: 'เขียว', hex: '#16A34A' },
  blue: { label: 'น้ำเงิน', hex: '#1D4ED8' },
  purple: { label: 'ม่วง', hex: '#8B5CF6' },
  multi: { label: 'หลายสี', hex: '#A855F7' },
});

export const SORT_LABELS = Object.freeze({
  featured: 'แนะนำ',
  newest: 'มาใหม่ล่าสุด',
  best_selling: 'ขายดีที่สุด',
  price_asc: 'ราคาต่ำไปสูง',
  price_desc: 'ราคาสูงไปต่ำ',
});

export const GENDER_LABELS = Object.freeze({ men: 'ผู้ชาย', women: 'ผู้หญิง', unisex: 'Unisex', kids: 'เด็ก' });

export const STOCK_LABELS = Object.freeze({
  in_stock: 'มีสินค้า',
  low_stock: 'ใกล้หมด',
  out_of_stock: 'สินค้าหมด',
});

export function productUrl(slug, colorCode) {
  const params = new URLSearchParams({ slug });
  if (colorCode) params.set('color', colorCode);
  return `/product?${params}`;
}

export function shopUrl(filters = {}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    params.set(k, Array.isArray(v) ? v.join(',') : v === true ? '1' : String(v));
  }
  const qs = params.toString();
  return qs ? `/shop?${qs}` : '/shop';
}

/** หมวด → รูปทรงภาพวาดแทน (ใช้เมื่อหมวดยังไม่มีรูปจริง) */
export const CATEGORY_SILHOUETTE = Object.freeze({ lifestyle: 'low', basketball: 'high', running: 'runner', sportstyle: 'runner', streetwear: 'high', 'boots-outdoor': 'boot' });

/**
 * 8.8 ภาพของหมวด: รูปจริงที่ร้านอัปโหลด หรือภาพวาดแทน (คืน isPlaceholder ให้ผู้เรียกติดป้าย "ภาพตัวอย่าง")
 * @returns {{ node: Element, isPlaceholder: boolean }}
 */
export function categoryArt(c, { alt = '', eager = false } = {}) {
  if (c && c.image && c.image.url) {
    return { node: h('img', { src: c.image.url, alt, loading: eager ? 'eager' : 'lazy', decoding: 'async' }), isPlaceholder: false };
  }
  return { node: sneakerLineSvg({ hex: '#8B5CF6', silhouette: CATEGORY_SILHOUETTE[c && c.slug] || 'low', title: alt ? `ภาพตัวอย่าง (ไม่ใช่รูปจริง): ${alt}` : '' }), isPlaceholder: true };
}

/** ป้าย "ภาพตัวอย่าง" — ต้องแสดงทุกครั้งที่ใช้ภาพแทน */
export function placeholderTag() {
  return h('span', { class: 'ed-plinth__note' }, 'ภาพตัวอย่าง');
}

/**
 * ภาพสินค้า: รูปจริง (image.url) หรือภาพวาดลายเส้นแทนตามสี
 * @param {object} product
 * @param {{ hex?: string, family?: string, name?: string, images?: Array }} [color]
 */
export function productMedia(product, color, { eager = false } = {}) {
  const image = (color && color.images && color.images[0]) || product.image;
  if (image && image.url) {
    return h('img', {
      src: image.url,
      alt: image.alt || `${product.name}${color && color.name ? ` สี ${color.name}` : ''}`,
      loading: eager ? 'eager' : 'lazy',
      decoding: 'async',
      width: image.width || 1600,
      height: image.height || 1200,
    });
  }
  const c = color || (product.colors && product.colors[0]) || {};
  return sneakerLineSvg({
    hex: c.hex,
    silhouette: silhouetteFor(product),
    title: `ภาพตัวอย่าง (ไม่ใช่รูปสินค้าจริง): ${product.name}${c.name ? ` สี ${c.name}` : ''}`,
  });
}

export function badgeList(p, { limit = 3 } = {}) {
  const out = [];
  if (p.stockStatus === 'out_of_stock') out.push(h('span', { class: 'ed-tag ed-tag--out' }, 'สินค้าหมด'));
  if (p.badges.onSale && p.price.discountPercent > 0) out.push(h('span', { class: 'ed-tag ed-tag--sale' }, `ลด ${p.price.discountPercent}%`));
  if (p.badges.isNew) out.push(h('span', { class: 'ed-tag ed-tag--accent' }, 'มาใหม่'));
  if (p.badges.bestSeller) out.push(h('span', { class: 'ed-tag' }, 'ขายดี'));
  if (p.stockStatus === 'low_stock') out.push(h('span', { class: 'ed-tag' }, 'ใกล้หมด'));
  return out.slice(0, limit);
}

export function priceBlock(price, { large = false } = {}) {
  return h('p', { class: ['ed-price', large ? 'ed-price--lg' : null] },
    formatTHB(price.effective),
    price.sale !== null && price.sale !== undefined
      ? h('s', {}, h('span', { class: 'ed-sr' }, 'ราคาปกติ '), formatTHB(price.base)) : null);
}

/**
 * สินค้าบนแท่นแสง (v3) — ตอนปกติสงบ · hover: รองเท้ายกลอย + เอียง 3D, aura สีรองเท้าเรืองใต้รองเท้า,
 * ขอบแสงวิ่งรอบการ์ด, spotlight ตามเมาส์ (initSpotlight ใน aura.js) · ทั้งชิ้นเป็นลิงก์ไปหน้ารายละเอียด
 */
export function productCard(p, { headingLevel = 3, eager = false } = {}) {
  const tags = badgeList(p, { limit: 2 });
  const firstColor = (p.colors && p.colors[0]) || {};
  return h('a', {
    class: ['ed-tile', p.stockStatus === 'out_of_stock' ? 'is-soldout' : null],
    href: productUrl(p.slug),
    'data-tilt3d': true,
    'data-cinematic': true,
  },
  h('div', { class: 'ed-tile__media' },
    h('div', { class: 'ed-plinth', 'data-tilt3d-target': true, 'data-spotlight': true, style: { '--tile-aura': auraRgba(firstColor.hex, 0.62) } },
      h('span', { class: 'ed-tile__aura', 'aria-hidden': 'true' }),
      h('span', { class: 'ed-spot', 'aria-hidden': 'true' }),
      h('span', { class: 'ed-tile__ring', 'aria-hidden': 'true' }),
      h('div', { class: 'ed-plinth__art' }, productMedia(p, null, { eager })),
      p.image ? null : placeholderTag(),
      h('span', { class: 'ed-tile__view', 'aria-hidden': 'true' }, 'ดูสินค้า'))),
  h('div', { class: 'ed-tile__info' },
    h('span', { class: 'ed-tile__brand' }, p.brand.name, tags.length ? h('span', { class: 'ed-tile__tags' }, tags) : null),
    h(`h${headingLevel}`, { class: 'ed-tile__name' }, p.name),
    priceBlock(p.price)));
}

/** ข้อความแจ้งข้อผิดพลาดพร้อมปุ่มลองใหม่ */
export function errorState(error, onRetry) {
  return h('div', { class: 'ed-empty', role: 'alert' },
    h('h3', {}, 'โหลดข้อมูลไม่สำเร็จ'),
    h('p', {}, error && error.message ? error.message : 'เกิดข้อผิดพลาด กรุณาลองใหม่'),
    onRetry ? h('button', { type: 'button', class: 'ed-btn ed-btn--line ed-btn--sm', on: { click: onRetry } }, 'ลองใหม่') : null);
}
