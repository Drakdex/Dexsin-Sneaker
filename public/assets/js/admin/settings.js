/**
 * public/assets/js/admin/settings.js — /admin/settings ตั้งค่าร้าน (Phase 8.6)
 *   GET   /api/v1/admin/settings   → items [{ key, group, label, type, value, placeholder, updatedAt, updatedBy }] + status
 *   PATCH /api/v1/admin/settings   { values: { key: value }, confirmDisableDemo? } — บันทึกทีละหมวด (ส่งเฉพาะ key ของหมวดนั้น)
 *   ค่าที่ยังเป็นข้อความตัวอย่าง "[ตั้งค่า…]" แสดงช่องว่าง + ป้ายเตือน (ส่งว่าง = ล้างค่า หน้าเว็บจะซ่อนช่องนั้น)
 *   ปิดโหมดชำระเงินจำลอง: ยืนยัน 2 ชั้น (กล่องยืนยัน + confirmDisableDemo) · server ตรวจว่ามีบัญชีจริง/PromptPay
 */

import { api } from '../core/api.js';
import { h, qs, render } from '../core/dom.js';
import { toast, setBusy, confirmModal } from '../core/ui.js';
import { validateForm, enableLiveValidation } from '../core/forms.js';
import { thaiDateTime } from '../core/commerce.js';
import { initAdmin, handleApiError } from './shell.js';
import { field, apiErrorToForm } from './form-ui.js';

const DAYS = [['mon', 'จันทร์'], ['tue', 'อังคาร'], ['wed', 'พุธ'], ['thu', 'พฤหัสบดี'], ['fri', 'ศุกร์'], ['sat', 'เสาร์'], ['sun', 'อาทิตย์']];

/** หมวดที่แสดง (ลำดับ + ชนิดช่องของแต่ละ key) — ชื่อ/คำอธิบายมาจาก server */
const GROUPS = [
  { id: 'store', title: 'ข้อมูลร้าน', fields: { 'store.name': { maxlength: 100, required: true }, 'store.tagline': { maxlength: 150 }, 'store.business_type': { maxlength: 100 } } },
  {
    id: 'contact', title: 'ช่องทางติดต่อ · แผนที่ · Social', intro: 'แสดงในหน้า "ติดต่อเรา" และ footer ทุกหน้า — ช่องที่ว่างจะถูกซ่อน',
    fields: {
      'store.address': { type: 'textarea', maxlength: 500, full: true },
      'store.phone': { type: 'tel', rule: 'phoneTH', maxlength: 12 },
      'store.email': { type: 'email', maxlength: 191 },
      'store.line_id': { maxlength: 50, placeholder: '@dexsin' },
      'store.map_embed_url': { type: 'url', maxlength: 2000, full: true, placeholder: 'https://www.google.com/maps/embed?pb=…', hint: 'Google Maps → แชร์ → ฝังแผนที่ → คัดลอกเฉพาะค่า src="…"' },
      'social.facebook': { type: 'url', maxlength: 255, placeholder: 'https://facebook.com/…' },
      'social.instagram': { type: 'url', maxlength: 255, placeholder: 'https://instagram.com/…' },
      'social.tiktok': { type: 'url', maxlength: 255, placeholder: 'https://tiktok.com/@…' },
    },
  },
  { id: 'hours', title: 'เวลาทำการ', intro: 'ใช้แสดงหน้า "ติดต่อเรา" และคำนวณช่วงเวลาที่ลูกค้าจองลองที่ร้านได้', fields: { 'store.business_hours': { custom: 'hours' } } },
  {
    id: 'payment', title: 'การชำระเงิน', intro: 'บัญชีรับโอน/PromptPay แสดงให้ลูกค้าในหน้าชำระเงิน',
    fields: { 'payment.bank_accounts': { custom: 'banks' }, 'payment.promptpay_id': { maxlength: 13, inputmode: 'numeric', placeholder: 'เบอร์มือถือ 10 หลัก หรือเลข 13 หลัก' }, 'payment.demo_mode': { type: 'checkbox', hint: 'เปิดอยู่ = ลูกค้าเห็นคำเตือน "ห้ามโอนเงินจริง" และมีบัตรเครดิตจำลอง' } },
  },
  {
    id: 'order', title: 'ค่าส่ง · คำสั่งซื้อ',
    fields: {
      'shipping.flat_fee': { type: 'number', min: 0, step: '0.01', required: true }, 'shipping.free_threshold': { type: 'number', min: 0, step: '0.01', hint: 'เว้นว่าง = ไม่มีส่งฟรี' },
      'order.payment_window_hours': { type: 'number', min: 1, max: 168, step: 1, required: true, hint: 'เลยเวลาแล้วระบบยกเลิกและคืนสต็อกอัตโนมัติ' },
      'order.max_qty_per_item': { type: 'number', min: 1, max: 10, step: 1, required: true },
    },
  },
  {
    id: 'booking', title: 'การจองลองที่ร้าน',
    fields: {
      'booking.max_days_ahead': { type: 'number', min: 1, max: 60, step: 1, required: true }, 'booking.min_hours_ahead': { type: 'number', min: 0, max: 72, step: 1, required: true },
      'booking.slot_minutes': { type: 'select', options: ['15', '30', '45', '60', '90', '120'].map((m) => [m, `${m} นาที`]) },
      'booking.max_per_slot': { type: 'number', min: 1, max: 50, step: 1, required: true }, 'booking.max_active_per_user': { type: 'number', min: 1, max: 10, step: 1, required: true },
      'booking.max_qty': { type: 'number', min: 1, max: 5, step: 1, required: true }, 'booking.grace_hours': { type: 'number', min: 0, max: 24, step: 1, required: true },
    },
  },
  {
    id: 'catalog', title: 'การแสดงผลหน้าร้าน',
    fields: { 'catalog.best_seller_top_n': { type: 'number', min: 0, max: 50, step: 1, required: true }, 'catalog.new_arrival_days': { type: 'number', min: 1, max: 365, step: 1, required: true }, 'intro.enabled': { type: 'checkbox' } },
  },
];

