/**
 * public/assets/js/pages/shop-logic.js
 * ---------------------------------------------------------------------------
 * ตรรกะของหน้ารายการสินค้าที่ไม่ใช้ DOM (ทดสอบใน Node ได้ — tests/unit/shop-logic.test.js)
 *   parseFilters(search)   URL → ตัวกรอง (ตัดค่าที่ไม่ถูกต้องทิ้ง เพื่อไม่ให้ API ตอบ 422 จากลิงก์เสีย)
 *   toSearch(filters)      ตัวกรอง → query string (ลำดับคงที่ ใช้เป็น URL ที่แชร์ได้)
 *   toggleValue(), removeFilter(), activeFilters(), pageWindow()
 * กติกาค่าที่ยอมรับต้องตรงกับ server/validators/catalog.js
 */

export const SORTS = ['featured', 'newest', 'best_selling', 'price_asc', 'price_desc'];
export const COLOR_KEYS = ['black', 'white', 'grey', 'brown', 'beige', 'red', 'pink', 'orange', 'yellow', 'green', 'blue', 'purple', 'multi'];
export const FLAGS = ['in_stock', 'on_sale', 'best_seller', 'new_arrival', 'featured'];
export const PAGE_SIZE = 12;

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KEY_ORDER = ['q', 'category', 'brand', 'model', 'min_price', 'max_price', 'size', 'color', ...FLAGS, 'sort', 'page'];

const list = (raw) => String(raw || '').split(',').map((s) => s.trim()).filter(Boolean);
const unique = (arr) => [...new Set(arr)];

function money(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') return undefined;
  const s = String(raw).trim();
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(s)) return undefined;
  return Number(s);
}

function euSize(raw) {
  if (!/^\d{2}(\.\d)?$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 30 && n <= 50 ? n : null;
}

export function emptyFilters() {
  return { q: '', category: [], brand: [], model: '', min_price: undefined, max_price: undefined, size: [], color: [], in_stock: false, on_sale: false, best_seller: false, new_arrival: false, featured: false, sort: 'featured', page: 1 };
}

/** @param {string|URLSearchParams} search */
export function parseFilters(search) {
  const p = search instanceof URLSearchParams ? search : new URLSearchParams(search);
  const f = emptyFilters();
  const getAll = (k) => p.getAll(k).flatMap(list);
  const q = (p.get('q') || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  f.q = [...q].slice(0, 80).join('');
  f.category = unique(getAll('category').map((s) => s.toLowerCase()).filter((s) => SLUG_RE.test(s) && s.length <= 120)).slice(0, 10);
  f.brand = unique(getAll('brand').map((s) => s.toLowerCase()).filter((s) => SLUG_RE.test(s) && s.length <= 120)).slice(0, 20);
  f.model = [...(p.get('model') || '').trim()].slice(0, 100).join('');
  f.min_price = money(p.get('min_price'));
  f.max_price = money(p.get('max_price'));
  if (f.min_price !== undefined && f.max_price !== undefined && f.min_price > f.max_price) {
    [f.min_price, f.max_price] = [f.max_price, f.min_price];
  }
  f.size = unique(getAll('size').map(euSize).filter((n) => n !== null)).sort((a, b) => a - b).slice(0, 16);
  f.color = unique(getAll('color').filter((c) => COLOR_KEYS.includes(c)));
  for (const flag of FLAGS) f[flag] = ['1', 'true'].includes(p.get(flag));
  f.sort = SORTS.includes(p.get('sort')) ? p.get('sort') : 'featured';
  const page = Number(p.get('page'));
  f.page = Number.isInteger(page) && page >= 1 && page <= 1000 ? page : 1;
  return f;
}

/** ตัวกรอง → query string (ไม่มีค่าเริ่มต้น เช่น sort=featured, page=1) */
export function toSearch(f) {
  const p = new URLSearchParams();
  for (const key of KEY_ORDER) {
    const v = f[key];
    if (key === 'sort' && v === 'featured') continue;
    if (key === 'page' && (!v || v === 1)) continue;
    if (Array.isArray(v)) { if (v.length) p.set(key, v.join(',')); continue; }
    if (v === true) { p.set(key, '1'); continue; }
    if (v === false || v === undefined || v === null || v === '') continue;
    p.set(key, String(v));
  }
  return p.toString();
}

/** ตัวกรอง → query ของ API (เพิ่ม limit) */
export function toApiQuery(f) {
  const out = { limit: PAGE_SIZE };
  for (const [k, v] of new URLSearchParams(toSearch(f))) out[k] = v;
  return out;
}

export function toggleValue(arr, value, on) {
  const has = arr.includes(value);
  if (on && !has) return [...arr, value];
  if (!on && has) return arr.filter((x) => x !== value);
  return arr;
}

/** ลบตัวกรองตัวเดียว (หรือค่าเดียวใน array) และกลับไปหน้า 1 */
export function removeFilter(f, key, value) {
  const next = { ...f, page: 1 };
  if (Array.isArray(f[key])) next[key] = f[key].filter((x) => x !== value);
  else if (FLAGS.includes(key)) next[key] = false;
  else if (key === 'min_price' || key === 'max_price') next[key] = undefined;
  else next[key] = '';
  return next;
}

export function countActive(f) {
  return activeFilters(f, {}).length;
}

/**
 * รายการตัวกรองที่เลือกอยู่ สำหรับแสดงเป็น chip
 * @param {object} labels  { category: {slug: name}, brand: {slug: name}, color: {key: label}, flag: {key: label} }
 */
export function activeFilters(f, labels = {}) {
  const name = (group, key) => (labels[group] && labels[group][key]) || key;
  const out = [];
  if (f.q) out.push({ key: 'q', value: f.q, label: `ค้นหา: ${f.q}` });
  for (const c of f.category) out.push({ key: 'category', value: c, label: name('category', c) });
  for (const b of f.brand) out.push({ key: 'brand', value: b, label: name('brand', b) });
  if (f.model) out.push({ key: 'model', value: f.model, label: `รุ่น ${f.model}` });
  if (f.min_price !== undefined) out.push({ key: 'min_price', value: f.min_price, label: `ตั้งแต่ ฿${f.min_price.toLocaleString('th-TH')}` });
  if (f.max_price !== undefined) out.push({ key: 'max_price', value: f.max_price, label: `ไม่เกิน ฿${f.max_price.toLocaleString('th-TH')}` });
  for (const s of f.size) out.push({ key: 'size', value: s, label: `EU ${s}` });
  for (const c of f.color) out.push({ key: 'color', value: c, label: `สี${name('color', c)}` });
  for (const flag of FLAGS) if (f[flag]) out.push({ key: flag, value: true, label: name('flag', flag) });
  return out;
}

/** เลขหน้าที่แสดง เช่น [1, '…', 4, 5, 6, '…', 12] */
export function pageWindow(page, totalPages) {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const pages = new Set([1, totalPages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= totalPages));
  const sorted = [...pages].sort((a, b) => a - b);
  const out = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push('…');
    out.push(n);
  });
  return out;
}
