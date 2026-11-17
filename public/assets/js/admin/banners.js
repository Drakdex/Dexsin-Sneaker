/**
 * public/assets/js/admin/banners.js — /admin/banners แบนเนอร์หน้าแรก (Phase 8.4)
 *   GET /api/v1/admin/banners · POST (multipart: image + ข้อมูล) · PUT /:id (เปลี่ยนรูปได้) · DELETE /:id
 *   ลิงก์ต้องเป็น path ภายในเว็บ เช่น /shop?on_sale=1 (server ตรวจซ้ำ) · ช่วงเวลาแสดงตามเวลาร้าน
 */

import { api } from '../core/api.js';
import { h, qs, render } from '../core/dom.js';
import { toast, confirmModal, withBusy } from '../core/ui.js';
import { thaiDateTime } from '../core/commerce.js';
import { initAdmin, loadFailed, handleApiError } from './shell.js';
import { openFormDialog } from './form-ui.js';

const PLACEMENT = { hero: 'Hero หน้าแรก', promo_strip: 'แถบโปรโมชั่น', category: 'หน้าหมวดหมู่' };
const MAX_BYTES = 5 * 1024 * 1024;
let list = [];

function dialog(b = null) {
  return openFormDialog({
    title: b ? `แก้ไขแบนเนอร์ ${b.title}` : 'เพิ่มแบนเนอร์',
    wide: true,
    fields: [
      { name: 'image', label: b ? 'เปลี่ยนรูป (ไม่บังคับ)' : 'รูปแบนเนอร์', type: 'file', required: !b, accept: 'image/jpeg,image/png,image/webp,image/gif', full: true, hint: 'แนะนำแนวนอน 12:5 เช่น 2400 × 1000 px ไม่เกิน 5 MB' },
      { name: 'title', label: 'หัวข้อ', required: true, maxlength: 150, value: b && b.title, full: true },
      { name: 'subtitle', label: 'ข้อความรอง (ไม่บังคับ)', maxlength: 255, value: b && b.subtitle, full: true },
      { name: 'ctaLabel', label: 'ข้อความปุ่ม (ไม่บังคับ)', maxlength: 50, value: b && b.ctaLabel },
      { name: 'linkUrl', label: 'ลิงก์ในเว็บ (ไม่บังคับ)', maxlength: 255, pattern: '/[^\\s<>"\']*', patternMessage: 'ต้องขึ้นต้นด้วย / เช่น /shop?on_sale=1', value: b && b.linkUrl, placeholder: '/shop?on_sale=1' },
      { name: 'placement', label: 'ตำแหน่ง', type: 'select', options: Object.entries(PLACEMENT), value: (b && b.placement) || 'hero' },
      { name: 'sortOrder', label: 'ลำดับ', type: 'number', min: 0, max: 999, step: 1, value: b ? b.sortOrder : list.length + 1 },
      { name: 'startsAt', label: 'เริ่มแสดง (ไม่บังคับ)', type: 'datetime', value: b && b.startsAt },
      { name: 'endsAt', label: 'สิ้นสุด (ไม่บังคับ)', type: 'datetime', value: b && b.endsAt },
      { name: 'isActive', label: 'เปิดแสดง', type: 'checkbox', value: b ? b.isActive : true },
    ],
    onSubmit: async (v, f) => {
      const file = f.elements.image.files[0];
      if (file && file.size > MAX_BYTES) throw new Error('ไฟล์ใหญ่เกิน 5 MB');
      if (v.startsAt && v.endsAt && v.endsAt <= v.startsAt) throw new Error('เวลาสิ้นสุดต้องหลังเวลาเริ่ม');
      const fd = new FormData();
      if (file) fd.append('image', file);
      for (const [k, val] of Object.entries(v)) if (val !== null && val !== undefined) fd.append(k, String(val));
      const r = b ? await api.put(`/api/v1/admin/banners/${b.id}`, fd, { timeoutMs: 60000 }) : await api.post('/api/v1/admin/banners', fd, { timeoutMs: 60000 });
      return r.data;
    },
  });
}

function draw() {
  const box = qs('[data-bn-list]');
  if (!list.length) { render(box, h('p', { class: 'adm-empty' }, 'ยังไม่มีแบนเนอร์ — หน้าแรกจะแสดงส่วน Hero แบบไม่มีแบนเนอร์')); return; }
  render(box, list.map((b) => {
    const edit = h('button', { class: 'ed-link', type: 'button' }, 'แก้ไข');
    edit.addEventListener('click', async () => { const d = await dialog(b); if (d) { list = d; draw(); toast({ type: 'success', title: 'บันทึกแบนเนอร์แล้ว' }); } });
    const del = h('button', { class: 'ed-link adm-danger', type: 'button' }, 'ลบ');
    del.addEventListener('click', async () => {
      if (!(await confirmModal({ title: `ลบแบนเนอร์ ${b.title}?`, message: 'รูปจะถูกลบออกจากเซิร์ฟเวอร์ ย้อนกลับไม่ได้', confirmText: 'ลบ', danger: true }))) return;
      await withBusy(del, async () => {
        try { list = (await api.del(`/api/v1/admin/banners/${b.id}`)).data; draw(); toast({ type: 'success', title: 'ลบแบนเนอร์แล้ว' }); } catch (error) {
          if (!handleApiError(error)) toast({ type: 'error', title: 'ลบไม่สำเร็จ', message: error.message });
        }
      });
    });
    const period = b.startsAt || b.endsAt ? `${b.startsAt ? thaiDateTime(b.startsAtIso) : 'ตั้งแต่ตอนนี้'} – ${b.endsAt ? thaiDateTime(b.endsAtIso) : 'ไม่กำหนด'}` : 'แสดงตลอด';
    return h('article', { class: ['adm-banner', b.live ? 'is-live' : null] },
      h('img', { src: b.image.url, alt: '', loading: 'lazy' }),
      h('div', { class: 'adm-banner__body' },
        h('h3', { class: 'adm-action__title' }, b.title),
        b.subtitle ? h('p', { class: 'adm-muted' }, b.subtitle) : null,
        h('p', { class: 'ed-caption' }, `${PLACEMENT[b.placement]} · ลำดับ ${b.sortOrder} · ${period}`),
        h('p', { class: 'ed-caption' }, b.linkUrl ? `ลิงก์ ${b.linkUrl}${b.ctaLabel ? ` (ปุ่ม "${b.ctaLabel}")` : ''}` : 'ไม่มีลิงก์'),
        h('span', { class: 'cx-status', dataset: { state: b.live ? 'confirmed' : 'cancelled' } }, b.live ? 'กำลังแสดง' : b.isActive ? 'ยังไม่ถึง/เลยช่วงเวลา' : 'ปิดอยู่'),
        h('div', { class: 'adm-row-actions' }, edit, del)));
  }));
}

async function load() {
  try { list = (await api.get('/api/v1/admin/banners')).data; draw(); } catch (error) { loadFailed(qs('[data-bn-list]'), error, load); }
}

if (await initAdmin('banners')) {
  qs('[data-bn-add]').addEventListener('click', async () => { const d = await dialog(); if (d) { list = d; draw(); toast({ type: 'success', title: 'เพิ่มแบนเนอร์แล้ว' }); } });
  load();
}
