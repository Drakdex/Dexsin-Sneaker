/**
 * public/assets/js/admin/stock-ui.js — กล่องจัดการสต็อกต่อ SKU (ใช้ทั้งหน้าสินค้าและหน้าสต็อก, Phase 8.4)
 *   restockDialog(v)    POST /api/v1/admin/variants/:id/restock { quantity, note }
 *   adjustDialog(v)     POST /api/v1/admin/variants/:id/adjust  { quantityOnHand, note(เหตุผลบังคับ) } · ห้ามต่ำกว่าที่ถูกจอง
 *   variantDialog(v)    PATCH /api/v1/admin/variants/:id        { isActive, lowStockThreshold }
 *   movementsDialog(v)  GET  /api/v1/admin/variants/:id/movements (แบ่งหน้า)
 *   v = { id, sku, product?, color, size, onHand, reserved, available, threshold, isActive }
 * ทุกฟังก์ชันคืน Promise<variant ใหม่ | null>
 */

import { api } from '../core/api.js';
import { h, render, formatNumber } from '../core/dom.js';
import { thaiDateTime } from '../core/commerce.js';
import { openFormDialog } from './form-ui.js';

const label = (v) => `${v.sku}${v.color ? ` · ${v.color}` : ''}${v.size ? ` · ${v.size}` : ''}`;
const nowLine = (v) => `คงคลัง ${formatNumber(v.onHand)} · ถูกจอง/รอชำระ ${formatNumber(v.reserved)} · พร้อมขาย ${formatNumber(v.available)}`;

export async function restockDialog(v) {
  const out = await openFormDialog({
    title: `เติมสต็อก ${label(v)}`,
    intro: nowLine(v),
    fields: [
      { name: 'quantity', label: 'จำนวนที่รับเข้า (คู่)', type: 'number', required: true, min: 1, max: 9999, step: 1 },
      { name: 'note', label: 'หมายเหตุ (เช่น เลขใบรับของ)', maxlength: 200 },
    ],
    submitText: 'เติมสต็อก',
    onSubmit: async (val) => (await api.post(`/api/v1/admin/variants/${v.id}/restock`, val)).data.variant,
  });
  return out;
}

export async function adjustDialog(v) {
  return openFormDialog({
    title: `ปรับยอดคงคลัง ${label(v)}`,
    intro: `${nowLine(v)} — ใช้เมื่อนับสต็อกจริงไม่ตรง/ของเสีย ห้ามต่ำกว่าจำนวนที่ถูกจอง (${formatNumber(v.reserved)})`,
    fields: [
      { name: 'quantityOnHand', label: 'ยอดคงคลังที่นับได้จริง', type: 'number', required: true, min: v.reserved, max: 99999, step: 1, value: v.onHand },
      { name: 'note', label: 'เหตุผล (บันทึกในประวัติ)', type: 'textarea', required: true, minlength: 3, maxlength: 200 },
    ],
    submitText: 'บันทึกการปรับยอด',
    onSubmit: async (val) => (await api.post(`/api/v1/admin/variants/${v.id}/adjust`, val)).data.variant,
  });
}

export async function variantDialog(v) {
  return openFormDialog({
    title: `ตั้งค่า ${label(v)}`,
    fields: [
      { name: 'isActive', label: 'เปิดขายไซซ์นี้', type: 'checkbox', value: v.isActive, hint: 'ปิดแล้วลูกค้าเลือกไซซ์นี้ไม่ได้ (สต็อกยังอยู่)' },
      { name: 'lowStockThreshold', label: 'แจ้งเตือนเมื่อพร้อมขายเหลือไม่เกิน (คู่)', type: 'number', required: true, min: 0, max: 999, step: 1, value: v.threshold },
    ],
    onSubmit: async (val) => (await api.patch(`/api/v1/admin/variants/${v.id}`, val)).data.variant,
  });
}

const TYPE = { restock: 'รับเข้า', adjustment: 'ปรับยอด', reserve: 'กันไว้', release: 'คืนที่กันไว้', sale: 'ขาย', return: 'รับคืน' };
const REF = { order: 'คำสั่งซื้อ', booking: 'การจอง', admin: 'ผู้ดูแล', system: 'ระบบ' };

export function movementsDialog(v) {
  return new Promise((resolve) => {
    const tbody = h('tbody', {}, h('tr', {}, h('td', { colspan: 5, class: 'adm-empty' }, 'กำลังโหลด…')));
    const pagerBox = h('div', { class: 'adm-pager' });
    const dialog = h('dialog', { class: 'dx-modal adm-dialog--wide', 'aria-label': `ประวัติสต็อก ${v.sku}` },
      h('div', { class: 'dx-modal__head' }, h('h3', {}, `ประวัติสต็อก ${label(v)}`)),
      h('div', { class: 'dx-modal__body' },
        h('div', { class: 'dx-table-wrap' }, h('table', { class: 'dx-table adm-table' },
          h('thead', {}, h('tr', {}, ['เวลา', 'รายการ', 'เปลี่ยน', 'คงคลัง / จอง หลังทำ', 'โดย'].map((t, i) => h('th', { scope: 'col', class: i === 2 ? 'is-num' : null }, t)))),
          tbody)),
        pagerBox),
      h('div', { class: 'dx-modal__foot' }, h('button', { type: 'button', class: 'dx-btn dx-btn--ghost', dataset: { act: 'close' } }, 'ปิด')));
    async function load(page = 1) {
      try {
        const { data, meta } = await api.get(`/api/v1/admin/variants/${v.id}/movements`, { query: { page, limit: 15 } });
        render(tbody, data.items.length ? data.items.map((m) => h('tr', {},
          h('td', {}, thaiDateTime(m.at)),
          h('td', {}, `${TYPE[m.type] || m.type} · ${REF[m.refType] || m.refType}`, m.note ? [h('br'), h('small', { class: 'adm-muted' }, m.note)] : null),
          h('td', { class: ['is-num', m.change > 0 ? 'adm-plus' : 'adm-minus'] }, `${m.change > 0 ? '+' : ''}${formatNumber(m.change)}`),
          h('td', {}, `${formatNumber(m.onHandAfter)} / ${formatNumber(m.reservedAfter)}`),
          h('td', {}, m.by)))
          : h('tr', {}, h('td', { colspan: 5, class: 'adm-empty' }, 'ยังไม่มีประวัติ')));
        const pages = Math.max(1, Math.ceil(meta.total / meta.limit));
        render(pagerBox, pages > 1 ? [
          h('button', { class: 'ed-btn ed-btn--line ed-btn--sm', type: 'button', disabled: page <= 1, on: { click: () => load(page - 1) } }, 'ใหม่กว่า'),
          h('span', { class: 'adm-pager__info' }, `หน้า ${page} / ${pages}`),
          h('button', { class: 'ed-btn ed-btn--line ed-btn--sm', type: 'button', disabled: page >= pages, on: { click: () => load(page + 1) } }, 'เก่ากว่า'),
        ] : []);
      } catch (error) {
        render(tbody, h('tr', {}, h('td', { colspan: 5, class: 'adm-empty' }, `โหลดไม่สำเร็จ: ${error.message}`)));
      }
    }
    dialog.addEventListener('click', (e) => { if (e.target === dialog || (e.target.closest && e.target.closest('[data-act="close"]'))) dialog.close(); });
    dialog.addEventListener('close', () => { dialog.remove(); resolve(null); });
    document.body.append(dialog);
    dialog.showModal();
    load();
  });
}
