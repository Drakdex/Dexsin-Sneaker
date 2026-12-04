/**
 * public/assets/js/admin/product.js — /admin/product?id=<id|new> แก้ไขสินค้า (Phase 8.4)
 *   ข้อมูลสินค้า    POST /api/v1/admin/products · PUT /api/v1/admin/products/:id
 *   สี              POST /api/v1/admin/products/:id/colors · PUT /api/v1/admin/colors/:id
 *   ไซซ์ (SKU)      POST /api/v1/admin/colors/:id/variants · PATCH/restock/adjust/movements ผ่าน stock-ui.js
 *   รูปภาพ          POST /api/v1/admin/products/:id/images (multipart) · PUT …/images/order · PATCH/DELETE /images/:id · POST /images/:id/primary
 * ทุกปุ่มเรียก API จริง → วาดหน้าใหม่จากข้อมูลที่ server ส่งกลับ
 */

import { api, ApiError } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { toast, setBusy, confirmModal } from '../core/ui.js';
import { validateForm, enableLiveValidation } from '../core/forms.js';
import { initAdmin, handleApiError } from './shell.js';
import { field, readValues, openFormDialog, apiErrorToForm } from './form-ui.js';
import { restockDialog, adjustDialog, variantDialog, movementsDialog } from './stock-ui.js';
import { deleteProduct, restoreProduct, deletedToast } from './product-delete.js';

const STATUS = [['draft', 'ฉบับร่าง (ยังไม่แสดงหน้าร้าน)'], ['active', 'เปิดขาย'], ['archived', 'เก็บเข้าคลัง (ซ่อนจากหน้าร้าน)']];
const GENDER = [['unisex', 'Unisex'], ['men', 'ผู้ชาย'], ['women', 'ผู้หญิง'], ['kids', 'เด็ก']];
const FAMILY = [['black', 'ดำ'], ['white', 'ขาว'], ['grey', 'เทา'], ['brown', 'น้ำตาล'], ['beige', 'เบจ'], ['red', 'แดง'], ['pink', 'ชมพู'], ['orange', 'ส้ม'],
  ['yellow', 'เหลือง'], ['green', 'เขียว'], ['blue', 'น้ำเงิน'], ['purple', 'ม่วง'], ['multi', 'หลายสี']];
const MAX_FILES = 8;
const MAX_BYTES = 5 * 1024 * 1024;

const param = new URLSearchParams(window.location.search).get('id') || '';
let productId = /^\d+$/.test(param) ? Number(param) : null;
let state = null;
const form = qs('[data-pd-form]');

const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120);
const apiOk = (msg) => toast({ type: 'success', title: msg });
const apiFail = (error, title = 'ทำรายการไม่สำเร็จ') => { if (!handleApiError(error)) toast({ type: 'error', title, message: error.message, timeout: 8000 }); };

