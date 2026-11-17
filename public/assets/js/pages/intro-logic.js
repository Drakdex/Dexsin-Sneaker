/**
 * public/assets/js/pages/intro-logic.js
 * ---------------------------------------------------------------------------
 * ส่วนที่เป็น logic ล้วนของ Cinematic Intro (ไม่แตะ DOM) — ทดสอบได้ใน Node
 */

/** เก็บใน sessionStorage: เข้าเว็บครั้งใหม่ (แท็บ/หน้าต่างใหม่) = เล่น Intro ทุกครั้ง · ในแท็บเดิมกลับมาหน้า / ไม่เล่นซ้ำ (เจ้าของขอ 18 พ.ย. 2026) */
export const SEEN_KEY = 'dx_intro_seen';
export const ARRIVAL_KEY = 'dx_arrival';
export const HOME_URL = '/home';

/**
 * ลำดับเหตุการณ์ (ms นับจากโหลดเสร็จ) — ปุ่ม ENTER ขึ้นภายใน ~4.8 วินาที
 * แต่ละขั้นคือ class ที่เพิ่มให้ <body> แล้ว CSS เล่น animation ของขั้นนั้น
 */
export const TIMELINE = Object.freeze([
  { at: 150, step: 'logo' },     // 2. โลโก้
  { at: 1250, step: 'welcome' }, // 3. WELCOME TO THE FUTURE OF SNEAKERS
  { at: 2050, step: 'shoe' },    // 4–6. รองเท้าปรากฏ + หมุน 360° + แสง neon + particle
  { at: 4700, step: 'ready' },   // 7. ปุ่ม ENTER EXPERIENCE
]);

/** ระยะเวลา transition ตอนกด ENTER ก่อนเปลี่ยนหน้า */
export const LEAVE_MS = 1000;
/** ระยะเวลาเมื่อกด Skip */
export const SKIP_MS = 320;
/** หน้าจอโหลดแสดงอย่างน้อยเท่านี้ (กันกระพริบ) และรอ asset ไม่เกินเท่านี้ */
export const LOADER_MIN_MS = 450;
export const LOADER_MAX_MS = 4000;

/**
 * ควรข้าม intro อัตโนมัติไหม
 * @param {{ now:number, seenAt:string|null, search:string, reducedData?:boolean }} p
 *   seenAt = เวลาที่ดูจบใน "session นี้" (sessionStorage) — ไม่มี = เข้าเว็บครั้งใหม่ → เล่น
 */
export function shouldAutoSkip({ now, seenAt, search, reducedData = false }) {
  const params = new URLSearchParams(search || '');
  if (params.get('intro') === '1') return false; // บังคับให้เล่น
  if (params.get('intro') === '0') return true;
  if (reducedData) return true; // ผู้ใช้เปิดโหมดประหยัดเน็ต
  const t = Number(seenAt);
  return Number.isFinite(t) && t > 0 && t <= now; // ดูแล้วใน session นี้ → ไม่เล่นซ้ำ
}

/** % ความคืบหน้าของการโหลด (0–100) */
export function progressPercent(done, total) {
  if (!(total > 0)) return 100;
  return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
}

/**
 * จำนวน particle ตามขนาดจอ — ประมาณ 1 อนุภาคต่อ 9,000 px², ไม่เกิน 150 (มือถือไม่เกิน 70)
 */
export function particleCount(width, height, { coarsePointer = false } = {}) {
  const raw = Math.round((width * height) / 9000);
  return Math.max(24, Math.min(coarsePointer ? 70 : 150, raw));
}

/**
 * Admin ปิด Intro ไว้ (store_settings.intro.enabled = false) → ข้ามไปหน้าแรก
 * ยกเว้นเปิดด้วย ?intro=1 (ดูตัวอย่างโดยตั้งใจ) · ถ้าโหลดค่าตั้งไม่ได้ ให้เล่นตามปกติ
 */
export function introDisabledBySetting(settings, search) {
  if (new URLSearchParams(search || '').get('intro') === '1') return false;
  return !!settings && settings['intro.enabled'] === false;
}
