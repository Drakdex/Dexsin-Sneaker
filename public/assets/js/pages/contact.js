/**
 * public/assets/js/pages/contact.js — ติดต่อเรา /contact (ระบบ 13 Contact Us + ระบบ 20 Contact & Inquiry)
 *   ข้อมูลร้าน: GET /api/v1/settings/public (ที่อยู่ เบอร์ อีเมล LINE social เวลาทำการ แผนที่)
 *     ค่าที่ยังเป็น placeholder ("[ตั้งค่า…]" / ว่าง) แสดงป้าย "รอข้อมูลจริง" — ไม่แสดงเหมือนข้อมูลจริง
 *     เวลาทำการใน seed เป็นตัวอย่าง → ติดป้าย "ตัวอย่าง" จนกว่าร้านจะตั้งข้อมูลติดต่อจริง
 *   แบบฟอร์ม: POST /api/v1/contacts → เลขอ้างอิง CTyymmddXXXXX · สมาชิกกรอกชื่อ/อีเมลให้อัตโนมัติ
 */

import { api, ApiError } from '../core/api.js';
import { h, qs, render, safeUrl } from '../core/dom.js';
import { toast, withBusy } from '../core/ui.js';
import { validateForm, applyServerErrors, enableLiveValidation, formValues } from '../core/forms.js';
import { initSite, isConfigured } from '../core/site.js';
import { getSession } from '../core/session.js';
import { initEditorial } from '../core/editorial-motion.js';

initSite();
initEditorial();

const DAYS = [['mon', 'จันทร์'], ['tue', 'อังคาร'], ['wed', 'พุธ'], ['thu', 'พฤหัสบดี'], ['fri', 'ศุกร์'], ['sat', 'เสาร์'], ['sun', 'อาทิตย์']];
const MAP_EMBED = /^https:\/\/www\.google\.com\/maps\/embed\?/;
const SOCIALS = [['social.facebook', 'Facebook'], ['social.instagram', 'Instagram'], ['social.tiktok', 'TikTok']];

const tag = (text = 'รอข้อมูลจริง') => h('span', { class: 'ed-tag ct__tag' }, text);
const pending = () => [h('span', { class: 'ct__muted' }, 'ร้านยังไม่ได้ตั้งค่า '), tag()];

// ---------------------------------------------------------------- ข้อมูลร้าน
function row(label, ...value) {
  return h('div', {}, h('dt', {}, label), h('dd', {}, ...value));
}

function renderInfo(s) {
  const address = s['store.address'];
  const phone = s['store.phone'];
  const email = s['store.email'];
  const line = s['store.line_id'];
  const socials = SOCIALS.filter(([k]) => isConfigured(s[k]) && /^https:\/\//.test(String(s[k])));
  const draft = ![address, phone, email].every(isConfigured);

  render(qs('[data-ct-info]'),
    row('ที่อยู่ร้าน', ...(isConfigured(address) ? [address] : pending())),
    row('โทรศัพท์', ...(isConfigured(phone)
      ? [h('a', { class: 'ed-link', href: `tel:${String(phone).replace(/[^\d+]/g, '')}` }, phone)] : pending())),
    row('อีเมล', ...(isConfigured(email) ? [h('a', { class: 'ed-link', href: `mailto:${email}` }, email)] : pending())),
    isConfigured(line) ? row('LINE', String(line)) : null,
    row('Social media', ...(socials.length
      ? [h('span', { class: 'ct__socials' }, socials.map(([k, label]) => h('a', { class: 'ed-link', href: safeUrl(s[k]), rel: 'noopener noreferrer', target: '_blank' }, label)))]
      : pending())));
  qs('[data-ct-info]').removeAttribute('aria-busy');
  qs('[data-ct-draft]').hidden = !draft;

  // เวลาทำการ (เวลาร้าน +07:00)
  const hours = typeof s['store.business_hours'] === 'object' && s['store.business_hours'] ? s['store.business_hours'] : null;
  const today = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(Date.now() + 7 * 3600e3).getUTCDay()];
  render(qs('[data-ct-hours]'), hours
    ? DAYS.map(([key, name]) => {
      const slot = hours[key];
      const open = Array.isArray(slot) && slot.length === 2;
      return h('tr', { class: key === today ? 'is-today' : null },
        h('th', { scope: 'row' }, name, key === today ? h('span', { class: 'ct__today' }, ' · วันนี้') : null),
        h('td', { class: 'is-num' }, open ? `${slot[0]}–${slot[1]} น.` : 'ปิด'));
    })
    : h('tr', {}, h('td', {}, ...pending())));
  qs('[data-ct-hours-tag]').hidden = !(hours && draft);

  // แผนที่ (Google Maps embed เท่านั้น — CSP frame-src อนุญาตเฉพาะ www.google.com)
  const map = s['store.map_embed_url'];
  render(qs('[data-ct-map]'), isConfigured(map) && MAP_EMBED.test(String(map))
    ? h('iframe', {
      class: 'ct__frame', src: map, title: 'แผนที่ร้าน Dexsin Sneaker', loading: 'lazy',
      referrerpolicy: 'no-referrer-when-downgrade', allowfullscreen: true,
    })
    : h('p', { class: 'ct__map-empty' }, 'แผนที่ร้าน — ร้านยังไม่ได้ตั้งค่าตำแหน่ง ', tag()));
}