// ---------------------------------------------------------------- ข้อมูลสินค้า
function drawForm(p, options) {
  const opt = (items) => items.map((x) => [x.id, `${x.name}${x.isActive ? '' : ' (ปิดใช้งาน)'}`]);
  const submit = h('button', { class: 'ed-btn ed-btn--sm', type: 'submit' }, p.id ? 'บันทึกข้อมูลสินค้า' : 'สร้างสินค้า');
  const status = h('p', { class: 'ed-error is-full', role: 'alert' });
  render(form,
    field({ name: 'name', label: 'ชื่อสินค้า', required: true, minlength: 2, maxlength: 200, value: p.name, full: true }),
    field({ name: 'slug', label: 'Slug (ลิงก์หน้าสินค้า)', required: true, maxlength: 220, pattern: '[a-z0-9]+(-[a-z0-9]+)*', patternMessage: 'ใช้ได้เฉพาะ a-z 0-9 และขีดกลาง', value: p.slug, hint: 'เช่น nike-air-force-1-07 — เปลี่ยนแล้วลิงก์เดิมจะใช้ไม่ได้' }),
    field({ name: 'brandId', label: 'แบรนด์', type: 'select', required: true, options: [['', 'เลือกแบรนด์'], ...opt(options.brands)], value: p.brandId }),
    field({ name: 'categoryId', label: 'หมวดหมู่', type: 'select', required: true, options: [['', 'เลือกหมวดหมู่'], ...opt(options.categories)], value: p.categoryId }),
    field({ name: 'model', label: 'รุ่น / ซีรีส์', required: true, maxlength: 100, value: p.model, hint: 'ใช้ค้นหาและกรอง เช่น Air Force 1, Samba' }),
    field({ name: 'modelCode', label: 'รหัสรุ่นจากผู้ผลิต (ไม่บังคับ)', maxlength: 60, value: p.modelCode }),
    field({ name: 'gender', label: 'เพศ', type: 'select', options: GENDER, value: p.gender || 'unisex' }),
    field({ name: 'material', label: 'วัสดุ (ไม่บังคับ)', maxlength: 255, value: p.material }),
    field({ name: 'basePrice', label: 'ราคาปกติ (บาท)', type: 'number', required: true, min: 1, step: '0.01', value: p.basePrice }),
    field({ name: 'salePrice', label: 'ราคาขาย (เว้นว่าง = ไม่ลดราคา)', type: 'number', min: 0, step: '0.01', value: p.salePrice }),
    field({ name: 'shippingDaysMin', label: 'จัดส่งเร็วสุด (วัน)', type: 'number', required: true, min: 0, max: 60, step: 1, value: p.shippingDaysMin ?? 1 }),
    field({ name: 'shippingDaysMax', label: 'จัดส่งช้าสุด (วัน)', type: 'number', required: true, min: 0, max: 60, step: 1, value: p.shippingDaysMax ?? 3 }),
    field({ name: 'releasedAt', label: 'วันวางจำหน่าย (ใช้จัด "มาใหม่")', type: 'date', value: p.releasedAt }),
    field({ name: 'status', label: 'สถานะ', type: 'select', options: STATUS, value: p.status || 'draft' }),
    field({ name: 'shortDescription', label: 'คำอธิบายสั้น (การ์ดสินค้า)', maxlength: 300, value: p.shortDescription, full: true }),
    field({ name: 'description', label: 'รายละเอียด', type: 'textarea', rows: 5, maxlength: 5000, value: p.description, full: true }),
    field({ name: 'isFeatured', label: 'สินค้าแนะนำ (แสดงหน้าแรก)', type: 'checkbox', value: p.isFeatured }),
    field({ name: 'isBestSeller', label: 'ปักหมุดเป็นสินค้าขายดี', type: 'checkbox', value: p.isBestSeller, hint: 'นอกเหนือจากอันดับยอดขายจริงที่ระบบคำนวณเอง' }),
    field({ name: 'isBookable', label: 'เปิดให้จองลองที่ร้าน', type: 'checkbox', value: p.isBookable ?? true }),
    status,
    h('div', { class: 'is-full adm-form__actions' }, submit));
  formCtx = { submit, status };

  if (!p.id) {
    let touched = false;
    form.elements.slug.addEventListener('input', () => { touched = true; });
    form.elements.name.addEventListener('input', () => { if (!touched) form.elements.slug.value = slugify(form.elements.name.value); });
  }
}

/** submit ของฟอร์มข้อมูลสินค้า (ผูกครั้งเดียว — ปุ่ม/ข้อความ error อ่านจาก formCtx ของการวาดล่าสุด) */
let formCtx = null;
async function submitProduct(e) {
  e.preventDefault();
  const { submit, status } = formCtx;
  status.textContent = '';
  if (!validateForm(form) || submit.getAttribute('aria-busy') === 'true') return;
  const v = readValues(form);
  if (v.salePrice !== null && Number(v.salePrice) >= Number(v.basePrice)) {
    apiErrorToForm(form, new ApiError({ status: 422, details: [{ field: 'salePrice', message: 'ราคาขายต้องน้อยกว่าราคาปกติ' }] }));
    return;
  }
  setBusy(submit, true);
  try {
    const { data } = productId ? await api.put(`/api/v1/admin/products/${productId}`, v) : await api.post('/api/v1/admin/products', v);
    const created = !productId;
    productId = data.product.id;
    if (created) history.replaceState(null, '', `/admin/product?id=${productId}`);
    draw(data);
    apiOk(created ? 'สร้างสินค้าแล้ว — เพิ่มสีและไซซ์ต่อได้เลย' : 'บันทึกข้อมูลสินค้าแล้ว');
  } catch (error) {
    setBusy(submit, false);
    if (handleApiError(error)) return;
    if (!apiErrorToForm(form, error)) status.textContent = error.message;
  }
}

