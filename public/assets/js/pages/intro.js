/**
 * public/assets/js/pages/intro.js — Cinematic Intro (หน้า /)
 * ---------------------------------------------------------------------------
 * ลำดับ: จอดำ + หน้าจอโหลด (ความคืบหน้าจริง) → โลโก้ → WELCOME TO THE FUTURE OF SNEAKERS
 *        → รองเท้าปรากฏและหมุน 360° พร้อมแสง neon, particle, แสงสะท้อน → ปุ่ม ENTER EXPERIENCE
 *        → คลิก: cinematic transition เข้าสู่ /home
 *
 * รองเท้าเป็น "Layered Visual": สัญลักษณ์รองเท้าจากโลโก้ซ้อน 16 ชั้นในแกน Z ด้วย CSS 3D
 * (ไม่ใช่โมเดล 3D) — เมื่อมีภาพ 360° หรือโมเดลจริงสามารถเปลี่ยนเฉพาะส่วนนี้ได้
 */

import {
  TIMELINE, LEAVE_MS, SKIP_MS, LOADER_MIN_MS, LOADER_MAX_MS,
  SEEN_KEY, ARRIVAL_KEY, HOME_URL, shouldAutoSkip, progressPercent, particleCount, introDisabledBySetting,
} from './intro-logic.js';
import { createParticleField } from '../core/particles.js';
import { h, prefersReducedMotion } from '../core/dom.js';

const body = document.body;
const reduced = prefersReducedMotion();
const timers = [];
let particles = null;
let leaving = false;

const store = {
  get(area, key) { try { return window[area].getItem(key); } catch { return null; } },
  set(area, key, value) { try { window[area].setItem(key, value); } catch { /* private mode */ } },
};
const markSeen = () => store.set('localStorage', SEEN_KEY, String(Date.now()));

// ---------------------------------------------------------------- 1. ผู้ที่เคยดูแล้ว → ไปหน้าแรกทันที
const saveData = Boolean(navigator.connection && navigator.connection.saveData);
if (shouldAutoSkip({ now: Date.now(), seenAt: store.get('localStorage', SEEN_KEY), search: window.location.search, reducedData: saveData })) {
  window.location.replace(HOME_URL);
} else {
  run();
}

// ---------------------------------------------------------------- layered shoe
function buildShoe(container, layers) {
  const deep = [76, 29, 149];   // #4C1D95
  const neon = [168, 85, 247];  // #A855F7
  for (let i = 0; i < layers; i += 1) {
    const t = layers === 1 ? 1 : i / (layers - 1); // 0 = ชั้นหลังสุด, 1 = หน้า
    const front = i === layers - 1;
    const rgb = deep.map((c, k) => Math.round(c + (neon[k] - c) * t));
    container.append(h('span', {
      class: ['shoe__layer', front ? 'shoe__layer--front' : null],
      style: {
        '--z': `${((i - (layers - 1) / 2) * 1.7).toFixed(2)}px`,
        '--tint': `rgb(${rgb.join(', ')})`,
        '--a': (0.35 + 0.65 * t).toFixed(2),
      },
    }));
  }
}

// ---------------------------------------------------------------- loading (ความคืบหน้าจริง)
function loadAssets(onProgress) {
  const tasks = [];
  const imageTask = (src) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => (img.decode ? img.decode().catch(() => {}).then(resolve) : resolve());
    img.onerror = resolve; // รูปโหลดไม่ได้ → ไปต่อ ไม่ค้าง
    img.src = src;
  });
  tasks.push(imageTask(document.querySelector('.intro-logo img').currentSrc || '/assets/images/brand/logo-light.png'));
  tasks.push(imageTask('/assets/images/brand/mark-shoe.png'));
  if (document.fonts && document.fonts.load) {
    tasks.push(Promise.all([
      document.fonts.load('600 1em Prompt'),
      document.fonts.load('400 1em "IBM Plex Sans Thai"'),
    ]).catch(() => {}));
  }
  let done = 0;
  onProgress(progressPercent(0, tasks.length));
  tasks.forEach((p) => p.then(() => { done += 1; onProgress(progressPercent(done, tasks.length)); }));
  const all = Promise.all(tasks);
  const min = new Promise((r) => setTimeout(r, reduced ? 0 : LOADER_MIN_MS));
  const max = new Promise((r) => setTimeout(r, LOADER_MAX_MS)); // เน็ตช้า: ไม่ให้รอเกิน 4 วินาที
  return Promise.all([Promise.race([all, max]), min]);
}

