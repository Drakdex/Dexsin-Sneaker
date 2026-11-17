/**
 * public/assets/js/core/motion.js
 * ---------------------------------------------------------------------------
 * การเคลื่อนไหวที่ตอบสนองผู้ใช้ (ไม่มี animation ที่เล่นเองโดยไม่จำเป็น)
 *   initTilt()  การ์ดสินค้าเอียงแบบ 3D ตามตำแหน่งเมาส์ + แสงสะท้อน
 *               ปิดอัตโนมัติบนจอสัมผัส และเมื่อผู้ใช้ตั้งค่า "ลดการเคลื่อนไหว"
 */

import { prefersReducedMotion } from './dom.js';

const MAX_TILT = 7; // องศา

export function initTilt(root = document) {
  if (prefersReducedMotion() || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return () => {};
  const cards = Array.from(root.querySelectorAll('[data-tilt]'));
  const cleanups = cards.map((card) => {
    let frame = 0;
    let rect = null;
    const onEnter = () => { rect = card.getBoundingClientRect(); card.classList.add('is-tilting'); };
    const onMove = (event) => {
      if (!rect) rect = card.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width;
      const y = (event.clientY - rect.top) / rect.height;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        card.style.setProperty('--ry', `${((x - 0.5) * 2 * MAX_TILT).toFixed(2)}deg`);
        card.style.setProperty('--rx', `${((0.5 - y) * 2 * MAX_TILT).toFixed(2)}deg`);
        card.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
        card.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
      });
    };
    const onLeave = () => {
      cancelAnimationFrame(frame);
      rect = null;
      card.classList.remove('is-tilting');
      card.style.setProperty('--rx', '0deg');
      card.style.setProperty('--ry', '0deg');
    };
    card.addEventListener('pointerenter', onEnter);
    card.addEventListener('pointermove', onMove);
    card.addEventListener('pointerleave', onLeave);
    return () => {
      card.removeEventListener('pointerenter', onEnter);
      card.removeEventListener('pointermove', onMove);
      card.removeEventListener('pointerleave', onLeave);
    };
  });
  return () => cleanups.forEach((fn) => fn());
}