let items = new Map();

// ---------------------------------------------------------------- ช่องพิเศษ
function hoursEditor(value) {
  const v = value && typeof value === 'object' ? value : {};
  return h('fieldset', { class: 'adm-hours is-full', 'data-custom': 'store.business_hours' },
    h('legend', { class: 'ed-label' }, 'เวลาเปิด–ปิด (เวลาร้าน)'),
    DAYS.map(([k, name]) => {
      const open = Array.isArray(v[k]);
      const row = h('div', { class: 'adm-hours__row', dataset: { day: k } },
        h('label', { class: 'ed-check' }, h('input', { type: 'checkbox', checked: open, 'aria-label': `${name} เปิดร้าน`, dataset: { role: 'open' } }), h('span', {}, name)),
        h('input', { class: 'ed-input', type: 'time', value: open ? v[k][0] : '11:00', 'aria-label': `${name} เวลาเปิด`, dataset: { role: 'from' }, disabled: !open }),
        h('span', { class: 'adm-muted' }, '–'),
        h('input', { class: 'ed-input', type: 'time', value: open ? v[k][1] : '20:00', 'aria-label': `${name} เวลาปิด`, dataset: { role: 'to' }, disabled: !open }),
        h('span', { class: 'adm-muted adm-hours__closed' }, open ? '' : 'ปิด'));
      row.querySelector('[data-role="open"]').addEventListener('change', (e) => {
        for (const t of row.querySelectorAll('input[type="time"]')) t.disabled = !e.target.checked;
        row.querySelector('.adm-hours__closed').textContent = e.target.checked ? '' : 'ปิด';
      });
      return row;
    }),
    h('p', { class: 'ed-error', 'data-error-for': 'store.business_hours' }));
}
function readHours(form) {
  const out = {};
  for (const row of form.querySelectorAll('.adm-hours__row')) {
    if (!row.querySelector('[data-role="open"]').checked) { out[row.dataset.day] = null; continue; }
    out[row.dataset.day] = [row.querySelector('[data-role="from"]').value, row.querySelector('[data-role="to"]').value];
  }
  return out;
}