// ---------------------------------------------------------------- สี / ไซซ์ / สต็อก
function colorDialog(c = null) {
  return openFormDialog({
    title: c ? `แก้ไขสี ${c.name}` : 'เพิ่มสี',
    fields: [
      { name: 'name', label: 'ชื่อคู่สี', required: true, maxlength: 100, value: c && c.name, placeholder: 'เช่น Cloud White / Core Black' },
      c ? h('p', { class: 'ed-caption' }, `รหัสสี ${c.code} (ใช้ใน SKU แก้ไม่ได้)`)
        : { name: 'code', label: 'รหัสสี (A-Z 0-9 ใช้ใน SKU)', required: true, minlength: 2, maxlength: 10, pattern: '[A-Za-z0-9]+', patternMessage: 'ใช้ได้เฉพาะ A-Z และ 0-9', placeholder: 'เช่น WHTBLK' },
      { name: 'hex', label: 'สี swatch', type: 'color', value: (c && c.hex) || '#777777' },
      { name: 'family', label: 'กลุ่มสี (ใช้กับตัวกรอง)', type: 'select', required: true, options: FAMILY, value: (c && c.family) || 'black' },
      { name: 'sortOrder', label: 'ลำดับ', type: 'number', min: 0, max: 999, step: 1, value: c ? c.sortOrder : state.colors.length + 1 },
      c ? { name: 'isActive', label: 'เปิดขายสีนี้', type: 'checkbox', value: c.isActive } : null,
    ].filter(Boolean),
    onSubmit: async (v) => (c
      ? api.put(`/api/v1/admin/colors/${c.id}`, v)
      : api.post(`/api/v1/admin/products/${productId}/colors`, v)).then((r) => r.data),
  });
}

function sizesDialog(c) {
  const have = new Set(c.variants.map((v) => v.sizeId));
  const free = state.options.sizes.filter((s) => !have.has(s.id));
  if (!free.length) { toast({ type: 'info', title: 'สีนี้มีครบทุกไซซ์ในตารางไซซ์แล้ว' }); return Promise.resolve(null); }
  const boxes = h('fieldset', { class: 'adm-sizes is-full' }, h('legend', { class: 'ed-label' }, 'เลือกไซซ์ที่จะเพิ่ม'),
    free.map((s) => h('label', { class: 'adm-size' }, h('input', { type: 'checkbox', value: String(s.id), name: 'size' }), h('span', {}, s.label))));
  return openFormDialog({
    title: `เพิ่มไซซ์ให้สี ${c.name}`,
    wide: true,
    fields: [
      boxes,
      { name: 'initialStock', label: 'สต็อกเริ่มต้นต่อไซซ์ (คู่)', type: 'number', required: true, min: 0, max: 9999, step: 1, value: 0 },
      { name: 'lowStockThreshold', label: 'แจ้งเตือนเมื่อเหลือไม่เกิน', type: 'number', required: true, min: 0, max: 999, step: 1, value: 2 },
    ],
    submitText: 'เพิ่มไซซ์',
    onSubmit: async (v, f) => {
      const sizeIds = [...f.querySelectorAll('input[name="size"]:checked')].map((i) => Number(i.value));
      if (!sizeIds.length) throw new Error('กรุณาเลือกอย่างน้อย 1 ไซซ์');
      return (await api.post(`/api/v1/admin/colors/${c.id}/variants`, { sizeIds, initialStock: v.initialStock, lowStockThreshold: v.lowStockThreshold })).data;
    },
  });
}

async function afterStock(promise, message) {
  try {
    if (await promise) { apiOk(message); await load(); }
  } catch (error) { apiFail(error); }
}

