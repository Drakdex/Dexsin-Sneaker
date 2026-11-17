/**
 * public/assets/js/pages/account.js — บัญชีสมาชิก /account (Phase 6)
 *   ต้องเข้าสู่ระบบ (ไม่ได้เข้า → /login?next=/account)
 *   คะแนนสะสม · ข้อมูลส่วนตัว · ที่อยู่จัดส่ง (เพิ่ม/แก้/ลบ/ตั้งหลัก) · เปลี่ยนรหัสผ่าน · ออกจากระบบ
 *   Phase 7: คำสั่งซื้อ · การจอง · รายการโปรด · แลกคะแนน/คูปอง/สิทธิ์วันเกิด → account-commerce.js
 *   Phase 8: บัญชีผู้ดูแลเห็นลิงก์ไป /admin/
 */

import { api, ApiError } from '../core/api.js';
import { h, qs, render } from '../core/dom.js';
import { toast, withBusy, confirmModal } from '../core/ui.js';
import { validateForm, applyServerErrors, enableLiveValidation, formValues, setFieldError } from '../core/forms.js';
import { initSite } from '../core/site.js';
import { getSession, loginUrl } from '../core/session.js';
import { initEditorial } from '../core/editorial-motion.js';
import { initAccountCommerce } from './account-commerce.js';

initSite();
initEditorial();

const main = qs('[data-account]');
const thDate = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeZone: 'Asia/Bangkok' });
const num = new Intl.NumberFormat('th-TH');
const state = { profile: null, addresses: [], editingId: null };

function flash(message) {
  const el = qs('[data-acct-flash]');
  el.textContent = message;
  el.hidden = !message;
}

/** จัดการ error ของฟอร์มแบบเดียวกันทุกฟอร์ม */
async function submitForm(form, send) {
  if (!validateForm(form)) return;
  await withBusy(qs('button[type="submit"]', form), async () => {
    try {
      await send(formValues(form));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) { window.location.assign(loginUrl('/account')); return; }
      if (error instanceof ApiError && error.status === 422 && Object.keys(error.fieldErrors()).length) {
        applyServerErrors(form, error.fieldErrors());
        return;
      }
      toast({ type: 'error', title: 'บันทึกไม่สำเร็จ', message: error.message });
    }
  });
}

// ---------------------------------------------------------------- ส่วนหัว + คะแนน
function renderHead(p) {
  qs('[data-acct-name]').textContent = `สวัสดี ${p.firstName}`;
  qs('[data-acct-meta]').textContent = `${p.email} · สมาชิกตั้งแต่ ${thDate.format(new Date(`${p.memberSince}T00:00:00+07:00`))}${p.role === 'admin' ? ' · ผู้ดูแลระบบ' : ''}`;
  qs('[data-points]').textContent = num.format(p.points);
  document.title = `บัญชีของ ${p.firstName} — Dexsin Sneaker`;
}

function renderLoyalty(l) {
  qs('[data-stat-balance]').textContent = num.format(l.balance);
  qs('[data-stat-earned]').textContent = num.format(l.lifetimeEarned);
  qs('[data-stat-redeemed]').textContent = num.format(l.lifetimeRedeemed);
  qs('[data-points]').textContent = num.format(l.balance);
  // 11.3 คะแนนที่จะหมดอายุภายใน 30 วัน (คิดแบบใช้ก้อนที่หมดอายุก่อน)
  const soon = qs('[data-expiring]');
  soon.hidden = !l.expiringSoon;
  soon.textContent = l.expiringSoon
    ? `${num.format(l.expiringSoon.points)} คะแนนจะหมดอายุภายใน ${l.expiringSoon.withinDays} วัน (ก้อนแรก ${thDate.format(new Date(l.expiringSoon.earliestAt))}) — แลกของรางวัลก่อนหมดอายุ`
    : '';
  render(qs('[data-history]'), l.history.length
    ? l.history.map((t) => h('tr', {},
      h('td', {}, thDate.format(new Date(t.createdAt))),
      h('td', {}, t.description),
      h('td', { class: ['is-num', t.points > 0 ? 'acct__plus' : 'acct__minus'] }, `${t.points > 0 ? '+' : ''}${num.format(t.points)}`),
      h('td', { class: 'is-num' }, num.format(t.balanceAfter))))
    : h('tr', {}, h('td', { colspan: 4, class: 'acct__empty' }, 'ยังไม่มีประวัติคะแนน')));
}

