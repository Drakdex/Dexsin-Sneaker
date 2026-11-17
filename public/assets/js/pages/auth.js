/**
 * public/assets/js/pages/auth.js — หน้า /login /register /forgot-password /reset-password (Phase 6)
 * ใช้ไฟล์เดียว เลือกการทำงานจาก <main data-auth-page="...">
 *   - ตรวจฟอร์มฝั่ง browser (forms.js) แล้ว server ตรวจซ้ำ · error ราย field จาก server แสดงใต้ช่องเดิม
 *   - สำเร็จ → ไปหน้าที่ตั้งใจไว้ (?next= ภายในเว็บเท่านั้น) หรือ /account
 *   - เข้าสู่ระบบอยู่แล้วเปิด /login หรือ /register → พาไป /account
 */

import { api, ApiError } from '../core/api.js';
import { qs, qsa, render } from '../core/dom.js';
import { withBusy } from '../core/ui.js';
import { validateForm, applyServerErrors, enableLiveValidation, formValues } from '../core/forms.js';
import { initSite } from '../core/site.js';
import { getSession, safeNext } from '../core/session.js';
import { initEditorial } from '../core/editorial-motion.js';
import { sneakerLineSvg } from '../core/sneaker-art.js';

initSite();
initEditorial();

const main = qs('[data-auth-page]');
const pageName = main.dataset.authPage;
const form = qs('[data-auth-form]');
const alertBox = qs('[data-form-alert]');
const params = new URLSearchParams(window.location.search);
const next = safeNext(params.get('next'));

// ภาพลายเส้นตกแต่งฝั่งซ้าย
const art = qs('[data-auth-art]');
if (art) render(art, sneakerLineSvg({ hex: '#ECE7DD', silhouette: pageName === 'register' ? 'high' : 'low', paper: '#060607' }));

// ส่ง ?next= ต่อให้ลิงก์ไปหน้าอื่นในกลุ่มเดียวกัน
for (const a of qsa('[data-keep-next]')) {
  if (params.get('next')) a.href = `${a.getAttribute('href')}?${new URLSearchParams({ next })}`;
}

// ปุ่มแสดง/ซ่อนรหัสผ่าน
for (const btn of qsa('[data-toggle-password]')) {
  const input = btn.parentElement.querySelector('input');
  btn.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.setAttribute('aria-pressed', String(show));
    btn.setAttribute('aria-label', show ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน');
    input.focus();
  });
}

function showAlert(message) {
  alertBox.textContent = message;
  alertBox.hidden = !message;
}

/** ส่งฟอร์มพร้อมจัดการ error ทุกแบบ */
async function submit(send) {
  showAlert('');
  if (!validateForm(form)) return;
  const button = qs('button[type="submit"]', form);
  await withBusy(button, async () => {
    try {
      await send(formValues(form));
    } catch (error) {
      if (error instanceof ApiError && error.status === 422 && Object.keys(error.fieldErrors()).length) {
        applyServerErrors(form, error.fieldErrors());
        showAlert('กรุณาตรวจสอบข้อมูลที่กรอก');
      } else {
        showAlert(error.message || 'เกิดข้อผิดพลาด กรุณาลองใหม่');
      }
    }
  });
}

function goNext(target = next) {
  window.location.assign(target);
}

const handlers = {
  async login() {
    if (await getSession()) { window.location.replace(next); return; }
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submit(async ({ email, password }) => {
        await api.post('/api/v1/auth/login', { email, password });
        goNext();
      });
    });
  },

  async register() {
    if (await getSession()) { window.location.replace('/account'); return; }
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submit(async (v) => {
        await api.post('/api/v1/auth/register', {
          firstName: v.firstName, lastName: v.lastName, email: v.email, phone: v.phone || undefined, password: v.password, acceptTerms: v.acceptTerms,
        });
        goNext(params.get('next') ? next : '/account?welcome=1');
      });
    });
  },

  async forgot() {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submit(async ({ email }) => {
        const { data, meta } = await api.post('/api/v1/auth/forgot-password', { email });
        qs('[data-done-message]').textContent = data.message;
        const dev = qs('[data-dev-notice]');
        if (meta && meta.devNotice) { dev.textContent = meta.devNotice; dev.hidden = false; }
        form.hidden = true;
        const done = qs('[data-auth-done]');
        done.hidden = false;
        done.focus();
      });
    });
  },

  async reset() {
    const token = params.get('token') || '';
    // เอา token ออกจากแถบ URL ทันที (ไม่ให้ค้างในประวัติ/ถูกแชร์ต่อ)
    if (token) history.replaceState(null, '', '/reset-password');
    if (!/^[A-Za-z0-9_-]{20,128}$/.test(token)) {
      form.hidden = true;
      qs('[data-auth-missing]').hidden = false;
      return;
    }
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submit(async ({ password }) => {
        await api.post('/api/v1/auth/reset-password', { token, password });
        goNext('/account?reset=1');
      });
    });
  },
};

enableLiveValidation(form);
handlers[pageName]();