function drawColors() {
  const box = qs('[data-pd-colors]');
  if (!state.colors.length) {
    render(box, h('p', { class: 'adm-empty' }, 'ยังไม่มีสี — กด "เพิ่มสี" แล้วเพิ่มไซซ์ เพื่อให้ลูกค้าเลือกซื้อได้'));
    return;
  }
  render(box, state.colors.map((c) => {
    const edit = h('button', { class: 'ed-link', type: 'button', on: { click: async () => { const d = await colorDialog(c); if (d) { draw(d); apiOk('บันทึกสีแล้ว'); } } } }, 'แก้ไขสี');
    const add = h('button', { class: 'ed-btn ed-btn--line ed-btn--sm', type: 'button', on: { click: async () => { const d = await sizesDialog(c); if (d) { draw(d); apiOk('เพิ่มไซซ์แล้ว'); } } } }, 'เพิ่มไซซ์');
    const ctx = (v) => ({ ...v, color: c.name });
    return h('article', { class: ['adm-color', c.isActive ? null : 'is-off'] },
      h('header', { class: 'adm-color__head' },
        h('span', { class: 'adm-swatch', style: { '--swatch': c.hex || '#777777' }, 'aria-hidden': 'true' }),
        h('div', {}, h('h3', { class: 'adm-color__name' }, c.name), h('small', { class: 'adm-muted' }, `${c.code} · ${FAMILY.find((f) => f[0] === c.family)?.[1] || c.family}${c.isActive ? '' : ' · ปิดขาย'}`)),
        h('div', { class: 'adm-row-actions' }, edit, add)),
      c.variants.length ? h('div', { class: 'dx-table-wrap' }, h('table', { class: 'dx-table adm-table adm-variants' },
        h('caption', { class: 'ed-sr' }, `ไซซ์และสต็อกของสี ${c.name}`),
        h('thead', {}, h('tr', {}, ['ไซซ์', 'SKU', 'คงคลัง', 'ถูกจอง', 'พร้อมขาย', 'ดำเนินการ'].map((t, i) => h('th', { scope: 'col', class: i >= 2 && i <= 4 ? 'is-num' : null }, t)))),
        h('tbody', {}, c.variants.map((v) => h('tr', { class: v.isActive ? null : 'is-off' },
          h('td', {}, v.size, v.isActive ? null : h('small', { class: 'adm-muted' }, ' (ปิดขาย)')),
          h('td', { class: 'adm-muted' }, v.sku),
          h('td', { class: 'is-num' }, formatNumber(v.onHand)),
          h('td', { class: 'is-num' }, formatNumber(v.reserved)),
          h('td', { class: ['is-num', v.available <= 0 ? 'adm-danger' : v.available <= v.threshold ? 'adm-warn' : null] }, formatNumber(v.available)),
          h('td', {}, h('div', { class: 'adm-row-actions' },
            h('button', { class: 'ed-link', type: 'button', on: { click: () => afterStock(restockDialog(ctx(v)), `เติมสต็อก ${v.sku} แล้ว`) } }, 'เติม'),
            h('button', { class: 'ed-link', type: 'button', on: { click: () => afterStock(adjustDialog(ctx(v)), `ปรับยอด ${v.sku} แล้ว`) } }, 'ปรับยอด'),
            h('button', { class: 'ed-link', type: 'button', on: { click: () => movementsDialog(ctx(v)) } }, 'ประวัติ'),
            h('button', { class: 'ed-link', type: 'button', on: { click: () => afterStock(variantDialog(ctx(v)), `บันทึก ${v.sku} แล้ว`) } }, 'ตั้งค่า'))))))))
        : h('p', { class: 'adm-empty' }, 'ยังไม่มีไซซ์ในสีนี้'));
  }));
}

// ---------------------------------------------------------------- รูปภาพ
function allImagesOrdered() {
  return [...state.colors.flatMap((c) => c.images), ...state.genericImages].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
}

async function imageAction(button, call, message) {
  setBusy(button, true);
  try { draw((await call()).data); apiOk(message); } catch (error) { apiFail(error); setBusy(button, false); }
}

function move(img, dir, button) {
  const all = allImagesOrdered();
  const group = all.filter((x) => x.colorId === img.colorId);
  const i = group.findIndex((x) => x.id === img.id);
  const other = group[i + dir];
  if (!other) return;
  const a = all.findIndex((x) => x.id === img.id);
  const b = all.findIndex((x) => x.id === other.id);
  [all[a], all[b]] = [all[b], all[a]];
  imageAction(button, () => api.put(`/api/v1/admin/products/${productId}/images/order`, { imageIds: all.map((x) => x.id) }), 'เรียงรูปใหม่แล้ว');
}

