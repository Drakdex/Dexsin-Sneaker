/**
 * public/assets/js/admin/taxonomy.js — /admin/taxonomy แบรนด์และหมวดหมู่ (Phase 8.4)
 *   GET/POST /api/v1/admin/{brands,categories} · PUT/DELETE /api/v1/admin/{brands,categories}/:id
 *   ลบได้เฉพาะรายการที่ยังไม่มีสินค้า (server ตอบ 409 IN_USE พร้อมคำแนะนำให้ปิดใช้งาน)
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
    const del = h('button', { class: 'ed-link adm-danger', type: 'button', disabled: x.productCount > 0, title: x.productCount > 0 ? 'มีสินค้าอยู่ ลบไม่ได้ — ปิดใช้งานแทน' : null }, 'ลบ');
    del.addEventListener('click', async () => {
      if (!(await confirmModal({ title: `ลบ${k.one} ${x.name}?`, message: 'ย้อนกลับไม่ได้', confirmText: 'ลบ', danger: true }))) return;
      await withBusy(del, async () => {
        try { data[kind] = (await api.del(`/api/v1/admin/${kind}/${x.id}`)).data; draw(kind); toast({ type: 'success', title: `ลบ${k.one}แล้ว` }); } catch (error) {
          if (!handleApiError(error)) toast({ type: 'error', title: 'ลบไม่สำเร็จ', message: error.message, timeout: 8000 });
        }
      });
    });
    return h('tr', { class: x.isActive ? null : 'is-off' },
      h('td', {}, x.name, h('br'), h('small', { class: 'adm-muted' }, `${x.slug}${x.parentId ? ` · อยู่ใต้ ${name(x.parentId) || '-'}` : ''}`)),
      h('td', { class: 'is-num' }, formatNumber(x.productCount), h('br'), h('small', { class: 'adm-muted' }, `เปิดขาย ${formatNumber(x.activeCount)}`)),
      h('td', {}, h('span', { class: 'cx-status', dataset: { state: x.isActive ? 'confirmed' : 'cancelled' } }, x.isActive ? 'เปิดใช้งาน' : 'ปิดใช้งาน')),
      h('td', {}, h('div', { class: 'adm-row-actions' }, edit, del)));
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
