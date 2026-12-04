/**
 * public/assets/js/admin/taxonomy.js — /admin/taxonomy แบรนด์และหมวดหมู่ (Phase 8.4)
 *   GET/POST /api/v1/admin/{brands,categories} · PUT/DELETE /api/v1/admin/{brands,categories}/:id
 *   8.8 รูปหมวด: POST/DELETE /api/v1/admin/categories/:id/image (ตัวอย่างก่อนอัปโหลด · เปลี่ยน · ลบ)
 *   ลบ: ไม่มีการใช้งาน → ลบได้เลย · มีสินค้า/เงื่อนไขโปรโมชั่น → เลือกรายการที่จะย้ายไป (DELETE ?moveTo=) แล้วลบ
 */

import { api } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { toast, confirmModal, withBusy } from '../core/ui.js';
import { initAdmin, loadFailed, tableMessage, handleApiError } from './shell.js';
import { openFormDialog } from './form-ui.js';

const KIND = {
  brands: { one: 'แบรนด์', rows: () => qs('[data-tx-rows="brands"]') },
  categories: { one: 'หมวดหมู่', rows: () => qs('[data-tx-rows="categories"]') },
};
const data = { brands: [], categories: [] };
const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120);

function dialog(kind, item = null) {
  const k = KIND[kind];
  const fields = [
    { name: 'name', label: 'ชื่อ', required: true, maxlength: 100, value: item && item.name },
    { name: 'slug', label: 'Slug (ใช้ในลิงก์ตัวกรอง)', required: true, maxlength: 120, pattern: '[a-z0-9]+(-[a-z0-9]+)*', patternMessage: 'ใช้ได้เฉพาะ a-z 0-9 และขีดกลาง', value: item && item.slug },
    kind === 'categories' ? {
      name: 'parentId', label: 'หมวดแม่ (ไม่บังคับ)', type: 'select',
      options: [['', 'ไม่มี (หมวดหลัก)'], ...data.categories.filter((c) => !item || c.id !== item.id).map((c) => [c.id, c.name])], value: item && item.parentId,
    } : null,
    { name: 'description', label: 'คำอธิบาย (ไม่บังคับ)', type: 'textarea', maxlength: 1000, value: item && item.description, full: true },
    { name: 'sortOrder', label: 'ลำดับ', type: 'number', min: 0, max: 999, step: 1, value: item ? item.sortOrder : data[kind].length + 1 },
    { name: 'isActive', label: 'เปิดใช้งาน', type: 'checkbox', value: item ? item.isActive : true },
  ].filter(Boolean);
  const p = openFormDialog({
    title: item ? `แก้ไข${k.one} ${item.name}` : `เพิ่ม${k.one}`,
    fields,
    onSubmit: async (v) => (item ? api.put(`/api/v1/admin/${kind}/${item.id}`, v) : api.post(`/api/v1/admin/${kind}`, v)).then((r) => r.data),
  });
  // slug อัตโนมัติจากชื่อ (เฉพาะเพิ่มใหม่ จนกว่าจะแก้ slug เอง)
  if (!item) {
    const f = document.querySelector('dialog.dx-modal[open] form');
    let touched = false;
    f.elements.slug.addEventListener('input', () => { touched = true; });
    f.elements.name.addEventListener('input', () => { if (!touched) f.elements.slug.value = slugify(f.elements.name.value); });
  }
  return p;
}

/**
 * ลบ: ไม่มีการใช้งาน → ยืนยันแล้วลบ · มีสินค้า/เงื่อนไขโปรโมชั่น → เลือกรายการที่จะย้ายไปก่อน (DELETE ?moveTo=)
 * สินค้า คำสั่งซื้อ และประวัติไม่ถูกลบ — ย้ายไปอยู่ใต้รายการใหม่
 */
