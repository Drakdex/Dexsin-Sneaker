/**
 * public/assets/js/core/aura.js — แสง aura ของ Design Direction v3 (คู่กับ css/editorial/aura.css)
 *   initAura()          เปิดทุกอย่างในหน้า: pause นอกจอ, spotlight, ลำดับ reveal
 *   initAuraPause()     [data-aura] เลื่อนพ้นจอ → .is-paused (หยุด animation ทั้งขอบเขต)
 *   initSpotlight()     [data-spotlight] แสงตามเมาส์ — ตั้ง --mx/--my (px) ผ่าน CSSOM ใน requestAnimationFrame
 *   initSequence()      [data-seq] reveal เป็นลำดับทีละ section (เส้นแสง → ป้าย → หัวข้อ → รายการทีละชิ้น)
 *   startParticles()    particle เบา ๆ บน <canvas> (≤ 60 จุด) หยุดเมื่อพ้นจอ/ซ่อนแท็บ
 *   auraRgba()          สีแสงจาก hex ของสีรองเท้า (สีมืด/ขาวจัด → ม่วงอ่อนแทน)
 *   setStageAura()      เปลี่ยนสี aura ของเวทีสินค้าแบบ crossfade (opacity)
 *   flash()             ปุ่มแสงวาบหนึ่งครั้งเมื่อทำสำเร็จ
 * ไม่มี inline script/style — ทุกค่าตั้งผ่าน el.style.setProperty() (CSP)
 * ปิดการเคลื่อนไหวทั้งหมดเมื่อผู้ใช้ตั้งค่า prefers-reduced-motion: reduce
 */

import { createParticleField } from './particles.js';

const HEX_RE = /^#[0-9a-f]{6}$/i;
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** spotlight / particle เฉพาะเมาส์บนจอกว้าง */
const richPointer = () => window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 721px)').matches;

// ---------------------------------------------------------------- สี
function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * สีแสงจากสีรองเท้า — สีมืดเกินไป (ดำ/กรมเข้ม) ไม่มีแสงให้เห็น จึงใช้ม่วงแทน
 * สีขาว/เบจจัดเปลี่ยนเป็นม่วงอ่อน เพื่อให้ยังเป็นโทนเดียวกับร้าน
 */
export function auraRgba(hex, alpha = 0.55) {
  if (!HEX_RE.test(hex || '')) return `rgba(168, 85, 247, ${alpha})`;
  let [r, g, b] = hexToRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max < 70) [r, g, b] = [168, 85, 247];
  else if (min > 200) [r, g, b] = [196, 181, 253];
  else if (max - min < 24) [r, g, b] = [Math.round((r + 139) / 2), Math.round((g + 92) / 2), Math.round((b + 246) / 2)]; // เทา → อมม่วง
  else {
    // ดันความสว่างขึ้นให้เรืองได้บนพื้นดำ
    const k = 230 / max;
    [r, g, b] = [r, g, b].map((c) => Math.min(255, Math.round(c * k)));
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// ---------------------------------------------------------------- pause นอกจอ
export function initAuraPause(root = document) {
  const scopes = [...root.querySelectorAll('[data-aura]')];
  if (!scopes.length || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) e.target.classList.toggle('is-paused', !e.isIntersecting);
  }, { rootMargin: '80px 0px' });
  scopes.forEach((el) => io.observe(el));
  document.addEventListener('visibilitychange', () => {
    scopes.forEach((el) => el.classList.toggle('is-hidden-tab', document.hidden));
  });
}

// ---------------------------------------------------------------- spotlight
export function initSpotlight(root = document) {
  if (reduced() || !richPointer()) return;
  for (const el of root.querySelectorAll('[data-spotlight]')) {
    if (el.dataset.spotlightBound) continue;
    el.dataset.spotlightBound = '1';
    let x = 0;
    let y = 0;
    let frame = 0;
    const paint = () => {
      frame = 0;
      el.style.setProperty('--mx', `${x.toFixed(1)}px`);
      el.style.setProperty('--my', `${y.toFixed(1)}px`);
    };
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      x = e.clientX - r.left;
      y = e.clientY - r.top;
      el.classList.add('is-lit');
      if (!frame) frame = requestAnimationFrame(paint);
    });
    el.addEventListener('pointerleave', () => el.classList.remove('is-lit'));
  }
}

// ---------------------------------------------------------------- ลำดับ reveal
export function initSequence(root = document) {
  const sections = [...root.querySelectorAll('[data-seq]:not(.is-seq-in)')];
  if (!sections.length) return;
  if (reduced() || !('IntersectionObserver' in window)) {
    sections.forEach((s) => s.classList.add('is-seq-in', 'is-seq-done'));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const s = e.target;
      io.unobserve(s);
      indexItems(s);
      s.classList.add('is-seq-in');
      const count = s.querySelectorAll('[data-seq-items] > *').length;
      setTimeout(() => s.classList.add('is-seq-done'), 1900 + count * 110);
    }
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.01 });
  sections.forEach((s) => io.observe(s));
}

/** ตั้งลำดับ --i ให้รายการในส่วนนั้น (เรียกซ้ำได้หลังโหลดข้อมูลใหม่) */
export function indexItems(section) {
  for (const list of section.querySelectorAll('[data-seq-items]')) {
    [...list.children].forEach((el, i) => el.style.setProperty('--i', String(Math.min(i, 8))));
  }
}

// ---------------------------------------------------------------- particles
const PARTICLE_COLORS = ['168, 85, 247', '139, 92, 246', '124, 58, 237', '196, 181, 253', '233, 213, 255'];

export function startParticles(canvas) {
  if (!canvas || reduced() || !richPointer()) return null;
  const field = createParticleField(canvas, {
    count: (w, h) => Math.min(60, Math.round((w * h) / 22000)),
    colors: PARTICLE_COLORS,
  });
  field.setIntensity(0.55);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => (e.isIntersecting ? field.start() : field.stop())).observe(canvas);
  } else {
    field.start();
  }
  return field;
}

// ---------------------------------------------------------------- เวทีสินค้า: สีตามสีที่เลือก
export function setStageAura(stage, hex) {
  if (!stage) return;
  const layers = [...stage.querySelectorAll('[data-aura-color]')];
  if (!layers.length) return;
  const color = auraRgba(hex, 0.6);
  const current = layers.find((l) => l.classList.contains('is-on'));
  const next = layers.find((l) => l !== current) || layers[0];
  next.style.setProperty('--aura-c', color);
  if (current && current !== next) current.classList.remove('is-on');
  next.classList.add('is-on');
  stage.style.setProperty('--pedestal', auraRgba(hex, 0.38));
}

// ---------------------------------------------------------------- ปุ่มแสงวาบ
export function flash(button) {
  if (!button || reduced()) return;
  const burst = document.createElement('span');
  burst.className = 'ed-flash';
  burst.setAttribute('aria-hidden', 'true');
  button.append(burst);
  button.classList.remove('is-flashed');
  void button.offsetWidth; // เริ่ม animation ใหม่
  button.classList.add('is-flashed');
  setTimeout(() => { burst.remove(); button.classList.remove('is-flashed'); }, 860);
}

let started = false;
/** เรียกจาก initEditorial() ทุกหน้าร้าน — เรียกซ้ำได้ (ทำงานครั้งเดียว) */
export function initAura() {
  if (started) return;
  started = true;
  if (!reduced()) document.documentElement.classList.add('ed-aura-motion');
  initAuraPause();
  initSpotlight();
  initSequence();
}