function bankRow(b = {}) {
  const input = (name, label, attrs = {}) => h('input', { class: 'ed-input', name: `bank-${name}`, 'aria-label': label, placeholder: label, value: b[name] || '', ...attrs });
  const row = h('div', { class: 'adm-bank' },
    input('bank', 'ธนาคาร', { maxlength: 60 }), input('account_name', 'ชื่อบัญชี', { maxlength: 120 }), input('account_no', 'เลขบัญชี', { maxlength: 30, inputmode: 'numeric' }),
    h('button', { class: 'ed-link adm-danger', type: 'button', 'aria-label': 'ลบบัญชีนี้', on: { click: () => row.remove() } }, 'ลบ'));
  return row;
}
function banksEditor(value) {
  const list = h('div', { class: 'adm-banks' }, (Array.isArray(value) ? value : []).map(bankRow));
  const add = h('button', { class: 'ed-btn ed-btn--line ed-btn--sm', type: 'button' }, 'เพิ่มบัญชี');
  add.addEventListener('click', () => { if (list.children.length >= 5) { toast({ type: 'warning', title: 'เพิ่มได้ไม่เกิน 5 บัญชี' }); return; } list.append(bankRow()); list.lastElementChild.querySelector('input').focus(); });
  return h('fieldset', { class: 'is-full adm-banks-wrap', 'data-custom': 'payment.bank_accounts' },
    h('legend', { class: 'ed-label' }, 'บัญชีรับโอน (สูงสุด 5 บัญชี)'), list, add,
    h('p', { class: 'ed-error', 'data-error-for': 'payment.bank_accounts' }));
}
function readBanks(form) {
  return [...form.querySelectorAll('.adm-bank')].map((r) => ({
    bank: r.querySelector('[name="bank-bank"]').value.trim(),
    account_name: r.querySelector('[name="bank-account_name"]').value.trim(),
    account_no: r.querySelector('[name="bank-account_no"]').value.trim(),
  })).filter((b) => b.bank || b.account_name || b.account_no);
}

// ---------------------------------------------------------------- หมวด
function groupForm(g) {
  const status = h('p', { class: 'ed-error is-full', role: 'alert' });
  const submit = h('button', { class: 'ed-btn ed-btn--sm', type: 'submit' }, 'บันทึก');
  const meta = h('p', { class: 'ed-caption is-full adm-muted' });
  const fields = Object.entries(g.fields).map(([key, def]) => {
    const it = items.get(key);
    if (!it) return null;
    if (def.custom === 'hours') return hoursEditor(it.value);
    if (def.custom === 'banks') return banksEditor(it.value);
    const value = it.placeholder ? '' : it.value;
    const hint = [it.placeholder ? `ยังไม่ได้ตั้งค่า (ตอนนี้เป็นข้อความตัวอย่าง "${it.value}")` : null, def.hint].filter(Boolean).join(' · ') || null;
    return field({ name: key, label: it.label, ...def, value, hint });
  });
  const latest = Object.keys(g.fields).map((k) => items.get(k)).filter((i) => i && i.updatedAt).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
  meta.textContent = latest && latest.updatedBy ? `แก้ล่าสุด ${thaiDateTime(latest.updatedAt)} โดย ${latest.updatedBy}` : '';
  const form = h('form', { class: 'adm-form adm-form--grid', novalidate: true }, fields, meta, status, h('div', { class: 'is-full adm-form__actions' }, submit));
  enableLiveValidation(form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    status.textContent = '';
    for (const p of form.querySelectorAll('[data-error-for]')) p.textContent = '';
    if (!validateForm(form)) return;
    const values = {};
    for (const key of Object.keys(g.fields)) {
      const def = g.fields[key];
      if (def.custom === 'hours') values[key] = readHours(form);
      else if (def.custom === 'banks') values[key] = readBanks(form);
      else {
        const el = form.elements[key];
        if (!el) continue;
        values[key] = el.type === 'checkbox' ? el.checked : (el.value.trim() === '' ? null : el.value.trim());
      }
    }
    let confirmDisableDemo = false;
    if (values['payment.demo_mode'] === false && items.get('payment.demo_mode').value === true) {
      const ok = await confirmModal({
        title: 'ปิดโหมดชำระเงินจำลอง?',
        message: 'ลูกค้าจะต้องโอนเงินจริงเข้าบัญชีที่ตั้งไว้ คำเตือน "ห้ามโอนเงินจริง" และบัตรเครดิตจำลองจะหายไปจากหน้าชำระเงิน — ตรวจเลขบัญชีให้ถูกต้องก่อน',
        confirmText: 'ปิดโหมดจำลอง', danger: true,
      });
      if (!ok) return;
      confirmDisableDemo = true;
    }
    setBusy(submit, true);
    try {
      const { data } = await api.patch('/api/v1/admin/settings', { values, confirmDisableDemo });
      draw(data);
      toast({ type: 'success', title: `บันทึก "${g.title}" แล้ว` });
    } catch (error) {
      setBusy(submit, false);
      if (handleApiError(error)) return;
      const fe = error.fieldErrors ? error.fieldErrors() : {};
      let shown = false;
      for (const [k, msg] of Object.entries(fe)) {
        const p = form.querySelector(`[data-error-for="${k}"]`);
        if (p) { p.textContent = msg; shown = true; }
      }
      if (!apiErrorToForm(form, error) && !shown) status.textContent = error.message;
      else if (fe['payment.demo_mode']) status.textContent = fe['payment.demo_mode'];
    }
  });
  return h('section', { class: 'adm-section adm-settings__group', id: `g-${g.id}`, 'aria-labelledby': `g-${g.id}-title` },
    h('h2', { class: 'adm-subtitle', id: `g-${g.id}-title` }, g.title),
    g.intro ? h('p', { class: 'ed-caption' }, g.intro) : null,
    form,
    g.id === 'payment' ? promptpayPreview() : null);
}

