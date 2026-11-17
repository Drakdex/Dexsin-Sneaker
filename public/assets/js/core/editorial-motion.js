/**
 * public/assets/js/core/editorial-motion.js — การเคลื่อนไหวของ Design Direction v2
 *   initReveal()    smooth reveal เมื่อเลื่อนถึง ([data-reveal] = fade | mask | image | line)
 *   initParallax()  [data-parallax="0.12"] เลื่อนช้า/เร็วกว่าหน้าเพื่อสร้างความลึก
 *   initMagnetic()  [data-magnetic] ปุ่มดึงตามเคอร์เซอร์ (เฉพาะเมาส์)
 *   initTilt3d()    [data-tilt3d] เอียงภาพสินค้าแบบ 3D ตามเคอร์เซอร์
 *   initHeader()    header โปร่ง → ทึบเมื่อเลื่อน, ซ่อนเมื่อเลื่อนลง, แถบความคืบหน้า
 *   initDrawer()    เมนูเต็มจอบนมือถือ
 *   initCurtain()   ม่านเปลี่ยนหน้าแบบภาพยนตร์ ([data-cinematic] บนลิงก์ภายใน) · playCurtain() สำหรับสาธิต
 * ทุกอย่างปิดเมื่อผู้ใช้ตั้งค่า "ลดการเคลื่อนไหว" และไม่มี inline script/style (CSP)
 */

import { initAura } from './aura.js';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const CURTAIN_KEY = 'dx_curtain';
const CINEMATIC_MS = 900;

export function initReveal(root = document) {
  if (reduced() || !('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('ed-motion');
  for (const group of root.querySelectorAll('[data-reveal-group]')) {
    const step = Number(group.dataset.revealGroup) || 90;
    [...group.querySelectorAll('[data-reveal]')].forEach((el, i) => el.style.setProperty('--delay', `${i * step}ms`));
  }
  // องค์ประกอบที่ถูกซ่อนด้วย clip-path มีพื้นที่ตัดกันเป็น 0 → สังเกตจาก parent แทน
  const targets = new Map();
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      for (const el of targets.get(entry.target) || []) el.classList.add('is-in');
      targets.delete(entry.target);
      io.unobserve(entry.target);
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.01 });
  root.querySelectorAll('[data-reveal]:not(.is-in)').forEach((el) => {
    const clipped = ['mask', 'image', 'line'].includes(el.dataset.reveal);
    const watch = clipped ? (el.parentElement || el) : el;
    if (!targets.has(watch)) { targets.set(watch, []); io.observe(watch); }
    targets.get(watch).push(el);
  });
}

export function initParallax() {
  const items = [...document.querySelectorAll('[data-parallax]')];
  if (!items.length || reduced()) return;
  let ticking = false;
  const update = () => {
    ticking = false;
    const vh = window.innerHeight;
    for (const el of items) {
      const r = el.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) continue;
      const factor = Number(el.dataset.parallax) || 0;
      const offset = (r.top + r.height / 2 - vh / 2) * factor;
      el.style.setProperty('--py', `${offset.toFixed(1)}px`);
    }
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  update();
}

