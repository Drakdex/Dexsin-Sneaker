/**
 * public/assets/js/admin/contacts.js — /admin/contacts ข้อความติดต่อจากลูกค้า (Phase 8.5)
 *   GET   /api/v1/admin/contacts?status=&topic=&q=&page=  (meta.counts = จำนวนตามสถานะ)
 *   PATCH /api/v1/admin/contacts/:id { status, adminReply }  — "ตอบกลับแล้ว" ต้องมีบันทึกคำตอบ
 *   11.1 ตั้งค่า SMTP แล้ว (meta.mailConfigured): ติ๊ก "ส่งคำตอบนี้ทางอีเมล" → sendEmail: true ระบบส่งคำตอบถึงลูกค้า
 *   ยังไม่ตั้งค่า: ผู้ดูแลตอบทางอีเมล/โทรเอง แล้วบันทึกไว้ (มีปุ่มเปิดอีเมลพร้อมหัวเรื่อง)
 */

import { api } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { toast } from '../core/ui.js';
import { thaiDateTime } from '../core/commerce.js';
import { initAdmin, loadFailed, tableMessage, pager, urlFilters } from './shell.js';
import { openFormDialog } from './form-ui.js';

const STATUS = { new: ['ใหม่', 'pending_payment'], in_progress: ['กำลังดำเนินการ', 'pending'], replied: ['ตอบกลับแล้ว', 'confirmed'], closed: ['ปิดเรื่อง', 'cancelled'] };
const TOPIC = { general: 'สอบถามทั่วไป', product: 'สินค้า / ไซซ์ / สต็อก', order: 'คำสั่งซื้อ / การจัดส่ง', booking: 'การจองลองที่ร้าน', payment: 'การชำระเงิน', partnership: 'ติดต่อธุรกิจ', other: 'อื่น ๆ' };
const form = qs('[data-ct-filter]');
let list;
let mailConfigured = false;

function drawTabs(counts) {
  const current = new URLSearchParams(window.location.search).get('status') || '';
  const tab = (status, label) => h('a', { href: status ? `/admin/contacts?status=${status}` : '/admin/contacts', 'aria-current': status === current ? 'page' : null },
    label, status && counts[status] ? ` (${formatNumber(counts[status])})` : '');
  render(qs('[data-ct-tabs]'), tab('', 'ทั้งหมด'), ...Object.entries(STATUS).map(([k, [l]]) => tab(k, l)));
}

