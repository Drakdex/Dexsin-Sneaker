/**
 * public/assets/js/admin/promotions.js — /admin/promotions โปรโมชั่นและรหัสส่วนลด (Phase 8.5)
 *   GET  /api/v1/admin/promotions?state=&q=&page= · GET /promotions/options · GET /promotions/:id
 *   POST /api/v1/admin/promotions · PUT /promotions/:id · DELETE /promotions/:id (เคยใช้ = soft delete)
 *   POST /promotions/:id/image (multipart image) · DELETE /promotions/:id/image
 */

import { api } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { toast, confirmModal, withBusy } from '../core/ui.js';
import { money, thaiDateTime } from '../core/commerce.js';
import { initAdmin, loadFailed, tableMessage, pager, urlFilters, handleApiError } from './shell.js';
import { openFormDialog } from './form-ui.js';

const STATE = { live: ['กำลังใช้งาน', 'confirmed'], scheduled: ['ยังไม่เริ่ม', 'pending'], ended: ['หมดอายุ/ครบสิทธิ์', 'expired'], inactive: ['ปิดอยู่', 'cancelled'], deleted: ['ลบแล้ว', 'cancelled'] };
let list;
let options = null;

const discountText = (p) => (p.discountType === 'percent'
  ? `ลด ${formatNumber(p.discountValue)}%${p.maxDiscount ? ` (สูงสุด ${money(p.maxDiscount)})` : ''}`
  : `ลด ${money(p.discountValue)}`);

/** กลุ่มช่องติ๊กเป้าหมาย + ช่องค้นหา (สินค้ามีหลายรายการ) */
function targetGroup(name, label, items, selected, searchable = false) {
  const chosen = new Set(selected);
  const boxes = items.map((x) => h('label', { class: 'adm-size', dataset: { name: x.name.toLowerCase() } },
    h('input', { type: 'checkbox', name, value: String(x.id), checked: chosen.has(x.id) }), h('span', {}, x.name)));
  const filter = searchable ? h('input', {
    class: 'ed-input', type: 'search', placeholder: `ค้นหา${label}`, 'aria-label': `ค้นหา${label}`,
    on: { input: (e) => { const t = e.target.value.trim().toLowerCase(); for (const b of boxes) b.hidden = t && !b.dataset.name.includes(t); } },
  }) : null;
  return h('fieldset', { class: 'adm-sizes adm-targets is-full' }, h('legend', { class: 'ed-label' }, label), filter, boxes);
}