async function remove(kind, x, btn) {
  const k = KIND[kind];
  const done = (res) => {
    data[kind] = res.data;
    draw(kind);
    const m = res.meta && res.meta.moved;
    const moved = m && m.to ? ` — ย้ายสินค้า ${formatNumber(m.products)} รายการ${m.promotionTargets ? ` และเงื่อนไขโปรโมชั่น ${formatNumber(m.promotionTargets)} รายการ` : ''} ไปที่ ${m.to.name}` : '';
    toast({ type: 'success', title: `ลบ${k.one} ${x.name} แล้ว`, message: moved || undefined });
  };
  const fail = (error) => { if (!handleApiError(error)) toast({ type: 'error', title: 'ลบไม่สำเร็จ', message: error.message, timeout: 8000 }); };
  const inUse = x.productCount > 0 || x.promotionCount > 0;

  if (!inUse) {
    if (!(await confirmModal({ title: `ลบ${k.one} ${x.name}?`, message: `ยังไม่มีสินค้าใน${k.one}นี้ · ลบแล้วย้อนกลับไม่ได้`, confirmText: 'ลบ', danger: true }))) return;
    await withBusy(btn, async () => {
      try { done(await api.del(`/api/v1/admin/${kind}/${x.id}`)); } catch (error) { fail(error); }
    });
    return;
  }

  const others = data[kind].filter((o) => o.id !== x.id);
  if (!others.length) {
    toast({ type: 'error', title: 'ลบไม่ได้', message: `ต้องมี${k.one}อื่นอย่างน้อย 1 รายการให้ย้ายสินค้าไป — เพิ่ม${k.one}ใหม่ก่อน`, timeout: 8000 });
    return;
  }
  const uses = [
    x.productCount ? `สินค้า ${formatNumber(x.productCount)} รายการ (เปิดขาย ${formatNumber(x.activeCount)})` : null,
    x.promotionCount ? `เงื่อนไขโปรโมชั่น ${formatNumber(x.promotionCount)} รายการ` : null,
  ].filter(Boolean).join(' และ ');
  const res = await openFormDialog({
    title: `ลบ${k.one} ${x.name}?`,
    intro: `${k.one}นี้มี${uses} — เลือก${k.one}ที่จะย้ายไปก่อนลบ · สินค้า คำสั่งซื้อ และประวัติเดิมยังอยู่ครบ (ชื่อสินค้าไม่เปลี่ยนตาม) · ลบแล้วย้อนกลับไม่ได้ ถ้าแค่ไม่อยากให้แสดงในร้าน ให้กด "แก้ไข" แล้วปิดใช้งานแทน`,
    fields: [{
      name: 'moveTo', label: `${k.one}ที่จะย้ายสินค้าไป`, type: 'select', required: true, full: true,
      options: [['', `— เลือก${k.one} —`], ...others.map((o) => [o.id, `${o.name}${o.isActive ? '' : ' (ปิดใช้งาน)'} · ${formatNumber(o.productCount)} สินค้า`])],
    }],
    submitText: `ย้ายแล้วลบ${k.one}`,
    danger: true,
    onSubmit: (v) => api.del(`/api/v1/admin/${kind}/${x.id}`, { query: { moveTo: v.moveTo } }),
  });
  if (res) done(res);
}

// ---------------------------------------------------------------- 8.8 รูปจริงของหมวดหมู่
// POST /api/v1/admin/categories/:id/image (multipart ช่อง image) · DELETE /api/v1/admin/categories/:id/image
const IMG_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const IMG_MAX_BYTES = 5 * 1024 * 1024; // server ตรวจซ้ำ (บน Vercel ไม่เกิน 4 MB)

function categoryImageDialog(x) {
  const preview = h('img', { class: 'adm-preview', alt: `ตัวอย่างรูปหมวด ${x.name}`, src: x.image ? x.image.url : null, hidden: !x.image });
  const none = h('p', { class: 'adm-thumb__none adm-cat-preview__none' }, 'ยังไม่มีรูป');
  none.hidden = !!x.image;
  const caption = h('p', { class: 'ed-caption' }, x.image ? 'รูปปัจจุบัน' : 'หน้าร้านแสดงภาพวาดแทนพร้อมป้าย "ภาพตัวอย่าง"');
  let objectUrl = null;
  const p = openFormDialog({
    title: `${x.image ? 'เปลี่ยน' : 'เพิ่ม'}รูปหมวด ${x.name}`,
    intro: 'JPG, PNG หรือ WebP ไม่เกิน 5 MB · แนะนำภาพแนวนอนประมาณ 2:1 พื้นหลังเรียบ หน้าร้านย่อให้เห็นเต็มภาพ (ไม่ตัดขอบ)',
    fields: [
      h('div', { class: 'adm-cat-preview is-full' }, preview, none, caption),
      { name: 'image', label: 'ไฟล์รูป', type: 'file', required: true, accept: IMG_TYPES.join(','), full: true },
    ],
    submitText: 'บันทึกรูป',
    onSubmit: async (v, f) => {
      const file = f.elements.image.files[0];
      if (!IMG_TYPES.includes(file.type)) throw new Error('รองรับเฉพาะไฟล์ JPG, PNG หรือ WebP');
      if (file.size > IMG_MAX_BYTES) throw new Error(`ไฟล์ "${file.name}" ใหญ่เกิน 5 MB`);
      const fd = new FormData();
      fd.append('image', file);
      return (await api.post(`/api/v1/admin/categories/${x.id}/image`, fd, { timeoutMs: 60000 })).data;
    },
  });
  // ตัวอย่างก่อนอัปโหลด (blob: อยู่ใน CSP img-src)
  const input = document.querySelector('dialog.dx-modal[open] input[name="image"]');
  input.addEventListener('change', () => {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    const file = input.files[0];
    if (!file || !IMG_TYPES.includes(file.type)) { caption.textContent = file ? 'ไฟล์นี้ไม่ใช่ JPG, PNG หรือ WebP' : caption.textContent; return; }
    objectUrl = URL.createObjectURL(file);
    preview.src = objectUrl;
    preview.hidden = false;
    none.hidden = true;
    caption.textContent = `ตัวอย่างรูปใหม่ · ${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MB`;
  });
  return p.finally(() => { if (objectUrl) URL.revokeObjectURL(objectUrl); });
}