async function open(c) {
  const mail = `mailto:${c.email}?${new URLSearchParams({ subject: `Re: ${c.subject} [${c.ticketNumber}]` }).toString().replace(/\+/g, '%20')}`;
  const out = await openFormDialog({
    title: `${c.ticketNumber} · ${c.subject}`,
    wide: true,
    fields: [
      h('div', { class: 'adm-message is-full' },
        h('p', { class: 'adm-muted' }, `${c.name} · `, h('a', { class: 'ed-link', href: mail }, c.email), c.phone ? [' · ', h('a', { class: 'ed-link', href: `tel:${c.phone}` }, c.phone)] : null,
          ` · ${TOPIC[c.topic] || c.topic} · ${thaiDateTime(c.createdAt)}`, c.memberId ? [' · ', h('a', { class: 'ed-link', href: `/admin/member?id=${c.memberId}` }, 'ดูบัญชีสมาชิก')] : ' · ไม่ได้เข้าสู่ระบบ'),
        h('blockquote', { class: 'adm-quote' }, c.message),
        c.repliedBy ? h('p', { class: 'ed-caption' }, `บันทึกคำตอบล่าสุดโดย ${c.repliedBy} · ${thaiDateTime(c.repliedAt)}`) : null),
      { name: 'status', label: 'สถานะ', type: 'select', options: Object.entries(STATUS).map(([k, [l]]) => [k, l]), value: c.status === 'new' ? 'in_progress' : c.status },
      h('p', { class: 'ed-caption adm-check' }, h('a', { class: 'ed-link', href: mail }, 'เปิดโปรแกรมอีเมลเพื่อตอบลูกค้า')),
      { name: 'adminReply', label: mailConfigured ? 'คำตอบถึงลูกค้า' : 'บันทึกสิ่งที่ตอบลูกค้า (เห็นเฉพาะผู้ดูแล)', type: 'textarea', rows: 4, maxlength: 3000, value: c.adminReply, full: true },
      mailConfigured
        ? { name: 'sendEmail', label: `ส่งคำตอบนี้ทางอีเมลถึง ${c.email}`, type: 'checkbox', value: false }
        : h('p', { class: 'ed-caption is-full' }, 'ยังไม่ได้ตั้งค่าบริการอีเมล (SMTP) — ระบบจึงส่งคำตอบให้เองไม่ได้ ตอบผ่านโปรแกรมอีเมลของคุณแล้วบันทึกไว้ที่นี่'),
    ],
    submitText: 'บันทึก',
    onSubmit: async (v) => {
      if (v.status === 'replied' && !v.adminReply) throw new Error('บันทึกสิ่งที่ตอบลูกค้าก่อนเปลี่ยนเป็น "ตอบกลับแล้ว"');
      if (v.sendEmail && !v.adminReply) throw new Error('กรอกคำตอบก่อนส่งอีเมล');
      return (await api.patch(`/api/v1/admin/contacts/${c.id}`, v)).data;
    },
  });
  if (!out) return;
  const { contact, email } = out;
  if (email && !email.delivered) {
    toast({ type: 'error', title: 'บันทึกแล้ว แต่ส่งอีเมลไม่สำเร็จ', message: `${contact.ticketNumber} — ลองอีกครั้ง หรือตอบผ่านโปรแกรมอีเมล`, timeout: 9000 });
  } else {
    toast({ type: 'success', title: email ? 'บันทึกและส่งอีเมลแล้ว' : 'บันทึกแล้ว', message: `${contact.ticketNumber} · ${STATUS[contact.status][0]}` });
  }
  load();
}

async function load() {
  const tbody = qs('[data-ct-rows]');
  tbody.setAttribute('aria-busy', 'true');
  try {
    const { data, meta } = await api.get('/api/v1/admin/contacts', { query: { ...list.query(), limit: 30 } });
    drawTabs(meta.counts || {});
    mailConfigured = meta.mailConfigured === true;
    if (!data.length) tableMessage(tbody, 'ไม่มีข้อความในสถานะนี้');
    else {
      render(tbody, data.map((c) => {
        const btn = h('button', { class: ['ed-btn', 'ed-btn--sm', c.status === 'new' ? null : 'ed-btn--line'], type: 'button', 'aria-label': `เปิดข้อความ ${c.ticketNumber}` }, c.status === 'new' ? 'เปิดอ่าน' : 'ดู/แก้ไข');
        btn.addEventListener('click', () => open(c));
        return h('tr', { class: c.status === 'new' ? 'is-new' : null },
          h('td', {}, h('strong', {}, c.subject), h('br'), h('small', { class: 'adm-muted' }, `${c.ticketNumber} · ${TOPIC[c.topic] || c.topic} · ${thaiDateTime(c.createdAt)}`), h('br'),
            h('small', { class: 'adm-muted adm-clamp' }, c.message)),
          h('td', {}, c.name, h('br'), h('small', { class: 'adm-muted' }, c.email)),
          h('td', {}, h('span', { class: 'cx-status', dataset: { state: STATUS[c.status][1] } }, STATUS[c.status][0])),
          h('td', {}, btn));
      }));
    }
    pager(qs('[data-ct-pager]'), meta, (p) => list.go(p));
  } catch (error) { loadFailed(tbody, error, load); } finally { tbody.removeAttribute('aria-busy'); }
}

if (await initAdmin('contacts')) {
  list = urlFilters({ form, fields: ['q', 'topic', 'status'], onChange: load });
  load();
}