async function dialog(id = null) {
  const data = id ? (await api.get(`/api/v1/admin/promotions/${id}`)).data : { promotion: null, options: options || (options = (await api.get('/api/v1/admin/promotions/options')).data) };
  const p = data.promotion;
  const o = data.options;
  const targets = h('div', { class: 'is-full adm-targets-wrap' },
    targetGroup('categoryIds', 'หมวดหมู่', o.categories, p ? p.categoryIds : []),
    targetGroup('brandIds', 'แบรนด์', o.brands, p ? p.brandIds : []),
    targetGroup('productIds', 'สินค้า', o.products, p ? p.productIds : [], true));
  const out = openFormDialog({
    title: p ? `แก้ไข ${p.name}` : 'เพิ่มโปรโมชั่น',
    wide: true,
    intro: p && p.usedCount ? `ถูกใช้ไปแล้ว ${formatNumber(p.usedCount)} ครั้ง — การแก้ไขมีผลกับการใช้ครั้งถัดไปเท่านั้น (คำสั่งซื้อเดิมไม่เปลี่ยน)` : null,
    fields: [
      { name: 'name', label: 'ชื่อโปรโมชั่น', required: true, minlength: 2, maxlength: 150, value: p && p.name, full: true },
      { name: 'code', label: 'รหัสส่วนลด (เว้นว่าง = แสดงอย่างเดียว ไม่มีรหัส)', minlength: 3, maxlength: 40, pattern: '[A-Za-z0-9_\\-]+', patternMessage: 'ใช้ได้เฉพาะ A-Z 0-9 _ -', value: p && p.code },
      { name: 'discountType', label: 'ประเภทส่วนลด', type: 'select', options: [['percent', 'เปอร์เซ็นต์ (%)'], ['fixed', 'จำนวนเงิน (บาท)']], value: p ? p.discountType : 'percent' },
      { name: 'discountValue', label: 'มูลค่าส่วนลด', type: 'number', required: true, min: 0.01, step: '0.01', value: p && p.discountValue },
      { name: 'maxDiscount', label: 'ลดสูงสุด (บาท, เฉพาะแบบ %)', type: 'number', min: 0, step: '0.01', value: p && p.maxDiscount },
      { name: 'minOrder', label: 'ยอดซื้อขั้นต่ำ (บาท)', type: 'number', min: 0, step: '0.01', value: p ? p.minOrder : 0 },
      { name: 'startsAt', label: 'เริ่ม', type: 'datetime', required: true, value: p && p.startsAt },
      { name: 'endsAt', label: 'สิ้นสุด', type: 'datetime', required: true, value: p && p.endsAt },
      { name: 'usageLimitTotal', label: 'จำกัดสิทธิ์ทั้งหมด (เว้นว่าง = ไม่จำกัด)', type: 'number', min: Math.max(1, p ? p.usedCount : 1), step: 1, value: p && p.usageLimitTotal },
      { name: 'usageLimitPerUser', label: 'จำกัดต่อสมาชิก (เว้นว่าง = ไม่จำกัด)', type: 'number', min: 1, step: 1, value: p && p.usageLimitPerUser },
      { name: 'appliesTo', label: 'ใช้กับ', type: 'select', options: [['all', 'สินค้าทุกรายการ'], ['targets', 'เฉพาะหมวด/แบรนด์/สินค้าที่เลือก']], value: p ? p.appliesTo : 'all' },
      { name: 'description', label: 'รายละเอียด (แสดงหน้าแรก)', type: 'textarea', maxlength: 1000, value: p && p.description, full: true },
      targets,
      { name: 'showOnHomepage', label: 'แสดงบนหน้าแรก', type: 'checkbox', value: p ? p.showOnHomepage : false },
      { name: 'isActive', label: 'เปิดใช้งาน', type: 'checkbox', value: p ? p.isActive : true },
    ],
    onSubmit: async (v, f) => {
      const ids = (n) => [...f.querySelectorAll(`input[name="${n}"]:checked`)].map((i) => Number(i.value));
      const body = { ...v, categoryIds: ids('categoryIds'), brandIds: ids('brandIds'), productIds: ids('productIds') };
      if (body.appliesTo === 'targets' && !(body.categoryIds.length + body.brandIds.length + body.productIds.length)) throw new Error('เลือกหมวด แบรนด์ หรือสินค้าที่ร่วมรายการอย่างน้อย 1 รายการ');
      if (body.startsAt && body.endsAt && body.endsAt <= body.startsAt) throw new Error('เวลาสิ้นสุดต้องหลังเวลาเริ่ม');
      return (p ? await api.put(`/api/v1/admin/promotions/${p.id}`, body) : await api.post('/api/v1/admin/promotions', body)).data;
    },
  });
  // แสดงกลุ่มเป้าหมายเฉพาะเมื่อเลือก "เฉพาะที่เลือก"
  const f = document.querySelector('dialog.dx-modal[open] form');
  const sync = () => { targets.hidden = f.elements.appliesTo.value !== 'targets'; };
  f.elements.appliesTo.addEventListener('change', sync);
  sync();
  return out;
}