async function removeCategoryImage(x, btn) {
  if (!(await confirmModal({ title: `ลบรูปหมวด ${x.name}?`, message: 'ไฟล์รูปจะถูกลบ หน้าร้านจะกลับไปแสดงภาพวาดแทนพร้อมป้าย "ภาพตัวอย่าง"', confirmText: 'ลบรูป', danger: true }))) return;
  await withBusy(btn, async () => {
    try {
      data.categories = (await api.del(`/api/v1/admin/categories/${x.id}/image`)).data;
      draw('categories');
      toast({ type: 'success', title: `ลบรูปหมวด ${x.name} แล้ว` });
    } catch (error) { if (!handleApiError(error)) toast({ type: 'error', title: 'ลบรูปไม่สำเร็จ', message: error.message, timeout: 8000 }); }
  });
}

function draw(kind) {
  const k = KIND[kind];
  const rows = k.rows();
  if (!data[kind].length) { tableMessage(rows, `ยังไม่มี${k.one}`); return; }
  const name = (id) => (data.categories.find((c) => c.id === id) || {}).name;
  render(rows, data[kind].map((x) => {
    const edit = h('button', { class: 'ed-link', type: 'button' }, 'แก้ไข');
    edit.addEventListener('click', async () => {
      const list = await dialog(kind, x);
      if (list) { data[kind] = list; draw(kind); toast({ type: 'success', title: `บันทึก${k.one}แล้ว` }); }
    });
    const del = h('button', { class: 'ed-link adm-danger', type: 'button' }, 'ลบ');
    del.addEventListener('click', () => remove(kind, x, del));
    const isCat = kind === 'categories';
    const imgBtn = isCat ? h('button', { class: 'ed-link', type: 'button', 'aria-label': `${x.image ? 'เปลี่ยน' : 'เพิ่ม'}รูปหมวด ${x.name}` }, x.image ? 'เปลี่ยนรูป' : 'เพิ่มรูป') : null;
    if (imgBtn) imgBtn.addEventListener('click', async () => { const list = await categoryImageDialog(x); if (list) { data.categories = list; draw('categories'); toast({ type: 'success', title: `บันทึกรูปหมวด ${x.name} แล้ว` }); } });
    const imgDel = isCat && x.image ? h('button', { class: 'ed-link adm-danger', type: 'button', 'aria-label': `ลบรูปหมวด ${x.name}` }, 'ลบรูป') : null;
    if (imgDel) imgDel.addEventListener('click', () => removeCategoryImage(x, imgDel));
    return h('tr', { class: x.isActive ? null : 'is-off' },
      isCat ? h('td', { class: 'adm-thumb' }, x.image ? h('img', { src: x.image.url, alt: '', loading: 'lazy', width: 64, height: 48 }) : h('span', { class: 'adm-thumb__none' }, 'ไม่มีรูป')) : null,
      h('td', {}, x.name, h('br'), h('small', { class: 'adm-muted' }, `${x.slug}${x.parentId ? ` · อยู่ใต้ ${name(x.parentId) || '-'}` : ''}`)),
      h('td', { class: 'is-num' }, formatNumber(x.productCount), h('br'), h('small', { class: 'adm-muted' }, `เปิดขาย ${formatNumber(x.activeCount)}`)),
      h('td', {}, h('span', { class: 'cx-status', dataset: { state: x.isActive ? 'confirmed' : 'cancelled' } }, x.isActive ? 'เปิดใช้งาน' : 'ปิดใช้งาน')),
      h('td', {}, h('div', { class: 'adm-row-actions' }, edit, imgBtn, imgDel, del)));
  }));
}

async function load(kind) {
  try { data[kind] = (await api.get(`/api/v1/admin/${kind}`)).data; draw(kind); } catch (error) { loadFailed(KIND[kind].rows(), error, () => load(kind)); }
}

if (await initAdmin('taxonomy')) {
  for (const btn of document.querySelectorAll('[data-tx-add]')) {
    btn.addEventListener('click', async () => {
      const kind = btn.dataset.txAdd;
      const list = await dialog(kind);
      if (list) { data[kind] = list; draw(kind); toast({ type: 'success', title: `เพิ่ม${KIND[kind].one}แล้ว` }); }
    });
  }
  await Promise.all([load('brands'), load('categories')]);
}
