/**
 * public/assets/js/pages/intro.js — Cinematic Intro (หน้า /)
 * ---------------------------------------------------------------------------
 * ลำดับ: จอดำ + หน้าจอโหลด (ความคืบหน้าจริง) → โลโก้ → WELCOME TO THE FUTURE OF SNEAKERS
 *        → รองเท้าปรากฏและหมุน 360° พร้อมแสง neon, particle, แสงสะท้อน → ปุ่ม ENTER EXPERIENCE
 *        → คลิก: cinematic transition เข้าสู่ /home
 * เพลง (ถ้า Admin อัปโหลด): เล่นเฉพาะหน้านี้ · ปุ่มเปิด/ปิดเสียง · เฟดเงียบตอนออก — intro-music.js
 *
 * รองเท้าเป็น "Layered Visual": สัญลักษณ์รองเท้าเวกเตอร์ (mark-shoe.svg) ซ้อน 20 ชั้นในแกน Z ด้วย CSS 3D
 * (ไม่ใช่โมเดล 3D) — เมื่อมีภาพ 360° หรือโมเดลจริงสามารถเปลี่ยนเฉพาะส่วนนี้ได้
 * v3: เปลี่ยนจาก PNG 277px (ขอบแตกเมื่อขยาย) เป็น SVG + ชั้นถี่ขึ้น ให้การหมุนเนียน และใช้แสง aura ชุดเดียวกับหน้าร้าน
 */

import {
  TIMELINE, LEAVE_MS, SKIP_MS, LOADER_MIN_MS, LOADER_MAX_MS,
  SEEN_KEY, ARRIVAL_KEY, HOME_URL, shouldAutoSkip, progressPercent, particleCount, introDisabledBySetting, introMusic,
} from './intro-logic.js';
import { createParticleField } from '../core/particles.js';
import { createIntroMusic } from './intro-music.js';
import { h, prefersReducedMotion } from '../core/dom.js';

const body = document.body;
const reduced = prefersReducedMotion();
const timers = [];
let particles = null;
let music = null; // เพลง Intro (ถ้า Admin อัปโหลดไว้) — intro-music.js
let leaving = false;

const store = {
  get(area, key) { try { return window[area].getItem(key); } catch { return null; } },
  set(area, key, value) { try { window[area].setItem(key, value); } catch { /* private mode */ } },
};
// sessionStorage: เข้าเว็บครั้งใหม่เล่น Intro ทุกครั้ง · แท็บเดิมไม่เล่นซ้ำ
const markSeen = () => store.set('sessionStorage', SEEN_KEY, String(Date.now()));
// สีของชั้นรองเท้า (ต้องประกาศก่อน run() ด้านล่าง)
const DEEP = [46, 16, 101];    // #2E1065
const VIOLET = [124, 58, 237]; // #7C3AED
const NEON = [168, 85, 247];   // #A855F7

// ---------------------------------------------------------------- 1. ดูแล้วในแท็บนี้ → ไปหน้าแรกทันที
const saveData = Boolean(navigator.connection && navigator.connection.saveData);
store.set('localStorage', SEEN_KEY, ''); // ล้างค่าแบบเดิม (ข้าม 7 วัน) ที่อาจค้างในเบราว์เซอร์
if (shouldAutoSkip({ now: Date.now(), seenAt: store.get('sessionStorage', SEEN_KEY), search: window.location.search, reducedData: saveData })) {
  window.location.replace(HOME_URL);
} else {
  run();
}

// ---------------------------------------------------------------- layered shoe
/**
 * สัญลักษณ์รองเท้าเวกเตอร์ (mark-shoe.svg) ซ้อนเป็นชั้นในแกน Z
 * ชั้นห่างกัน `gap` px (< 1px) → ด้านข้างต่อเนื่องเป็นเนื้อเดียวขณะหมุน ไม่เห็นเป็นขั้นบันได
 * สีไล่จากม่วงลึก (หลัง) → ม่วงไฟฟ้า → ม่วงนีออน (หน้า) · ชั้นหน้าสุดขาว-ม่วงอ่อนพร้อมแถบแสง
 */
function mix(a, b, t) { return a.map((c, k) => Math.round(c + (b[k] - c) * t)); }

function buildShoe(container, layers, { gap = 0.9, glow = false } = {}) {
  const depth = (layers - 1) * gap;
  if (glow) {
    container.append(h('span', { class: 'shoe__layer shoe__layer--glow', style: { '--z': `${(-depth / 2 - 2).toFixed(2)}px` } }));
  }
  for (let i = 0; i < layers; i += 1) {
    const t = layers === 1 ? 1 : i / (layers - 1); // 0 = ชั้นหลังสุด, 1 = หน้า
    const front = i === layers - 1;
    const rgb = t < 0.6 ? mix(DEEP, VIOLET, t / 0.6) : mix(VIOLET, NEON, (t - 0.6) / 0.4);
    container.append(h('span', {
      class: ['shoe__layer', front ? 'shoe__layer--front' : null],
      style: {
        '--z': `${(i * gap - depth / 2).toFixed(2)}px`,
        '--tint': `rgb(${rgb.join(', ')})`,
        '--a': front ? '1' : (0.75 + 0.25 * t).toFixed(2),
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
  tasks.push(imageTask('/assets/images/brand/mark-shoe.svg'));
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
  if (cinematic && particles) particles.setIntensity(1); // แสงสว่างขึ้นตอนรองเท้าพุ่งออก (ไม่ใช้ warp ที่พุ่งเข้าหาจอ)
  const wait = reduced ? 120 : (cinematic ? LEAVE_MS : SKIP_MS);
  if (music) music.leave(wait); // เพลงค่อย ๆ เบาลงจนเงียบพร้อมม่าน — หน้าเว็บจริงไม่มีเสียง
  setTimeout(() => window.location.assign(url), wait);
}

function run() {
  const shoe = document.querySelector('[data-shoe]');
  const reflect = document.querySelector('[data-shoe-reflect]');
  buildShoe(shoe, 20, { gap: 0.9, glow: true });
  buildShoe(reflect, 6, { gap: 2.4 });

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
    if (music) music.resume();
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
    const cfg = introMusic(settings);
    const button = document.querySelector('[data-sound]');
    if (cfg && button) music = createIntroMusic({ ...cfg, button, store });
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
  if (music) music.start();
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