function imageCard(img, group, idx) {
  const b = (text, onClick, extra = {}) => h('button', { class: 'ed-link', type: 'button', ...extra, on: { click: (e) => onClick(e.currentTarget) } }, text);
  return h('figure', { class: ['adm-image', img.isPrimary ? 'is-primary' : null] },
    h('img', { src: img.url, alt: img.alt || '', loading: 'lazy' }),
    h('figcaption', {},
      img.isPrimary ? h('span', { class: 'ed-tag ed-tag--accent' }, 'รูปหลัก') : null,
      h('small', { class: 'adm-muted' }, img.alt || 'ไม่มีคำอธิบายภาพ'),
      h('div', { class: 'adm-row-actions' },
        img.isPrimary ? null : b('ตั้งเป็นรูปหลัก', (btn) => imageAction(btn, () => api.post(`/api/v1/admin/images/${img.id}/primary`, {}), 'ตั้งรูปหลักแล้ว')),
        b('←', (btn) => move(img, -1, btn), { disabled: idx === 0, 'aria-label': 'เลื่อนไปก่อนหน้า' }),
        b('→', (btn) => move(img, 1, btn), { disabled: idx === group.length - 1, 'aria-label': 'เลื่อนไปถัดไป' }),
        b('คำอธิบาย', async () => {
          const d = await openFormDialog({
            title: 'คำอธิบายภาพ (alt)',
            fields: [{ name: 'altText', label: 'อธิบายสิ่งที่เห็นในภาพ', maxlength: 200, value: img.alt }],
            onSubmit: async (v) => (await api.patch(`/api/v1/admin/images/${img.id}`, v)).data,
          });
          if (d) { draw(d); apiOk('บันทึกคำอธิบายภาพแล้ว'); }
        }),
        b('ลบ', async (btn) => {
          if (await confirmModal({ title: 'ลบรูปนี้?', message: 'ไฟล์จะถูกลบออกจากเซิร์ฟเวอร์ ย้อนกลับไม่ได้', confirmText: 'ลบรูป', danger: true })) {
            imageAction(btn, () => api.del(`/api/v1/admin/images/${img.id}`), 'ลบรูปแล้ว');
          }
        }, { class: 'ed-link adm-danger' }))));
}

function drawImages() {
  const groups = [
    ...state.colors.map((c) => ({ title: `สี ${c.name}`, images: c.images })),
    { title: 'ใช้กับทุกสี', images: state.genericImages },
  ].map((g) => ({ ...g, images: [...g.images].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id) }));
  const total = groups.reduce((n, g) => n + g.images.length, 0);
  render(qs('[data-pd-images]'), total === 0
    ? h('p', { class: 'adm-empty' }, 'ยังไม่มีรูป — หน้าร้านจะแสดงภาพวาดแทนพร้อมป้าย "ภาพตัวอย่าง" จนกว่าจะอัปโหลดรูปจริง')
    : groups.filter((g) => g.images.length).map((g) => h('div', { class: 'adm-image-group' },
      h('h3', { class: 'adm-action__title' }, `${g.title} (${g.images.length})`),
      h('div', { class: 'adm-images' }, g.images.map((img, i) => imageCard(img, g.images, i))))));
}

function uploadDialog() {
  return openFormDialog({
    title: 'อัปโหลดรูปสินค้า',
    fields: [
      { name: 'images', label: `ไฟล์รูป (เลือกได้สูงสุด ${MAX_FILES} ไฟล์)`, type: 'file', required: true, accept: 'image/jpeg,image/png,image/webp,image/gif', multiple: true, full: true },
      { name: 'colorId', label: 'เป็นรูปของสี', type: 'select', options: [['', 'ใช้กับทุกสี'], ...state.colors.map((c) => [c.id, c.name])] },
      { name: 'altText', label: 'คำอธิบายภาพ (ไม่บังคับ)', maxlength: 200, placeholder: 'เช่น มุมด้านข้าง' },
    ],
    submitText: 'อัปโหลด',
    onSubmit: async (v, f) => {
      const files = [...f.elements.images.files];
      if (files.length > MAX_FILES) throw new Error(`เลือกได้ไม่เกิน ${MAX_FILES} ไฟล์ต่อครั้ง`);
      const big = files.find((x) => x.size > MAX_BYTES);
      if (big) throw new Error(`ไฟล์ "${big.name}" ใหญ่เกิน 5 MB`);
      const fd = new FormData();
      for (const file of files) fd.append('images', file);
      if (v.colorId) fd.append('colorId', v.colorId);
      if (v.altText) fd.append('altText', v.altText);
      return (await api.post(`/api/v1/admin/products/${productId}/images`, fd, { timeoutMs: 60000 })).data;
    },
  });
}