// ---------------------------------------------------------------- navigation
function go(url, { cinematic }) {
  if (leaving) return;
  leaving = true;
  timers.forEach(clearTimeout);
  markSeen();
  store.set('sessionStorage', ARRIVAL_KEY, cinematic ? 'enter' : 'skip');
  body.classList.add(cinematic ? 'is-leaving' : 'is-skipping');
  if (cinematic && particles) particles.warp(LEAVE_MS);
  const wait = reduced ? 120 : (cinematic ? LEAVE_MS : SKIP_MS);
  setTimeout(() => window.location.assign(url), wait);
}

function run() {
  const shoe = document.querySelector('[data-shoe]');
  const reflect = document.querySelector('[data-shoe-reflect]');
  buildShoe(shoe, 16);
  buildShoe(reflect, 5);

  const canvas = document.querySelector('[data-particles]');
  if (!reduced && canvas && canvas.getContext) {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    particles = createParticleField(canvas, { count: (w, hgt) => particleCount(w, hgt, { coarsePointer: coarse }) });
  }

  const skip = document.querySelector('[data-skip]');
  const enter = document.querySelector('[data-enter]');
  skip.addEventListener('click', (e) => { e.preventDefault(); go(skip.getAttribute('href'), { cinematic: false }); });
  enter.addEventListener('click', (e) => { e.preventDefault(); go(enter.getAttribute('href'), { cinematic: true }); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') go(skip.getAttribute('href'), { cinematic: false });
  });

  // กลับมาด้วยปุ่ม Back (bfcache) → แสดงสถานะพร้อมกดอีกครั้ง
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    leaving = false;
    body.classList.remove('is-leaving', 'is-skipping');
    TIMELINE.forEach(({ step }) => body.classList.add(`is-${step}`));
  });

  const pctEl = document.querySelector('[data-loader-pct]');
  const loader = document.querySelector('[data-loader]');
  const assets = loadAssets((pct) => {
    pctEl.textContent = `${pct}%`;
    loader.style.setProperty('--p', String(pct / 100));
  });
  Promise.all([assets, loadIntroSetting()]).then(([, settings]) => {
    if (introDisabledBySetting(settings, window.location.search)) {
      window.location.replace(HOME_URL);
      return;
    }
    start();
  });
}

/** ค่าตั้งสาธารณะของร้าน (ใช้ intro.enabled) — รอไม่เกิน 2.5 วินาที ถ้าไม่ได้ให้เล่น Intro ตามปกติ */
function loadIntroSetting() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  return fetch('/api/v1/settings/public', { headers: { Accept: 'application/json' }, signal: controller.signal })
    .then((res) => (res.ok ? res.json() : null))
    .then((body) => (body && body.data) || null)
    .catch(() => null)
    .finally(() => clearTimeout(timer));
}

function start() {
  if (leaving) return;
  body.classList.remove('is-loading');
  body.classList.add('is-started');
  if (reduced) {
    TIMELINE.forEach(({ step }) => body.classList.add(`is-${step}`));
    markSeen();
    return;
  }
  if (particles) particles.start();
  for (const { at, step } of TIMELINE) {
    timers.push(setTimeout(() => {
      body.classList.add(`is-${step}`);
      if (step === 'shoe' && particles) particles.setIntensity(0.95);
      if (step === 'ready') markSeen();
    }, at));
  }
}
