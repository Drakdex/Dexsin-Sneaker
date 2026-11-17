/**
 * public/assets/js/admin/admins.js — /admin/admins จัดการผู้ดูแลระบบ (Phase 11.4)
 *   GET  /api/v1/admin/admins               รายชื่อผู้ดูแล
 *   POST /api/v1/admin/admins               { email, reason } ให้สิทธิ์สมาชิกที่สมัครแล้ว
 *   POST /api/v1/admin/admins/:id/revoke    { reason } ถอนสิทธิ์ (ไม่ใช่ตัวเอง · ต้องเหลืออย่างน้อย 1 คน)
 * กติกาจริงอยู่ที่ server — หน้านี้ซ่อนปุ่มถอนสิทธิ์ของตัวเองเพื่อไม่ให้กดผิด
 */

import { api, ApiError } from '../core/api.js';
import { h, qs, render } from '../core/dom.js';
import { toast, withBusy, confirmModal } from '../core/ui.js';
import { validateForm, applyServerErrors, enableLiveValidation, formValues } from '../core/forms.js';
import { thaiDateTime } from '../core/commerce.js';
import { initAdmin, handleApiError, loadFailed, tableMessage } from './shell.js';

const STATUS = { active: 'ใช้งาน', suspended: 'ถูกระงับ' };

function draw(admins) {
  const tbody = qs('[data-ad-rows]');
  if (!admins.length) { tableMessage(tbody, 'ไม่พบผู้ดูแล'); return; }
  const activeCount = admins.filter((a) => a.status === 'active').length;
  render(tbody, admins.map((a) => {
    let action;
    if (a.isSelf) action = h('span', { class: 'adm-muted' }, 'บัญชีของคุณ');
    else if (a.status === 'active' && activeCount <= 1) action = h('span', { class: 'adm-muted' }, 'ผู้ดูแลคนสุดท้าย');
    else {
      action = h('button', { class: 'ed-link adm-link--danger', type: 'button', 'aria-label': `ถอนสิทธิ์ผู้ดูแลของ ${a.name}` }, 'ถอนสิทธิ์');
      action.addEventListener('click', () => revoke(a, action));
    }
    return h('tr', {},
      h('td', {}, a.name, a.isSelf ? h('small', { class: 'adm-muted' }, ' (คุณ)') : null),
      h('td', {}, a.email),
      h('td', {}, STATUS[a.status] || a.status),
      h('td', {}, a.lastLoginAt ? thaiDateTime(a.lastLoginAt) : '–'),
      h('td', {}, action));
  }));
}

async function load() {
  const tbody = qs('[data-ad-rows]');
  tableMessage(tbody, 'กำลังโหลด…');
  try {
    draw((await api.get('/api/v1/admin/admins')).data);
  } catch (error) { loadFailed(tbody, error, load); }
}

/** ถอนสิทธิ์: ถามเหตุผลผ่าน modal ยืนยัน (prompt ของเบราว์เซอร์ไม่ใช้ — ไม่มี validation) */
async function revoke(a, button) {
  const reason = h('input', { class: 'ed-input', id: 'ad-revoke-reason', type: 'text', minlength: 3, maxlength: 200, required: true, autocomplete: 'off' });
  const ok = await confirmModal({
    title: `ถอนสิทธิ์ผู้ดูแลของ ${a.name}?`,
    message: h('div', {},
      h('p', {}, `${a.email} จะกลับเป็นสมาชิกทั่วไปและถูกออกจากระบบทุกอุปกรณ์ทันที`),
      h('div', { class: 'ed-field' }, h('label', { class: 'ed-label', for: 'ad-revoke-reason' }, 'เหตุผล (อย่างน้อย 3 ตัวอักษร)'), reason)),
    confirmText: 'ถอนสิทธิ์', cancelText: 'ไม่ทำ', danger: true,
  });
  if (!ok) return;
  const text = reason.value.trim();
  if (text.length < 3) { toast({ type: 'error', title: 'ยังไม่ได้ถอนสิทธิ์', message: 'กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร' }); return; }
  await withBusy(button, async () => {
    try {
      const { data } = await api.post(`/api/v1/admin/admins/${a.id}/revoke`, { reason: text });
      draw(data.admins);
      toast({ type: 'success', title: `ถอนสิทธิ์ผู้ดูแลของ ${a.name} แล้ว` });
    } catch (error) {
      if (handleApiError(error)) return;
      toast({ type: 'error', title: 'ถอนสิทธิ์ไม่สำเร็จ', message: error.message, timeout: 8000 });
      if (error instanceof ApiError && error.status === 409) load();
    }
  });
}

function initGrant() {
  const form = qs('[data-ad-grant]');
  const submit = form.querySelector('button[type="submit"]');
  enableLiveValidation(form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validateForm(form)) return;
    const v = formValues(form);
    const ok = await confirmModal({
      title: `ให้สิทธิ์ผู้ดูแลแก่ ${v.email}?`,
      message: 'ผู้ดูแลเข้าถึงข้อมูลลูกค้า คำสั่งซื้อ และตั้งค่าร้านได้ทั้งหมด รวมถึงจัดการผู้ดูแลคนอื่น',
      confirmText: 'ให้สิทธิ์',
    });
    if (!ok) return;
    await withBusy(submit, async () => {
      try {
        const { data } = await api.post('/api/v1/admin/admins', { email: v.email, reason: v.reason });
        draw(data.admins);
        form.reset();
        toast({ type: 'success', title: `${data.granted.email} เป็นผู้ดูแลแล้ว`, message: 'ให้ผู้นั้นออกจากระบบแล้วเข้าใหม่ เมนูแผงผู้ดูแลจะปรากฏ' });
      } catch (error) {
        if (handleApiError(error)) return;
        if (error instanceof ApiError && error.status === 422 && Object.keys(error.fieldErrors()).length) {
          applyServerErrors(form, error.fieldErrors());
          return;
        }
        if (error instanceof ApiError && (error.status === 404 || error.status === 409)) {
          applyServerErrors(form, { email: error.message });
          return;
        }
        toast({ type: 'error', title: 'ให้สิทธิ์ไม่สำเร็จ', message: error.message, timeout: 8000 });
      }
    });
  });
}

if (await initAdmin('admins')) {
  initGrant();
  await load();
}
