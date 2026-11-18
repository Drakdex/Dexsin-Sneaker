/**
 * public/assets/js/admin/settings.js — /admin/settings ตั้งค่าร้าน (Phase 8.6)
 *   GET   /api/v1/admin/settings   → items [{ key, group, label, type, value, placeholder, updatedAt, updatedBy }] + status
 *   PATCH /api/v1/admin/settings   { values: { key: value }, confirmDisableDemo? } — บันทึกทีละหมวด (ส่งเฉพาะ key ของหมวดนั้น)
 *   ค่าที่ยังเป็นข้อความตัวอย่าง "[ตั้งค่า…]" แสดงช่องว่าง + ป้ายเตือน (ส่งว่าง = ล้างค่า หน้าเว็บจะซ่อนช่องนั้น)
 *   ปิดโหมดชำระเงินจำลอง: ยืนยัน 2 ชั้น (กล่องยืนยัน + confirmDisableDemo) · server ตรวจว่ามีบัญชีจริง/PromptPay/รูป QR
 *   POST / DELETE /api/v1/admin/settings/payment-qr   รูป QR รับเงินของร้าน (multipart image) · GET …/promptpay-qr QR อัตโนมัติจากเบอร์
 *   POST / DELETE /api/v1/admin/settings/intro-music  เพลง Intro (multipart audio) · หมวด "Intro และเพลง"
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
    fields: { 'catalog.best_seller_top_n': { type: 'number', min: 0, max: 50, step: 1, required: true }, 'catalog.new_arrival_days': { type: 'number', min: 1, max: 365, step: 1, required: true } },
  },
  {
    id: 'intro', title: 'Intro และเพลง',
    intro: 'Cinematic Intro เล่นเมื่อเปิดเว็บครั้งใหม่ (หน้า /) · เพลงเล่นเฉพาะตอน Intro และค่อย ๆ เบาลงจนเงียบเมื่อกดเข้าสู่เว็บ · ผู้ชมกดเปิด/ปิดเสียงเองได้ที่ปุ่มมุมซ้ายบน',
    fields: {
      'intro.enabled': { type: 'checkbox' },
      'intro.music_enabled': { type: 'checkbox', default: true, hint: 'ต้องอัปโหลดไฟล์เพลงด้านล่างก่อน · เบราว์เซอร์ส่วนใหญ่ไม่ให้เล่นเสียงเองจนกว่าผู้ชมจะแตะหน้าจอ — ระบบจะลองเล่นทันที ถ้าถูกบล็อกปุ่มจะเปลี่ยนเป็น "แตะเพื่อเปิดเสียง" และเพลงเริ่มเมื่อผู้ชมแตะหน้าจอครั้งแรก' },
      'intro.music_volume': { type: 'number', min: 5, max: 100, step: 5, required: true, default: 60, hint: 'ความดังสูงสุด 5–100% (แนะนำ 50–70)' },
    },
  },
];

let items = new Map();
let paymentQr = null; // { url, updatedAt, updatedBy } รูป QR ที่ร้านอัปโหลด
let introMusic = null; // { url, name, mimeType, sizeBytes, updatedAt, updatedBy } เพลง Intro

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
    const value = it.placeholder ? '' : (it.value ?? def.default ?? null); // ค่าที่ยังไม่เคยบันทึก (เช่น เพลง Intro) → ค่าเริ่มต้น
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
    g.id === 'payment' ? promptpayPreview() : null,
    g.id === 'intro' ? introMusicBlock() : null);
}

const AUDIO_EXT = /\.(mp3|m4a|ogg|oga|wav)$/i;
let AUDIO_MAX = 15 * 1024 * 1024; // ค่าจริงมาจาก server (data.limits) — บน Vercel 4 MB · server ตรวจซ้ำเสมอ
const mb = (n) => `${(n / 1024 / 1024).toFixed(n >= 10 * 1024 * 1024 ? 0 : 1)} MB`;

/** เพลง Intro: ฟังตัวอย่าง · อัปโหลด/เปลี่ยน · ลบ (ไฟล์ตรวจชนิดจากเนื้อไฟล์ที่ server) */
function introMusicBlock() {
  const input = h('input', { type: 'file', id: 'intro-music-file', accept: '.mp3,.m4a,.ogg,.wav,audio/mpeg,audio/mp4,audio/ogg,audio/wav', 'aria-describedby': 'intro-music-error' });
  const error = h('p', { class: 'ed-error', id: 'intro-music-error' });
  const upload = h('button', { class: 'ed-btn ed-btn--sm', type: 'button' }, introMusic ? 'เปลี่ยนเพลง' : 'อัปโหลดเพลง');
  upload.addEventListener('click', async () => {
    error.textContent = '';
    const file = input.files[0];
    if (!file) { error.textContent = 'เลือกไฟล์เพลงก่อน'; input.focus(); return; }
    if (!AUDIO_EXT.test(file.name) && !/^audio\//.test(file.type)) { error.textContent = 'รองรับเฉพาะไฟล์เพลง MP3, M4A, OGG หรือ WAV'; return; }
    if (file.size > AUDIO_MAX) { error.textContent = `ไฟล์ใหญ่เกิน ${mb(AUDIO_MAX)} — ลองแปลงเป็น MP3 128–192 kbps`; return; }
    const body = new FormData();
    body.append('audio', file);
    setBusy(upload, true);
    try {
      const { data } = await api.post('/api/v1/admin/settings/intro-music', body, { timeoutMs: 120000 });
      draw(data);
      toast({ type: 'success', title: 'บันทึกเพลง Intro แล้ว', message: 'กดเล่นตัวอย่าง หรือเปิดหน้า /?intro=1 เพื่อดูของจริง' });
      qs('#g-intro').scrollIntoView({ block: 'start' });
    } catch (err) {
      setBusy(upload, false);
      if (handleApiError(err)) return;
      error.textContent = err.message;
    }
  });
  const remove = introMusic ? h('button', { class: 'ed-link adm-link--danger', type: 'button' }, 'ลบเพลง') : null;
  if (remove) {
    remove.addEventListener('click', async () => {
      const ok = await confirmModal({ title: 'ลบเพลง Intro?', message: 'Intro จะเล่นแบบไม่มีเสียง (ไฟล์เพลงถูกลบจาก server)', confirmText: 'ลบเพลง', danger: true });
      if (!ok) return;
      setBusy(remove, true);
      try { draw((await api.del('/api/v1/admin/settings/intro-music')).data); toast({ type: 'success', title: 'ลบเพลง Intro แล้ว' }); } catch (err) {
        setBusy(remove, false);
        if (handleApiError(err)) return;
        error.textContent = err.message;
      }
    });
  }
  const enabled = items.get('intro.music_enabled');
  const off = introMusic && enabled && enabled.value === false;
  return h('div', { class: 'adm-music' },
    h('div', { class: 'adm-music__icon', 'aria-hidden': 'true' }, '♪'),
    h('div', { class: 'adm-music__body' },
      h('h3', { class: 'adm-action__title' }, 'ไฟล์เพลง Intro'),
      introMusic
        ? [
          h('p', { class: 'ed-caption' }, `${introMusic.name || 'เพลง Intro'}${introMusic.sizeBytes ? ` · ${mb(introMusic.sizeBytes)}` : ''} · อัปโหลดเมื่อ ${thaiDateTime(introMusic.updatedAt)}${introMusic.updatedBy ? ` โดย ${introMusic.updatedBy}` : ''}`),
          off ? h('p', { class: 'ed-note' }, 'ปิด "เล่นเพลงตอน Intro" อยู่ — ผู้ชมจะไม่ได้ยินเพลงนี้') : null,
          h('audio', { class: 'adm-music__player', controls: true, preload: 'none', src: introMusic.url, 'aria-label': 'ฟังตัวอย่างเพลง Intro' }),
        ]
        : h('p', { class: 'ed-caption' }, `ยังไม่มีเพลง — Intro เล่นแบบไม่มีเสียง · รองรับ MP3, M4A, OGG, WAV ไม่เกิน ${mb(AUDIO_MAX)} (แนะนำ MP3 ยาว 10–60 วินาที ระบบเล่นวนให้เอง)`),
      h('p', { class: 'ed-caption adm-muted' }, 'ใช้เฉพาะเพลงที่ร้านมีสิทธิ์ใช้ (ซื้อลิขสิทธิ์ / royalty-free / แต่งเอง) — เพลงที่เปิดบนเว็บไซต์ถือเป็นการเผยแพร่ต่อสาธารณะ'),
      h('div', { class: 'adm-ppqr__actions' },
        h('label', { class: 'ed-label', for: 'intro-music-file' }, introMusic ? 'เลือกเพลงใหม่' : 'เลือกไฟล์เพลง'), input, upload, remove),
      error));
}

const QR_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const QR_MAX = 5 * 1024 * 1024;

/**
 * QR รับเงิน 2 แบบในหมวด "การชำระเงิน"
 *   1) อัปโหลดรูป QR ของร้านเอง (แอปธนาคาร/แม่มณี/K SHOP) — ถ้ามี ลูกค้าเห็นรูปนี้ และต้องพิมพ์ยอดเอง
 *   2) QR อัตโนมัติจากเบอร์ PromptPay — ใส่ยอดให้ลูกค้า (ใช้เมื่อไม่ได้อัปโหลดรูป)
 */
function promptpayPreview() {
  return h('div', { class: 'adm-ppqr-wrap' }, uploadedQrBlock(), generatedQrBlock());
}

function uploadedQrBlock() {
  const input = h('input', { type: 'file', id: 'pay-qr-file', accept: QR_TYPES.join(','), 'aria-describedby': 'pay-qr-error' });
  const error = h('p', { class: 'ed-error', id: 'pay-qr-error' });
  const upload = h('button', { class: 'ed-btn ed-btn--sm', type: 'button' }, paymentQr ? 'เปลี่ยนรูป QR' : 'อัปโหลดรูป QR');
  upload.addEventListener('click', async () => {
    error.textContent = '';
    const file = input.files[0];
    if (!file) { error.textContent = 'เลือกไฟล์รูป QR ก่อน'; input.focus(); return; }
    if (!QR_TYPES.includes(file.type)) { error.textContent = 'รองรับเฉพาะ JPG, PNG, WebP หรือ GIF'; return; }
    if (file.size > QR_MAX) { error.textContent = 'ไฟล์ใหญ่เกิน 5 MB'; return; }
    const body = new FormData();
    body.append('image', file);
    setBusy(upload, true);
    try {
      const { data } = await api.post('/api/v1/admin/settings/payment-qr', body, { timeoutMs: 60000 });
      draw(data);
      toast({ type: 'success', title: 'บันทึกรูป QR แล้ว', message: 'ลองสแกนด้วยแอปธนาคารเพื่อตรวจชื่อผู้รับ' });
      qs('#g-payment').scrollIntoView({ block: 'start' });
    } catch (err) {
      setBusy(upload, false);
      if (handleApiError(err)) return;
      error.textContent = err.message;
    }
  });
  const remove = paymentQr ? h('button', { class: 'ed-link adm-link--danger', type: 'button' }, 'ลบรูป QR') : null;
  if (remove) {
    remove.addEventListener('click', async () => {
      const ok = await confirmModal({ title: 'ลบรูป QR ของร้าน?', message: items.get('payment.promptpay_id') && items.get('payment.promptpay_id').value ? 'ลูกค้าจะเห็น QR อัตโนมัติจากเบอร์ PromptPay แทน' : 'ลูกค้าจะไม่เห็น QR (ยังโอนผ่านบัญชีธนาคารได้ถ้าตั้งไว้)', confirmText: 'ลบรูป', danger: true });
      if (!ok) return;
      setBusy(remove, true);
      try { draw((await api.del('/api/v1/admin/settings/payment-qr')).data); toast({ type: 'success', title: 'ลบรูป QR แล้ว' }); } catch (err) {
        setBusy(remove, false);
        if (handleApiError(err)) return;
        error.textContent = err.message;
      }
    });
  }
  return h('div', { class: 'adm-ppqr' },
    paymentQr
      ? h('img', { class: 'cx-ppqr__img', src: paymentQr.url, width: 180, height: 180, alt: 'รูป QR รับเงินที่ร้านอัปโหลด' })
      : h('div', { class: 'adm-ppqr__empty', 'aria-hidden': 'true' }, 'QR'),
    h('div', {},
      h('h3', { class: 'adm-action__title' }, 'QR รับเงินของร้าน (อัปโหลดรูป)'),
      h('p', { class: 'ed-caption' }, paymentQr
        ? `ลูกค้าเห็นรูปนี้ในหน้าคำสั่งซื้อ · อัปโหลดเมื่อ ${thaiDateTime(paymentQr.updatedAt)}${paymentQr.updatedBy ? ` โดย ${paymentQr.updatedBy}` : ''}`
        : 'อัปโหลดรูป QR รับเงินจากแอปธนาคาร / แม่มณี / K SHOP ฯลฯ (JPG PNG WebP GIF ไม่เกิน 5 MB)'),
      h('p', { class: 'ed-caption adm-muted' }, 'QR จากรูปไม่มียอดเงิน — ลูกค้าต้องพิมพ์ยอดเอง (หน้าคำสั่งซื้อแสดงยอดชัด ๆ พร้อมปุ่มคัดลอกยอด) · ถ้ามีรูปนี้ ระบบใช้รูปนี้แทน QR อัตโนมัติ'),
      h('div', { class: 'adm-ppqr__actions' },
        h('label', { class: 'ed-label', for: 'pay-qr-file' }, paymentQr ? 'เลือกรูปใหม่' : 'เลือกรูป QR'), input, upload, remove),
      error));
}

function generatedQrBlock() {
  const it = items.get('payment.promptpay_id');
  if (!it || it.placeholder || !/^(0\d{9}|\d{13})$/.test(String(it.value || ''))) return null;
  return h('div', { class: 'adm-ppqr' },
    h('img', { class: 'cx-ppqr__img', src: `/api/v1/admin/settings/promptpay-qr?v=${encodeURIComponent(it.updatedAt || '')}`, width: 180, height: 180, alt: `QR พร้อมเพย์อัตโนมัติของร้าน (${it.value})` }),
    h('div', {},
      h('h3', { class: 'adm-action__title' }, 'QR อัตโนมัติจากเบอร์ PromptPay'),
      h('p', { class: 'ed-caption' }, 'สแกนด้วยแอปธนาคารของคุณ แล้วตรวจว่า "ชื่อผู้รับ" เป็นชื่อร้าน/ชื่อของคุณ จากนั้นกดยกเลิก (ไม่ต้องโอน)'),
      h('p', { class: 'ed-caption adm-muted' }, paymentQr
        ? 'ตอนนี้ลูกค้าเห็น "รูป QR ที่อัปโหลด" แทน — ลบรูปเมื่ออยากกลับมาใช้ QR อัตโนมัติ (ใส่ยอดให้ลูกค้า)'
        : 'ลูกค้าเห็น QR แบบนี้ในหน้าคำสั่งซื้อ โดยระบบใส่ยอดเงินของคำสั่งซื้อให้อัตโนมัติ')));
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
  paymentQr = data.paymentQr || null;
  introMusic = data.introMusic || null;
  if (data.limits && data.limits.audioBytes) AUDIO_MAX = data.limits.audioBytes;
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
