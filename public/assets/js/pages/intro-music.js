/**
 * public/assets/js/pages/intro-music.js — เพลงประกอบ Cinematic Intro (18 พ.ย. 2026)
 * ---------------------------------------------------------------------------
 * - เล่นเฉพาะหน้า Intro: เริ่มเมื่อโหลดเสร็จ (ค่อย ๆ ดังขึ้น) · วนซ้ำจนกด ENTER
 * - กด ENTER / ข้าม → ค่อย ๆ เบาลงจนเงียบพร้อมม่านเปลี่ยนหน้า (หน้าใหม่ไม่มีเสียง)
 * - ปุ่มเปิด/ปิดเสียงมุมซ้ายบน · ปิดแล้วจำไว้ (localStorage) ครั้งหน้าไม่เล่นเอง
 * - เบราว์เซอร์ไม่ให้เล่นเสียงเองก่อนผู้ใช้แตะหน้าจอ (autoplay policy) → ปุ่มเป็น "แตะเพื่อเปิดเสียง"
 *   และการแตะ/กดปุ่มใดก็ได้บนหน้าครั้งแรกจะเริ่มเพลง (ยกเว้น ENTER/ข้าม ที่กำลังจะออกจากหน้าอยู่แล้ว)
 * - แท็บถูกซ่อน → หยุดชั่วคราว · ไฟล์เสียงโหลดไม่ได้ → ซ่อนปุ่ม (Intro เล่นต่อแบบไม่มีเสียง)
 * หมายเหตุ: iOS Safari ไม่ให้ตั้ง volume จากเว็บ — เสียงจะดังตามปุ่มเครื่องและหยุดทันทีตอนเปลี่ยนหน้า
 */

import { MUTED_KEY, MUSIC_FADE_IN_MS, MUSIC_MUTE_MS, fadeInLevel, fadeOutLevel } from './intro-logic.js';

const LABEL = { playing: 'ปิดเสียง', muted: 'เปิดเสียง', idle: 'เปิดเสียง', blocked: 'แตะเพื่อเปิดเสียง', leaving: 'ปิดเสียง' };

/**
 * @param {{ url: string, volume: number, button: HTMLButtonElement, store: { get: Function, set: Function } }} opts
 */
export function createIntroMusic({ url, volume, button, store }) {
  const audio = new Audio();
  audio.loop = true;
  audio.preload = 'auto';
  audio.volume = 0;
  audio.src = url;

  const label = button.querySelector('[data-sound-label]');
  let state = 'idle';
  let raf = 0;
  let resumeOnShow = false;
  const isMuted = () => store.get('localStorage', MUTED_KEY) === '1';

  function paint() {
    button.dataset.state = state;
    if (label) label.textContent = LABEL[state] || LABEL.idle;
  }

  /** เปลี่ยนความดังจากค่าปัจจุบันไป target ใน ms (in = ค่อย ๆ ขึ้น, out = ค่อย ๆ ลง) */
  function fadeTo(target, ms, mode, done) {
    cancelAnimationFrame(raf);
    const from = audio.volume;
    const t0 = performance.now();
    const step = (now) => {
      const t = ms > 0 ? (now - t0) / ms : 1;
      const p = mode === 'in' ? fadeInLevel(t) : 1 - fadeOutLevel(t);
      try { audio.volume = Math.min(1, Math.max(0, from + (target - from) * p)); } catch { /* iOS: volume อ่านอย่างเดียว */ }
      if (t < 1) raf = requestAnimationFrame(step);
      else if (done) done();
    };
    raf = requestAnimationFrame(step);
  }

  function gone() {
    state = 'gone';
    cancelAnimationFrame(raf);
    disarm();
    button.hidden = true;
  }

  function tryPlay() {
    if (state === 'gone' || state === 'leaving') return;
    let p;
    try { p = audio.play(); } catch (error) { p = Promise.reject(error); }
    Promise.resolve(p).then(() => {
      if (state === 'leaving' || state === 'gone') { audio.pause(); return; }
      state = 'playing';
      paint();
      fadeTo(volume, MUSIC_FADE_IN_MS, 'in');
    }).catch((error) => {
      if (error && error.name === 'NotAllowedError') {
        state = 'blocked';
        paint();
        arm();
      } else if (state !== 'leaving') gone(); // ไฟล์เสียหาย / ชนิดที่เบราว์เซอร์เล่นไม่ได้
    });
  }

  // ---- แตะหน้าจอครั้งแรก (ตอนถูกบล็อก) → เริ่มเพลง
  function onGesture(e) {
    if (e.type === 'keydown' && (e.key === 'Escape' || e.key === 'Tab' || e.key === 'Shift')) return;
    const t = e.target;
    if (t && t.closest && t.closest('[data-enter], [data-skip], [data-sound]')) return;
    disarm();
    tryPlay();
  }
  function arm() {
    document.addEventListener('pointerup', onGesture, true);
    document.addEventListener('keydown', onGesture, true);
  }
  function disarm() {
    document.removeEventListener('pointerup', onGesture, true);
    document.removeEventListener('keydown', onGesture, true);
  }

  button.addEventListener('click', () => {
    if (state === 'playing') {
      store.set('localStorage', MUTED_KEY, '1');
      state = 'muted';
      paint();
      fadeTo(0, MUSIC_MUTE_MS, 'out', () => audio.pause());
    } else if (state !== 'leaving' && state !== 'gone') {
      store.set('localStorage', MUTED_KEY, '');
      disarm();
      tryPlay();
    }
  });
  audio.addEventListener('error', gone);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'playing') { resumeOnShow = true; audio.pause(); }
    else if (!document.hidden && resumeOnShow) { resumeOnShow = false; state = 'idle'; audio.volume = 0; tryPlay(); }
  });

  return {
    /** Intro เริ่ม (หลังหน้าจอโหลด) */
    start() {
      if (state === 'gone') return;
      button.hidden = false;
      if (isMuted()) { state = 'muted'; paint(); return; }
      paint();
      tryPlay();
    },
    /** กด ENTER / ข้าม — เฟดลงจนเงียบภายใน ms (เท่ากับเวลาม่านเปลี่ยนหน้า) */
    leave(ms) {
      disarm();
      const wasPlaying = state === 'playing';
      state = 'leaving';
      paint();
      if (wasPlaying) fadeTo(0, ms, 'out', () => audio.pause());
      else audio.pause();
    },
    /** กลับมาด้วยปุ่ม Back (bfcache) */
    resume() {
      if (state === 'gone') return;
      cancelAnimationFrame(raf);
      audio.pause();
      audio.volume = 0;
      state = 'idle';
      if (isMuted()) { state = 'muted'; paint(); return; }
      paint();
      tryPlay();
    },
    /** สำหรับทดสอบ */
    get state() { return state; },
    audio,
  };
}