async function loadInfo() {
  try {
    const { data } = await api.get('/api/v1/settings/public');
    renderInfo(data || {});
  } catch (error) {
    const box = qs('[data-ct-info]');
    box.removeAttribute('aria-busy');
    render(box, row('สถานะ', `โหลดข้อมูลร้านไม่สำเร็จ: ${error.message} `,
      h('button', { class: 'ed-link', type: 'button', on: { click: () => { render(box, row('สถานะ', 'กำลังโหลดข้อมูลร้าน…')); loadInfo(); } } }, 'ลองใหม่')));
    render(qs('[data-ct-hours]'), h('tr', {}, h('td', {}, '–')));
    render(qs('[data-ct-map]'), h('p', { class: 'ct__map-empty' }, '–'));
  }
}

// ---------------------------------------------------------------- แบบฟอร์ม
const form = qs('[data-contact-form]');
const done = qs('[data-ct-done]');
const message = form.elements.message;
const counter = qs('[data-ct-count]');
const countChars = () => { counter.textContent = new Intl.NumberFormat('th-TH').format([...message.value].length); };

async function prefill() {
  const user = await getSession();
  if (!user) return;
  const { name, email } = form.elements;
  if (!name.value) name.value = `${user.firstName} ${user.lastName}`.trim();
  if (!email.value) email.value = user.email;
}

function initForm() {
  enableLiveValidation(form);
  message.addEventListener('input', countChars);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validateForm(form)) return;
    withBusy(qs('button[type="submit"]', form), async () => {
      const v = formValues(form);
      try {
        const { data } = await api.post('/api/v1/contacts', {
          name: v.name, email: v.email, phone: v.phone || null, topic: v.topic, subject: v.subject, message: v.message,
        });
        qs('[data-ct-ticket]').textContent = data.contact.ticketNumber;
        qs('[data-ct-done-text]').textContent = `เรื่อง "${data.contact.subject}" — เก็บเลขอ้างอิงนี้ไว้ใช้ติดตามกับร้าน ร้านจะตอบกลับทาง ${v.email}${v.phone ? ` หรือ ${v.phone}` : ''}`;
        form.hidden = true;
        done.hidden = false;
        done.focus();
      } catch (error) {
        if (error instanceof ApiError && error.status === 422 && Object.keys(error.fieldErrors()).length) {
          applyServerErrors(form, error.fieldErrors());
          return;
        }
        toast({ type: 'error', title: 'ส่งข้อความไม่สำเร็จ', message: error.message, timeout: 7000 });
      }
    });
  });
  qs('[data-ct-again]').addEventListener('click', () => {
    const { name, email, phone } = form.elements;
    const keep = { name: name.value, email: email.value, phone: phone.value };
    form.reset();
    name.value = keep.name;
    email.value = keep.email;
    phone.value = keep.phone;
    countChars();
    done.hidden = true;
    form.hidden = false;
    form.elements.subject.focus();
  });
}

initForm();
countChars();
prefill();
loadInfo();
