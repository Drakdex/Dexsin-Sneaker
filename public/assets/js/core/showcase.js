/**
 * public/assets/js/core/showcase.js
 * ---------------------------------------------------------------------------
 * 3D Product Showcase แบบ Layered Visual (ไม่ใช่โมเดล 3D)
 *   - ภาพแทนรองเท้าแยก 4 ชั้น (เงา / พื้น / ตัวรองเท้า / รายละเอียด) วางห่างกันในแกน Z
 *     เมื่อเอียงตามเมาส์หรือลากนิ้ว แต่ละชั้นเลื่อนไม่เท่ากัน จึงเห็นความลึก
 *   - ถ้าสินค้ามีรูปจริง แสดงรูปจริงบนเวทีเดียวกัน (เอียงทั้งภาพ)
 *   - เอียงตามเมาส์เฉพาะอุปกรณ์ที่มีเมาส์ · จอสัมผัสใช้ลากซ้าย-ขวา · คีย์บอร์ดใช้ลูกศรซ้าย/ขวา
 *   - ปิดการเคลื่อนไหวเมื่อผู้ใช้ตั้งค่า "ลดการเคลื่อนไหว"
 */

import { h, prefersReducedMotion } from './dom.js';
import { sneakerLineSvg, silhouetteFor, ART_LAYERS } from './sneaker-art.js';
import { placeholderTag } from './catalog-ui.js';

const LAYER_Z = { shadow: -20, sole: 0, upper: 26, detail: 46 };
const MAX_RY = 26;
const MAX_RX = 10;

export function createShowcase(root, { keyboard = false } = {}) {
  const scene = h('div', { class: 'ed-showcase__scene' });
  root.classList.add('ed-showcase');
  root.append(scene);
  const reduced = prefersReducedMotion();
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  let ry = 0;
  let rx = 0;
  let frame = 0;

  const apply = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      scene.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
      scene.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
    });
  };
  const reset = () => { ry = 0; rx = 0; root.classList.remove('is-tilting'); apply(); };

  if (!reduced) {
    if (finePointer) {
      root.addEventListener('pointermove', (e) => {
        const r = root.getBoundingClientRect();
        ry = ((e.clientX - r.left) / r.width - 0.5) * 2 * MAX_RY;
        rx = (0.5 - (e.clientY - r.top) / r.height) * 2 * MAX_RX;
        root.classList.add('is-tilting');
        apply();
      });
      root.addEventListener('pointerleave', reset);
    } else {
      let startX = null;
      let startRy = 0;
      root.addEventListener('pointerdown', (e) => { startX = e.clientX; startRy = ry; root.classList.add('is-tilting'); });
      root.addEventListener('pointermove', (e) => {
        if (startX === null) return;
        ry = Math.max(-MAX_RY * 1.4, Math.min(MAX_RY * 1.4, startRy + (e.clientX - startX) * 0.35));
        apply();
      });
      const end = () => { startX = null; root.classList.remove('is-tilting'); };
      root.addEventListener('pointerup', end);
      root.addEventListener('pointercancel', end);
    }
    if (keyboard) {
      root.tabIndex = 0;
      root.setAttribute('aria-roledescription', 'ภาพหมุนได้');
      root.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        ry = Math.max(-MAX_RY * 1.4, Math.min(MAX_RY * 1.4, ry + (e.key === 'ArrowRight' ? 8 : -8)));
        apply();
      });
    }
  }

  /**
   * @param {object} product  จาก API (ต้องมี name, category, colors)
   * @param {object} [color]  สีที่เลือก { hex, family, name, images }
   * @param {{ label?: string, imageIndex?: number }} [opts]
   */
  function show(product, color, { label, imageIndex = 0 } = {}) {
    const c = color || (product.colors && product.colors[0]) || {};
    const image = (c.images && (c.images[imageIndex] || c.images[0])) || (!color && product.image) || null;
    const name = `${product.name}${c.name ? ` สี ${c.name}` : ''}`;
    let content;
    if (image && image.url) {
      content = h('div', { class: 'ed-showcase__photo' },
        h('img', { src: image.url, alt: image.alt || name, width: image.width || 1600, height: image.height || 1200, decoding: 'async' }));
    } else {
      const silhouette = silhouetteFor(product);
      content = h('div', { class: 'ed-showcase__layers', role: 'img', 'aria-label': label || `ภาพตัวอย่าง (ไม่ใช่รูปสินค้าจริง): ${name}` },
        ART_LAYERS.map((layer) => h('div', { class: `ed-showcase__layer ed-showcase__layer--${layer}`, style: { '--z': `${LAYER_Z[layer]}px` } },
          sneakerLineSvg({ hex: c.hex, silhouette, layers: [layer] }))));
    }
    scene.replaceChildren(content);
    root.querySelector(':scope > .ed-plinth__note')?.remove();
    if (!(image && image.url)) root.append(placeholderTag());
    if (!reduced) {
      scene.classList.remove('is-entering');
      void scene.offsetWidth; // เริ่ม animation ใหม่
      scene.classList.add('is-entering');
    }
  }

  return { show, reset };
}