// ---------------------------------------------------------------- วาด / โหลด
function draw(data) {
  state = data;
  const p = data.product;
  document.title = `${p.name} — Dexsin Admin`;
  qs('[data-pd-title]').textContent = p.name;
  qs('[data-pd-meta]').textContent = `สินค้า #${p.id} · ${STATUS.find((s) => s[0] === p.status)[1]} · ขายแล้ว ${formatNumber(p.soldCount)} คู่`;
  const shop = qs('[data-pd-shop]');
  shop.href = `/product?${new URLSearchParams({ slug: p.slug })}`;
  shop.hidden = p.status !== 'active';
  qs('[data-pd-delete]').hidden = false; // 8.7 server ตัดสินว่าลบถาวรได้หรือต้องเก็บเข้าคลัง
  qs('[data-pd-restore]').hidden = p.status !== 'archived';
  drawForm(p, data.options);
  drawColors();
  drawImages();
  qs('[data-pd-colors-wrap]').hidden = false;
  qs('[data-pd-images-wrap]').hidden = false;
}

async function load() {
  const err = qs('[data-pd-error]');
  err.hidden = true;
  try {
    if (!productId) {
      const { data } = await api.get('/api/v1/admin/products/options');
      qs('[data-pd-title]').textContent = 'เพิ่มสินค้าใหม่';
      qs('[data-pd-meta]').textContent = 'สร้างข้อมูลสินค้าก่อน แล้วจึงเพิ่มสี ไซซ์ สต็อก และรูป';
      drawForm({ status: 'draft', isBookable: true }, data);
      return;
    }
    draw((await api.get(`/api/v1/admin/products/${productId}`)).data);
  } catch (error) {
    if (handleApiError(error)) return;
    const notFound = error instanceof ApiError && [404, 422].includes(error.status);
    qs('[data-pd-title]').textContent = notFound ? 'ไม่พบสินค้า' : 'โหลดไม่สำเร็จ';
    render(err, notFound ? ['ไม่พบสินค้านี้ — ', h('a', { class: 'ed-link', href: '/admin/products' }, 'กลับไปหน้ารายการ')]
      : [`โหลดไม่สำเร็จ: ${error.message} `, h('button', { class: 'ed-link', type: 'button', on: { click: load } }, 'ลองใหม่')]);
    err.hidden = false;
  }
}

if (await initAdmin('product')) {
  if (param !== 'new' && !productId) productId = -1;
  enableLiveValidation(form);
  form.addEventListener('submit', submitProduct);
  qs('[data-pd-add-color]').addEventListener('click', async () => { const d = await colorDialog(); if (d) { draw(d); apiOk('เพิ่มสีแล้ว — เพิ่มไซซ์ต่อได้เลย'); } });
  // 8.7 ลบ / เก็บเข้าคลัง / นำกลับ
  qs('[data-pd-delete]').addEventListener('click', async (e) => {
    if (!state || !state.product) return;
    const btn = e.currentTarget;
    setBusy(btn, true);
    const r = await deleteProduct(state.product.id).finally(() => setBusy(btn, false));
    if (!r) return;
    deletedToast(r);
    if (r.result === 'archived') { draw((await api.get(`/api/v1/admin/products/${state.product.id}`)).data); return; }
    // ลบถาวรแล้ว: ปิดฟอร์มทั้งหมด เหลือทางกลับหน้ารายการ
    for (const el of document.querySelectorAll('main .adm-section, .adm-head__actions')) el.hidden = true;
    qs('[data-pd-meta]').textContent = `สินค้า #${r.product.id} · ลบถาวรแล้ว`;
    render(qs('[data-pd-error]'), `ลบ ${r.product.name} ถาวรแล้ว — `, h('a', { class: 'ed-link', href: '/admin/products' }, 'กลับไปหน้ารายการสินค้า'));
    qs('[data-pd-error]').hidden = false;
  });
  qs('[data-pd-restore]').addEventListener('click', async () => {
    if (!state || !state.product) return;
    const r = await restoreProduct(state.product);
    if (r) { draw(r); apiOk('นำกลับจากคลังแล้ว — สถานะเป็นฉบับร่าง เปลี่ยนเป็นเปิดขายเมื่อพร้อม'); }
  });
  qs('[data-pd-upload]').addEventListener('click', async () => {
    if (!state || !state.product) return;
    const d = await uploadDialog();
    if (d) { draw(d); apiOk('อัปโหลดรูปแล้ว'); }
  });
  load();
}
