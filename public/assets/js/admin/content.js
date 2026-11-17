/**
 * public/assets/js/admin/content.js — /admin/content เนื้อหาหน้าเกี่ยวกับเรา (Phase 8.6)
 *   GET/POST/PUT/DELETE /api/v1/admin/about/sections(/:id) · POST …/sections/:id/image (multipart image)
 *   GET/POST/PUT/DELETE /api/v1/admin/team(/:id)           · POST /api/v1/admin/team/:id/photo (multipart image)
 *   สถานะเนื้อหา (ready/draft/missing) คำนวณที่ server ด้วยกติกาเดียวกับหน้าร้าน
 */

import { api } from '../core/api.js';
import { h, qs, render } from '../core/dom.js';
import { toast, confirmModal, withBusy } from '../core/ui.js';
import { initAdmin, loadFailed, tableMessage, handleApiError } from './shell.js';
import { openFormDialog } from './form-ui.js';

const KEY = { history: 'ประวัติร้าน', origin: 'ที่มาของร้าน', concept: 'แนวคิด', highlight: 'จุดเด่น', gallery: 'ภาพบรรยากาศร้าน' };
const STATE = { ready: ['ข้อมูลจริง', 'confirmed'], draft: ['ร่าง', 'pending'], missing: ['รอข้อมูลจริง', 'pending_payment'] };
const MAX_BYTES = 5 * 1024 * 1024;

const btn = (text, fn, cls = 'ed-link') => {
  const b = h('button', { class: cls, type: 'button' }, text);
  b.addEventListener('click', async () => { try { await fn(b); } catch (e) { if (!handleApiError(e)) toast({ type: 'error', title: 'ทำรายการไม่สำเร็จ', message: e.message }); } });
  return b;
};

function uploadDialog(title, url, current) {
  return openFormDialog({
    title,
    fields: [
      current ? h('img', { class: 'adm-preview is-full', src: current.url, alt: '' }) : null,
      { name: 'image', label: 'ไฟล์รูป (JPG/PNG/WebP/GIF ไม่เกิน 5 MB)', type: 'file', required: true, accept: 'image/jpeg,image/png,image/webp,image/gif', full: true },
    ].filter(Boolean),
    submitText: 'อัปโหลด',
    onSubmit: async (v, f) => {
      const file = f.elements.image.files[0];
      if (file.size > MAX_BYTES) throw new Error('ไฟล์ใหญ่เกิน 5 MB');
      const fd = new FormData();
      fd.append('image', file);
      return (await api.post(url, fd, { timeoutMs: 60000 })).data;
    },
  });
}

// ---------------------------------------------------------------- ส่วนเนื้อหา
function sectionDialog(s = null) {
  return openFormDialog({
    title: s ? `แก้ไข ${s.title || KEY[s.key]}` : 'เพิ่มส่วนเนื้อหา',
    wide: true,
    intro: 'ข้อความที่ยังไม่ใช่ข้อมูลจริง ให้ขึ้นต้นด้วย [ร่าง] หรือเขียนทั้งหมดในวงเล็บ [รอข้อมูลจริง…] — หน้าเว็บจะติดป้ายให้',
    fields: [
      { name: 'sectionKey', label: 'ประเภท', type: 'select', options: Object.entries(KEY), value: s ? s.key : 'highlight' },
      { name: 'sortOrder', label: 'ลำดับ', type: 'number', min: 0, max: 999, step: 1, value: s ? s.sortOrder : 10 },
      { name: 'title', label: 'หัวข้อ', maxlength: 200, value: s && s.title, full: true },
      { name: 'body', label: 'เนื้อหา', type: 'textarea', rows: 6, maxlength: 5000, value: s && s.body, full: true },
      { name: 'isActive', label: 'แสดงบนหน้าเว็บ', type: 'checkbox', value: s ? s.isActive : true },
    ],
    onSubmit: async (v) => (s ? await api.put(`/api/v1/admin/about/sections/${s.id}`, v) : await api.post('/api/v1/admin/about/sections', v)).data,
  });
}

function drawSections(rows) {
  const tb = qs('[data-cn-sections]');
  if (!rows.length) { tableMessage(tb, 'ยังไม่มีเนื้อหา'); return; }
  render(tb, rows.map((s) => h('tr', { class: s.isActive ? null : 'is-off' },
    h('td', {}, h('strong', {}, s.title || '–'), h('br'), h('small', { class: 'adm-muted' }, `${KEY[s.key] || s.key} · ลำดับ ${s.sortOrder}`)),
    h('td', {}, h('small', { class: 'adm-muted adm-clamp' }, s.body || '–')),
    h('td', { class: 'adm-thumb' }, s.image ? h('img', { src: s.image.url, alt: '', loading: 'lazy' }) : h('span', { class: 'adm-thumb__none' }, s.key === 'gallery' ? 'ต้องมีรูป' : 'ไม่มีรูป')),
    h('td', {}, h('span', { class: 'cx-status', dataset: { state: STATE[s.state][1] } }, STATE[s.state][0]), s.isActive ? null : [h('br'), h('small', { class: 'adm-muted' }, 'ซ่อนอยู่')]),
    h('td', {}, h('div', { class: 'adm-row-actions' },
      btn('แก้ไข', async () => { const d = await sectionDialog(s); if (d) { drawSections(d); toast({ type: 'success', title: 'บันทึกเนื้อหาแล้ว' }); } }),
      btn(s.image ? 'เปลี่ยนรูป' : 'เพิ่มรูป', async () => { const d = await uploadDialog(`รูปประกอบ: ${s.title || KEY[s.key]}`, `/api/v1/admin/about/sections/${s.id}/image`, s.image); if (d) { drawSections(d); toast({ type: 'success', title: 'อัปโหลดรูปแล้ว' }); } }),
      btn('ลบ', async (b) => {
        if (!(await confirmModal({ title: `ลบ "${s.title || KEY[s.key]}"?`, message: 'เนื้อหาและรูปจะถูกลบถาวร', confirmText: 'ลบ', danger: true }))) return;
        await withBusy(b, async () => { drawSections((await api.del(`/api/v1/admin/about/sections/${s.id}`)).data); toast({ type: 'success', title: 'ลบแล้ว' }); });
      }, 'ed-link adm-danger'))))));
}