function imageDialog(p) {
  return openFormDialog({
    title: `รูปโปรโมชั่น ${p.name}`,
    intro: p.image ? 'มีรูปอยู่แล้ว — อัปโหลดใหม่เพื่อแทนที่' : 'รูปแสดงในการ์ดโปรโมชั่นบนหน้าแรก (เมื่อเปิด "แสดงบนหน้าแรก")',
    fields: [
      p.image ? h('img', { class: 'adm-preview is-full', src: p.image.url, alt: '' }) : null,
      { name: 'image', label: 'ไฟล์รูป (JPG/PNG/WebP/GIF ไม่เกิน 5 MB)', type: 'file', required: true, accept: 'image/jpeg,image/png,image/webp,image/gif', full: true },
    ].filter(Boolean),
    submitText: 'อัปโหลด',
    onSubmit: async (v, f) => {
      const file = f.elements.image.files[0];
      if (file.size > 5 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกิน 5 MB');
      const fd = new FormData();
      fd.append('image', file);
      return (await api.post(`/api/v1/admin/promotions/${p.id}/image`, fd, { timeoutMs: 60000 })).data;
    },
  });
}

function row(p) {
  const btn = (text, fn, cls = 'ed-link') => {
    const b = h('button', { class: cls, type: 'button' }, text);
    b.addEventListener('click', async () => {
      try { await fn(b); } catch (e) { if (!handleApiError(e)) toast({ type: 'error', title: 'ทำรายการไม่สำเร็จ', message: e.message }); }
    });
    return b;
  };
  const deleted = p.state === 'deleted';
  return h('tr', { class: deleted || p.state === 'inactive' ? 'is-off' : null },
    h('td', {}, h('strong', {}, p.name), h('br'),
      h('small', { class: 'adm-muted' }, p.code ? `รหัส ${p.code}` : 'ไม่มีรหัส (แสดงอย่างเดียว)'),
      p.showOnHomepage ? h('small', { class: 'adm-muted' }, ' · หน้าแรก') : null, p.image ? h('small', { class: 'adm-muted' }, ' · มีรูป') : null),
    h('td', {}, discountText(p), h('br'), h('small', { class: 'adm-muted' }, `${p.minOrder ? `ขั้นต่ำ ${money(p.minOrder)}` : 'ไม่มีขั้นต่ำ'} · ${p.appliesTo === 'all' ? 'ทุกสินค้า' : 'เฉพาะที่เลือก'}`)),
    h('td', {}, thaiDateTime(p.startsAtIso), h('br'), h('small', { class: 'adm-muted' }, `ถึง ${thaiDateTime(p.endsAtIso)}`)),
    h('td', {}, `${formatNumber(p.usedCount)}${p.usageLimitTotal ? ` / ${formatNumber(p.usageLimitTotal)}` : ''}`, h('br'),
      h('small', { class: 'adm-muted' }, p.usageLimitPerUser ? `คนละ ${p.usageLimitPerUser} ครั้ง` : 'ไม่จำกัดต่อคน')),
    h('td', {}, h('span', { class: 'cx-status', dataset: { state: STATE[p.state][1] } }, STATE[p.state][0])),
    h('td', {}, deleted ? h('span', { class: 'adm-muted' }, '–') : h('div', { class: 'adm-row-actions' },
      btn('แก้ไข', async () => { if (await dialog(p.id)) { toast({ type: 'success', title: 'บันทึกโปรโมชั่นแล้ว' }); load(); } }),
      btn('รูป', async () => { if (await imageDialog(p)) { toast({ type: 'success', title: 'อัปโหลดรูปแล้ว' }); load(); } }),
      p.image ? btn('ลบรูป', async (b) => {
        if (!(await confirmModal({ title: 'ลบรูปโปรโมชั่น?', message: 'ไฟล์จะถูกลบออกจากเซิร์ฟเวอร์', confirmText: 'ลบรูป', danger: true }))) return;
        await withBusy(b, async () => { try { await api.del(`/api/v1/admin/promotions/${p.id}/image`); toast({ type: 'success', title: 'ลบรูปแล้ว' }); load(); } catch (e) { if (!handleApiError(e)) toast({ type: 'error', title: 'ลบไม่สำเร็จ', message: e.message }); } });
      }) : null,
      btn('ลบ', async (b) => {
        const ok = await confirmModal({
          title: `ลบโปรโมชั่น ${p.name}?`,
          message: p.usedCount ? 'โปรโมชั่นนี้เคยถูกใช้ ระบบจะปิดและซ่อนไว้ (ประวัติคำสั่งซื้อยังอ้างอิงได้)' : 'ยังไม่เคยถูกใช้ — ลบออกจากระบบถาวร',
          confirmText: 'ลบ', danger: true,
        });
        if (!ok) return;
        await withBusy(b, async () => {
          try {
            const { data } = await api.del(`/api/v1/admin/promotions/${p.id}`);
            toast({ type: 'success', title: data.soft ? 'ปิดและซ่อนโปรโมชั่นแล้ว (เคยถูกใช้)' : 'ลบโปรโมชั่นแล้ว' });
            load();
          } catch (e) { if (!handleApiError(e)) toast({ type: 'error', title: 'ลบไม่สำเร็จ', message: e.message }); }
        });
      }, 'ed-link adm-danger'))));
}

async function load() {
  const tbody = qs('[data-pm-rows]');
  tbody.setAttribute('aria-busy', 'true');
  try {
    const { data, meta } = await api.get('/api/v1/admin/promotions', { query: { ...list.query(), limit: 30 } });
    qs('[data-pm-personal]').textContent = `คูปองส่วนตัวจากการแลกคะแนน ${formatNumber(meta.personalCoupons)} ใบ (จัดการผ่านรายการแลก)`;
    if (!data.length) tableMessage(tbody, 'ไม่มีโปรโมชั่นในสถานะนี้');
    else render(tbody, data.map(row));
    pager(qs('[data-pm-pager]'), meta, (p) => list.go(p));
  } catch (error) { loadFailed(tbody, error, load); } finally { tbody.removeAttribute('aria-busy'); }
}

if (await initAdmin('promotions')) {
  list = urlFilters({ form: null, fields: ['state', 'q'], tabs: '[data-pm-tabs]', onChange: load });
  qs('[data-pm-add]').addEventListener('click', async () => {
    try { if (await dialog()) { toast({ type: 'success', title: 'เพิ่มโปรโมชั่นแล้ว' }); load(); } } catch (e) { if (!handleApiError(e)) toast({ type: 'error', title: 'เปิดฟอร์มไม่สำเร็จ', message: e.message }); }
  });
  load();
}