export function initMagnetic(root = document) {
  if (reduced() || !finePointer()) return;
  for (const el of root.querySelectorAll('[data-magnetic]')) {
    const strength = Number(el.dataset.magnetic) || 0.32;
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${((e.clientX - r.left - r.width / 2) * strength).toFixed(1)}px`);
      el.style.setProperty('--my', `${((e.clientY - r.top - r.height / 2) * strength).toFixed(1)}px`);
    });
    el.addEventListener('pointerleave', () => { el.style.setProperty('--mx', '0px'); el.style.setProperty('--my', '0px'); });
  }
}

export function initTilt3d(root = document, { max = 7 } = {}) {
  if (reduced() || !finePointer()) return;
  for (const el of root.querySelectorAll('[data-tilt3d]')) {
    const target = el.querySelector('[data-tilt3d-target]') || el;
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      target.style.setProperty('--ry', `${(x * max * 2).toFixed(2)}deg`);
      target.style.setProperty('--rx', `${(-y * max * 2).toFixed(2)}deg`);
    });
    el.addEventListener('pointerleave', () => { target.style.setProperty('--ry', '0deg'); target.style.setProperty('--rx', '0deg'); });
  }
}

export function initHeader() {
  const header = document.querySelector('.ed-header');
  if (!header) return;
  let last = window.scrollY;
  let ticking = false;
  const update = () => {
    ticking = false;
    const y = window.scrollY;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    header.classList.toggle('is-solid', y > 24);
    const open = document.documentElement.classList.contains('is-drawer-open');
    header.classList.toggle('is-hidden', !open && y > 480 && y > last + 2);
    if (y < last - 2) header.classList.remove('is-hidden');
    header.style.setProperty('--ed-progress', max > 0 ? (y / max).toFixed(4) : '0');
    last = y;
  };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  header.addEventListener('focusin', () => header.classList.remove('is-hidden'));
  update();
}

export function initDrawer() {
  const btn = document.querySelector('[data-drawer-toggle]');
  const drawer = btn && document.getElementById(btn.getAttribute('aria-controls'));
  if (!btn || !drawer) return;
  const html = document.documentElement;
  drawer.inert = true;
  const set = (open) => {
    html.classList.toggle('is-drawer-open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'ปิดเมนู' : 'เปิดเมนู');
    drawer.inert = !open;
    if (open) drawer.querySelector('a')?.focus();
  };
  btn.addEventListener('click', () => set(btn.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && html.classList.contains('is-drawer-open')) { set(false); btn.focus(); } });
  drawer.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  window.matchMedia('(min-width: 900px)').addEventListener('change', (m) => { if (m.matches) set(false); });
}

function curtainEl() {
  return document.querySelector('.ed-curtain');
}

/** ปิดม่าน → (ทำงาน) → เปิดม่าน — ใช้สาธิตใน Design System */
export function playCurtain(during) {
  const c = curtainEl();
  if (!c || reduced()) { if (during) during(); return Promise.resolve(); }
  return new Promise((resolve) => {
    c.classList.remove('is-leaving');
    c.classList.add('is-covering');
    setTimeout(() => {
      if (during) during();
      c.classList.add('is-leaving');
      c.classList.remove('is-covering');
      setTimeout(() => { c.classList.remove('is-leaving'); resolve(); }, CINEMATIC_MS);
    }, CINEMATIC_MS + 250);
  });
}

export function initCurtain() {
  const c = curtainEl();
  if (!c) return;
  let flag = null;
  try { flag = sessionStorage.getItem(CURTAIN_KEY); sessionStorage.removeItem(CURTAIN_KEY); } catch { /* private mode */ }
  if (flag === '1' && !reduced()) {
    c.classList.add('is-entering-page');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      c.classList.remove('is-entering-page');
      c.classList.add('is-leaving');
      setTimeout(() => c.classList.remove('is-leaving'), CINEMATIC_MS);
    }));
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-cinematic]');
    if (!a || reduced() || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank') return;
    const url = new URL(a.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    e.preventDefault();
    try { sessionStorage.setItem(CURTAIN_KEY, '1'); } catch { /* ignore */ }
    c.classList.add('is-covering');
    setTimeout(() => window.location.assign(url.href), CINEMATIC_MS);
  });
  // กลับมาด้วยปุ่ม Back (bfcache) → เปิดม่านทิ้ง
  window.addEventListener('pageshow', (e) => { if (e.persisted) c.classList.remove('is-covering', 'is-leaving'); });
}

export function initEditorial() {
  initAura(); // v3: แสง aura (pause นอกจอ, spotlight, ลำดับ reveal)
  initHeader();
  initDrawer();
  initCurtain();
  initReveal();
  initParallax();
  initMagnetic();
  initTilt3d();
}
