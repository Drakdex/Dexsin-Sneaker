/**
 * public/assets/js/admin/redemptions.js — /admin/redemptions รายการแลกของรางวัล (Phase 8.5)
 *   GET  /api/v1/admin/redemptions?status=&q=&page=
 *   POST /api/v1/admin/redemptions/:id { action: approve|fulfill|cancel, note }  (cancel ต้องมีเหตุผล → คืนคะแนน)
 */

import { api } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { toast, withBusy, confirmModal } from '../core/ui.js';
import { REDEMPTION_STATUS, thaiDateTime } from '../core/commerce.js';
import { initAdmin, loadFailed, tableMessage, pager, urlFilters, promptReason, handleApiError } from './shell.js';
import { openFormDialog } from './form-ui.js';

const form = qs('[data-rd-filter]');
let list;

async function act(button, x, action, note, title) {
  await withBusy(button, async () => {
    try {
      await api.post(`/api/v1/admin/redemptions/${x.id}`, { action, note });
      toast({ type: 'success', title, message: `${x.code} · ${x.reward}` });
    } catch (e) { if (!handleApiError(e)) toast({ type: 'error', title: 'ทำรายการไม่สำเร็จ', message: e.message, timeout: 8000 }); }
    await load();
  });
}

function actions(x) {
  const out = [];
  const b = (text, cls, fn) => { const el = h('button', { class: ['ed-btn', 'ed-btn--sm', cls], type: 'button', 'aria-label': `${text} ${x.code}` }, text); el.addEventListener('click', () => fn(el)); out.push(el); };
  if (x.allowed.approve) b('อนุมัติ', 'ed-btn--line', (el) => act(el, x, 'approve', null, 'อนุมัติแล้ว'));
  if (x.allowed.fulfill) {
    b('ส่งมอบแล้ว', null, async (el) => {
      const r = await openFormDialog({
        title: `ส่งมอบ ${x.reward} ให้ ${x.member.name}?`,
        fields: [{ name: 'note', label: 'หมายเหตุ (ไม่บังคับ เช่น รับที่ร้าน/เลขพัสดุ)', maxlength: 255, full: true }],
        submitText: 'บันทึกการส่งมอบ',
        onSubmit: async (v) => v,
      });
      if (r) act(el, x, 'fulfill', r.note, 'บันทึกการส่งมอบแล้ว');
    });
  }
  if (x.allowed.cancel) {
    b('ยกเลิก', 'ed-btn--line', async (el) => {
      const reason = await promptReason({
        title: `ยกเลิก ${x.code}?`,
        message: `คืน ${formatNumber(x.pointsSpent)} คะแนนให้ ${x.member.name} และคืนจำนวนของรางวัล — สมาชิกเห็นเหตุผลในประวัติคะแนน`,
        label: 'เหตุผลที่ยกเลิก', confirmText: 'ยกเลิกและคืนคะแนน', danger: true,
      });
      if (reason && await confirmModal({ title: 'ยืนยันการยกเลิก', message: reason, confirmText: 'ยืนยัน', danger: true })) act(el, x, 'cancel', reason, 'ยกเลิกและคืนคะแนนแล้ว');
    });
  }
  return out.length ? out : h('span', { class: 'adm-muted' }, x.type === 'coupon' ? 'คูปองออกแล้ว' : '–');
}

async function load() {
  const tbody = qs('[data-rd-rows]');
  tbody.setAttribute('aria-busy', 'true');
  try {
    const { data, meta } = await api.get('/api/v1/admin/redemptions', { query: { ...list.query(), limit: 30 } });
    qs('[data-rd-count]').textContent = `พบ ${formatNumber(meta.total)} รายการ`;
    if (!data.length) tableMessage(tbody, 'ไม่มีรายการในสถานะนี้');
    else {
      render(tbody, data.map((x) => h('tr', {},
        h('td', {}, h('strong', {}, x.reward), h('br'), h('small', { class: 'adm-muted' }, `${x.code} · ${thaiDateTime(x.createdAt)} · ${x.type === 'coupon' ? `คูปอง ${x.couponCode || ''}` : 'ของรางวัล'}`),
          x.note ? [h('br'), h('small', { class: 'adm-muted' }, `หมายเหตุ: ${x.note}`)] : null),
        h('td', {}, h('a', { class: 'ed-link', href: `/admin/member?${new URLSearchParams({ id: x.member.id })}` }, x.member.name), h('br'), h('small', { class: 'adm-muted' }, x.member.phone || x.member.email)),
        h('td', { class: 'is-num' }, formatNumber(x.pointsSpent)),
        h('td', {}, h('span', { class: 'cx-status', dataset: { state: x.status } }, x.type === 'coupon' && x.status === 'fulfilled' ? 'ออกคูปองแล้ว' : REDEMPTION_STATUS[x.status]),
          x.handledBy ? [h('br'), h('small', { class: 'adm-muted' }, `โดย ${x.handledBy}`)] : null),
        h('td', {}, h('div', { class: 'adm-row-actions' }, actions(x))))));
    }
    pager(qs('[data-rd-pager]'), meta, (p) => list.go(p));
  } catch (error) { loadFailed(tbody, error, load); } finally { tbody.removeAttribute('aria-busy'); }
}

if (await initAdmin('redemptions')) {
  list = urlFilters({ form, fields: ['q', 'status'], tabs: '[data-rd-tabs]', onChange: load });
  load();
}
