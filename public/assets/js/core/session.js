/**
 * public/assets/js/core/session.js — สถานะการเข้าสู่ระบบฝั่งหน้าเว็บ (Phase 6)
 *   getSession()        GET /api/v1/auth/me (ครั้งเดียวต่อหน้า) → user หรือ null
 *   safeNext()          path ปลายทางหลัง login — รับเฉพาะ path ภายในเว็บ (กัน open redirect)
 *   loginUrl()          /login?next=<หน้าปัจจุบัน>
 *   updateAccountUi()   ไอคอนบัญชีบน header + ลิงก์ในเมนูมือถือ + จำนวนในตะกร้า
 *   setCartCount(n), refreshCartCount()   ตัวเลขบนไอคอนตะกร้า (Phase 7)
 * JWT อยู่ใน cookie httpOnly — JS อ่าน token ไม่ได้ จึงถาม server เสมอ
 */

import { api } from './api.js';
import { qs } from './dom.js';

let sessionPromise = null;

export function getSession({ refresh = false } = {}) {
  if (!sessionPromise || refresh) {
    sessionPromise = api.get('/api/v1/auth/me', { timeoutMs: 8000 })
      .then(({ data }) => (data && data.user) || null)
      .catch(() => null);
  }
  return sessionPromise;
}

const AUTH_PAGES = ['/login', '/register', '/forgot-password', '/reset-password'];

/** path ภายในเว็บเท่านั้น และไม่วนกลับไปหน้า login/register */
export function safeNext(raw, fallback = '/account') {
  if (typeof raw !== 'string' || raw.length > 300) return fallback;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || /[\s<>"']/.test(raw)) return fallback;
  const path = raw.split(/[?#]/)[0];
  if (AUTH_PAGES.includes(path)) return fallback;
  return raw;
}

export function loginUrl(next = window.location.pathname + window.location.search) {
  return `/login?${new URLSearchParams({ next: safeNext(next, '/account') })}`;
}

/** ตัวเลขบนไอคอนตะกร้า — 0 = ซ่อน */
export function setCartCount(n) {
  const count = Math.max(0, Number(n) || 0);
  const badge = qs('[data-cart-count]');
  const link = qs('[data-cart-link]');
  if (badge) {
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.hidden = count === 0;
  }
  if (link) link.setAttribute('aria-label', count ? `ตะกร้าสินค้า ${count} ชิ้น` : 'ตะกร้าสินค้า');
}

export async function refreshCartCount() {
  try {
    const { data } = await api.get('/api/v1/cart/count', { timeoutMs: 8000 });
    setCartCount(data.count);
  } catch {
    // ไม่แสดงตัวเลขถ้าเรียกไม่สำเร็จ (ไม่ขัดการใช้งานหน้าอื่น)
  }
}

export async function updateAccountUi() {
  const user = await getSession();
  const link = qs('[data-account-link]');
  const initial = qs('[data-account-initial]');
  const drawer = qs('[data-account-drawer]');
  if (user) {
    const name = `${user.firstName} ${user.lastName}`.trim();
    if (link) {
      link.href = '/account';
      link.setAttribute('aria-label', `บัญชีของฉัน (${name})`);
      link.classList.add('is-signed-in');
    }
    if (initial) { initial.textContent = [...user.firstName][0] || '•'; initial.hidden = false; }
    if (drawer) { drawer.href = '/account'; drawer.textContent = 'บัญชีของฉัน'; }
    if (window.location.pathname === '/account' && link) link.setAttribute('aria-current', 'page');
    refreshCartCount();
  } else {
    const href = loginUrl();
    if (link) link.href = href;
    if (drawer) drawer.href = href;
    setCartCount(0);
  }
  const cartLink = qs('[data-cart-link]');
  if (cartLink && window.location.pathname === '/cart') cartLink.setAttribute('aria-current', 'page');
  return user;
}