// ---------------------------------------------------------------- ข้อมูลส่วนตัว
function fillProfile(p) {
  const form = qs('[data-profile-form]');
  form.elements.firstName.value = p.firstName;
  form.elements.lastName.value = p.lastName;
  form.elements.phone.value = p.phone || '';
  qs('[data-email]').value = p.email;
  const birth = form.elements.birthDate;
  birth.value = p.birthDate || '';
  birth.max = new Date().toISOString().slice(0, 10);
  birth.disabled = p.birthDateLocked;
  qs('#pf-birth-hint').textContent = p.birthDateLocked
    ? 'ตั้งวันเกิดแล้ว หากต้องการแก้ไขกรุณาติดต่อร้าน'
    : 'ใช้รับสิทธิ์วันเกิด ตั้งได้ครั้งเดียว';
}

function initProfileForm() {
  const form = qs('[data-profile-form]');
  enableLiveValidation(form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submitForm(form, async (v) => {
      const birthChanging = !state.profile.birthDateLocked && v.birthDate && v.birthDate !== state.profile.birthDate;
      if (birthChanging) {
        const okToSet = await confirmModal({
          title: 'ยืนยันวันเกิด',
          message: `วันเกิด ${thDate.format(new Date(`${v.birthDate}T00:00:00+07:00`))} จะแก้ไขเองไม่ได้อีก ต้องการบันทึกหรือไม่`,
          confirmText: 'บันทึก',
        });
        if (!okToSet) return;
      }
      const { data } = await api.patch('/api/v1/account/profile', {
        firstName: v.firstName,
        lastName: v.lastName,
        phone: v.phone || null,
        birthDate: v.birthDate || null,
      });
      state.profile = data;
      renderHead(data);
      fillProfile(data);
      toast({ type: 'success', title: 'บันทึกข้อมูลแล้ว' });
    });
  });
}

// ---------------------------------------------------------------- ที่อยู่
function addressLines(a) {
  return [a.line1, a.line2, `${a.subdistrict} ${a.district}`, `${a.province} ${a.postalCode}`].filter(Boolean).join(', ');
}

function renderAddresses() {
  const list = qs('[data-addresses]');
  if (!state.addresses.length) {
    render(list, h('li', { class: 'acct__empty' }, 'ยังไม่มีที่อยู่ เพิ่มไว้เพื่อใช้ตอนสั่งซื้อ'));
    return;
  }
  render(list, state.addresses.map((a) => h('li', { class: ['acct__address', a.isDefault ? 'is-default' : null] },
    h('div', { class: 'acct__address-body' },
      h('p', { class: 'acct__address-name' }, a.recipientName,
        a.label ? h('span', { class: 'ed-tag' }, a.label) : null,
        a.isDefault ? h('span', { class: 'ed-tag ed-tag--accent' }, 'ที่อยู่หลัก') : null),
      h('p', { class: 'ed-caption' }, addressLines(a)),
      h('p', { class: 'ed-caption' }, `โทร ${a.phone}`)),
    h('div', { class: 'acct__address-actions' },
      a.isDefault ? null : h('button', { type: 'button', class: 'ed-link', on: { click: (e) => setDefault(a, e.currentTarget) } }, 'ตั้งเป็นหลัก'),
      h('button', { type: 'button', class: 'ed-link', on: { click: () => openAddressForm(a) } }, 'แก้ไข'),
      h('button', { type: 'button', class: 'ed-link', on: { click: (e) => removeAddress(a, e.currentTarget) } }, 'ลบ')))));
}

function openAddressForm(a = null) {
  const form = qs('[data-address-form]');
  const add = qs('[data-address-add]');
  state.editingId = a ? a.id : null;
  form.reset();
  for (const input of form.querySelectorAll('input[name]')) setFieldError(input, '');
  qs('[data-address-title]').textContent = a ? 'แก้ไขที่อยู่' : 'เพิ่มที่อยู่ใหม่';
  if (a) {
    const el = form.elements;
    el.label.value = a.label || '';
    el.recipientName.value = a.recipientName;
    el.phone.value = a.phone;
    el.line1.value = a.line1;
    el.line2.value = a.line2 || '';
    el.subdistrict.value = a.subdistrict;
    el.district.value = a.district;
    el.province.value = a.province;
    el.postalCode.value = a.postalCode;
    el.isDefault.checked = a.isDefault;
  } else if (!state.addresses.length) {
    form.elements.isDefault.checked = true;
  }
  form.hidden = false;
  add.setAttribute('aria-expanded', 'true');
  form.elements.recipientName.focus();
}

function closeAddressForm() {
  qs('[data-address-form]').hidden = true;
  qs('[data-address-add]').setAttribute('aria-expanded', 'false');
  state.editingId = null;
}

async function setDefault(a, button) {
  await withBusy(button, async () => {
    try {
      ({ data: state.addresses } = await api.patch(`/api/v1/account/addresses/${a.id}/default`, {}));
      renderAddresses();
      toast({ type: 'success', title: 'ตั้งเป็นที่อยู่หลักแล้ว' });
    } catch (error) { toast({ type: 'error', title: 'ทำรายการไม่สำเร็จ', message: error.message }); }
  });
}