// ---------------------------------------------------------------- ทีมงาน
function memberDialog(m = null) {
  return openFormDialog({
    title: m ? `แก้ไข ${m.name}` : 'เพิ่มทีมงาน',
    fields: [
      { name: 'name', label: 'ชื่อ', required: true, maxlength: 150, value: m && m.name },
      { name: 'roleTitle', label: 'ตำแหน่ง', required: true, maxlength: 100, value: m && m.roleTitle },
      { name: 'bio', label: 'แนะนำตัว (ไม่บังคับ)', type: 'textarea', maxlength: 500, value: m && m.bio, full: true },
      { name: 'sortOrder', label: 'ลำดับ', type: 'number', min: 0, max: 999, step: 1, value: m ? m.sortOrder : 0 },
      { name: 'isActive', label: 'แสดงบนหน้าเว็บ', type: 'checkbox', value: m ? m.isActive : true },
    ],
    onSubmit: async (v) => (m ? await api.put(`/api/v1/admin/team/${m.id}`, v) : await api.post('/api/v1/admin/team', v)).data,
  });
}

function drawTeam(rows) {
  const tb = qs('[data-cn-team]');
  if (!rows.length) { tableMessage(tb, 'ยังไม่มีทีมงาน — หน้าเกี่ยวกับเราแสดงป้าย "รอข้อมูลจริง" ในส่วนทีมงาน'); return; }
  render(tb, rows.map((m) => h('tr', { class: m.isActive ? null : 'is-off' },
    h('td', { class: 'adm-thumb' }, m.photo ? h('img', { src: m.photo.url, alt: '', loading: 'lazy' }) : h('span', { class: 'adm-thumb__none' }, 'ไม่มีรูป')),
    h('td', {}, h('strong', {}, m.name), h('br'), h('small', { class: 'adm-muted' }, m.roleTitle)),
    h('td', {}, h('span', { class: 'cx-status', dataset: { state: m.isActive ? 'confirmed' : 'cancelled' } }, m.isActive ? 'แสดงอยู่' : 'ซ่อนอยู่')),
    h('td', {}, h('div', { class: 'adm-row-actions' },
      btn('แก้ไข', async () => { const d = await memberDialog(m); if (d) { drawTeam(d); toast({ type: 'success', title: 'บันทึกแล้ว' }); } }),
      btn(m.photo ? 'เปลี่ยนรูป' : 'เพิ่มรูป', async () => { const d = await uploadDialog(`รูปของ ${m.name}`, `/api/v1/admin/team/${m.id}/photo`, m.photo); if (d) { drawTeam(d); toast({ type: 'success', title: 'อัปโหลดรูปแล้ว' }); } }),
      btn('ลบ', async (b) => {
        if (!(await confirmModal({ title: `ลบ ${m.name}?`, message: 'ข้อมูลและรูปจะถูกลบถาวร', confirmText: 'ลบ', danger: true }))) return;
        await withBusy(b, async () => { drawTeam((await api.del(`/api/v1/admin/team/${m.id}`)).data); toast({ type: 'success', title: 'ลบแล้ว' }); });
      }, 'ed-link adm-danger'))))));
}

async function loadSections() { try { drawSections((await api.get('/api/v1/admin/about/sections')).data); } catch (e) { loadFailed(qs('[data-cn-sections]'), e, loadSections); } }
async function loadTeam() { try { drawTeam((await api.get('/api/v1/admin/team')).data); } catch (e) { loadFailed(qs('[data-cn-team]'), e, loadTeam); } }

if (await initAdmin('content')) {
  qs('[data-cn-add-section]').addEventListener('click', async () => { const d = await sectionDialog(); if (d) { drawSections(d); toast({ type: 'success', title: 'เพิ่มเนื้อหาแล้ว' }); } });
  qs('[data-cn-add-member]').addEventListener('click', async () => { const d = await memberDialog(); if (d) { drawTeam(d); toast({ type: 'success', title: 'เพิ่มทีมงานแล้ว' }); } });
  await Promise.all([loadSections(), loadTeam()]);
}