/** QR พร้อมเพย์ตัวอย่าง (ไม่ระบุยอด) จากค่าที่บันทึกแล้ว — ให้เจ้าของสแกนตรวจชื่อผู้รับ */
function promptpayPreview() {
  const it = items.get('payment.promptpay_id');
  if (!it || it.placeholder || !/^(0\d{9}|\d{13})$/.test(String(it.value || ''))) return null;
  return h('div', { class: 'adm-ppqr' },
    h('img', { class: 'cx-ppqr__img', src: `/api/v1/admin/settings/promptpay-qr?v=${encodeURIComponent(it.updatedAt || '')}`, width: 180, height: 180, alt: `QR พร้อมเพย์ของร้าน (${it.value})` }),
    h('div', {},
      h('h3', { class: 'adm-action__title' }, 'ตรวจ QR พร้อมเพย์'),
      h('p', { class: 'ed-caption' }, 'สแกนด้วยแอปธนาคารของคุณ แล้วตรวจว่า "ชื่อผู้รับ" เป็นชื่อร้าน/ชื่อของคุณ จากนั้นกดยกเลิก (ไม่ต้องโอน)'),
      h('p', { class: 'ed-caption adm-muted' }, 'ลูกค้าจะเห็น QR แบบนี้ในหน้าคำสั่งซื้อ โดยระบบใส่ยอดเงินของคำสั่งซื้อให้อัตโนมัติ')));
}

function drawStatus(s) {
  const alerts = [];
  if (s.demoMode) {
    alerts.push(h('p', { class: 'ed-note' }, 'โหมดชำระเงินจำลองเปิดอยู่ — ลูกค้าเห็นคำเตือน "ห้ามโอนเงินจริง" ',
      s.realPaymentReady ? '(ตั้งบัญชีจริงแล้ว ปิดโหมดจำลองได้ในหมวด "การชำระเงิน")' : '(ยังไม่มีบัญชีธนาคารจริงหรือ PromptPay)'));
  }
  if (s.contactPlaceholders.length) {
    alerts.push(h('p', { class: 'ed-note' }, `ข้อมูลติดต่อร้านยังเป็นข้อความตัวอย่าง ${s.contactPlaceholders.length} ช่อง — หน้า "ติดต่อเรา" แสดงป้าย "รอข้อมูลจริง" อยู่ `,
      h('a', { class: 'ed-link', href: '#g-contact' }, 'ไปแก้ไข')));
  }
  render(qs('[data-st-status]'), alerts);
}

function draw(data) {
  items = new Map(data.items.map((i) => [i.key, i]));
  drawStatus(data.status);
  render(qs('[data-st-groups]'), h('nav', { class: 'adm-tabs adm-settings__nav', 'aria-label': 'หมวดการตั้งค่า' }, GROUPS.map((g) => h('a', { href: `#g-${g.id}` }, g.title))), GROUPS.map(groupForm));
}

async function load() {
  try { draw((await api.get('/api/v1/admin/settings')).data); } catch (error) {
    if (handleApiError(error)) return;
    const err = qs('[data-st-error]');
    render(err, `โหลดไม่สำเร็จ: ${error.message} `, h('button', { class: 'ed-link', type: 'button', on: { click: load } }, 'ลองใหม่'));
    err.hidden = false;
    render(qs('[data-st-groups]'));
  }
}

if (await initAdmin('settings')) load();