async function removeAddress(a, button) {
  const ok = await confirmModal({ title: 'ลบที่อยู่', message: `ลบที่อยู่ของ ${a.recipientName} ออกจากบัญชีหรือไม่`, confirmText: 'ลบที่อยู่', danger: true });
  if (!ok) return;
  await withBusy(button, async () => {
    try {
      ({ data: state.addresses } = await api.del(`/api/v1/account/addresses/${a.id}`));
      if (state.editingId === a.id) closeAddressForm();
      renderAddresses();
      toast({ type: 'success', title: 'ลบที่อยู่แล้ว' });
    } catch (error) { toast({ type: 'error', title: 'ลบไม่สำเร็จ', message: error.message }); }
  });
}

function initAddressForm() {
  const form = qs('[data-address-form]');
  enableLiveValidation(form);
  qs('[data-address-add]').addEventListener('click', () => openAddressForm());
  qs('[data-address-cancel]').addEventListener('click', closeAddressForm);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submitForm(form, async (v) => {
      const body = {
        label: v.label || undefined,
        recipientName: v.recipientName,
        phone: v.phone,
        line1: v.line1,
        line2: v.line2 || undefined,
        subdistrict: v.subdistrict,
        district: v.district,
        province: v.province,
        postalCode: v.postalCode,
        isDefault: v.isDefault,
      };
      const editing = state.editingId;
      ({ data: state.addresses } = editing
        ? await api.put(`/api/v1/account/addresses/${editing}`, body)
        : await api.post('/api/v1/account/addresses', body));
      closeAddressForm();
      renderAddresses();
      toast({ type: 'success', title: editing ? 'แก้ไขที่อยู่แล้ว' : 'เพิ่มที่อยู่แล้ว' });
    });
  });
}

// ---------------------------------------------------------------- รหัสผ่าน + ออกจากระบบ
function initPasswordForm() {
  const form = qs('[data-password-form]');
  enableLiveValidation(form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submitForm(form, async (v) => {
      await api.put('/api/v1/account/password', { currentPassword: v.currentPassword, newPassword: v.newPassword });
      form.reset();
      toast({ type: 'success', title: 'เปลี่ยนรหัสผ่านแล้ว', message: 'อุปกรณ์อื่นจะต้องเข้าสู่ระบบใหม่' });
    });
  });
}

function initLogout() {
  const button = qs('[data-logout]');
  button.addEventListener('click', () => withBusy(button, async () => {
    try {
      await api.post('/api/v1/auth/logout', {});
      window.location.assign('/home');
    } catch (error) {
      toast({ type: 'error', title: 'ออกจากระบบไม่สำเร็จ', message: error.message });
    }
  }));
}

// ---------------------------------------------------------------- load
async function load() {
  const user = await getSession();
  if (!user) { window.location.replace(loginUrl('/account')); return; }
  const params = new URLSearchParams(window.location.search);
  if (params.has('welcome')) flash('สมัครสมาชิกเรียบร้อย ยินดีต้อนรับสู่ Dexsin Sneaker');
  if (params.has('reset')) flash('ตั้งรหัสผ่านใหม่เรียบร้อย อุปกรณ์อื่นถูกออกจากระบบแล้ว');
  if (params.has('welcome') || params.has('reset')) history.replaceState(null, '', '/account');
  try {
    const [{ data: profile }, { data: loyalty }, { data: addresses }] = await Promise.all([
      api.get('/api/v1/account'),
      api.get('/api/v1/account/loyalty'),
      api.get('/api/v1/account/addresses'),
    ]);
    state.profile = profile;
    state.addresses = addresses;
    main.removeAttribute('aria-busy');
    renderHead(profile);
    renderLoyalty(loyalty);
    fillProfile(profile);
    renderAddresses();
    initAccountCommerce({ onPointsChanged: async () => renderLoyalty((await api.get('/api/v1/account/loyalty')).data) });
    if (window.location.hash) { const target = document.getElementById(window.location.hash.slice(1)); if (target) target.scrollIntoView(); }
    if (profile.role === 'admin') {
      const el = qs('[data-acct-flash]');
      render(el, 'บัญชีนี้เป็นผู้ดูแลระบบ — ', h('a', { class: 'ed-link', href: '/admin/' }, 'เปิดแผงผู้ดูแล'));
      el.hidden = false;
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) { window.location.replace(loginUrl('/account')); return; }
    main.removeAttribute('aria-busy');
    flash(`โหลดข้อมูลบัญชีไม่สำเร็จ: ${error.message}`);
  }
}

initProfileForm();
initAddressForm();
initPasswordForm();
initLogout();
load();
