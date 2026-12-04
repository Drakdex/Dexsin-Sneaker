/**
 * public/assets/js/core/sneaker-art.js
 * ---------------------------------------------------------------------------
 * ภาพแทนรองเท้า (Placeholder) — ใช้ระหว่างที่ร้านยังไม่มีรูปสินค้าจริง (ทางเลือก ข ของ Phase 5)
 *
 *   - วาดเป็น SVG ด้านข้างแบบกราฟิก ตามสีหลักของสินค้า (product_colors.color_hex)
 *     และทรงตามประเภท: low / high / runner / boot
 *   - ไม่มีโลโก้หรือลวดลายของแบรนด์ใด ๆ — จุด node สีม่วงคือสัญลักษณ์ของ Dexsin
 *   - ทุกจุดที่แสดงภาพนี้ต้องมีป้าย "ภาพตัวอย่าง" (placeholderBadge) และ alt บอกว่าเป็นภาพตัวอย่าง
 *   - เมื่อ Admin อัปโหลดรูปจริง (Phase 8) API จะส่ง image.url มา และหน้าเว็บจะใช้รูปจริงแทนอัตโนมัติ
 *
 * แยกส่วน "รูปทรง" (sneakerShapes → ข้อมูลล้วน) ออกจาก "การสร้าง DOM" (sneakerSvg)
 * เพื่อให้ทดสอบ/เรนเดอร์ตัวอย่างใน Node ได้ และไม่ต้องใช้ innerHTML
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const HEX_RE = /^#[0-9a-f]{6}$/i;
export const ART_VIEWBOX = '0 0 480 240';

// ------------------------------------------------------------------ สี
function parseHex(hex) {
  const s = HEX_RE.test(hex || '') ? hex.slice(1) : '8b5cf6';
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
}
const toHex = (rgb) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** relative luminance (WCAG) 0–1 */
export function luminance(hex) {
  const [r, g, b] = parseHex(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** ชุดสีของภาพจากสีหลัก — รับประกันว่าทุกส่วนแยกกันออก */
export function artPalette(hex, family = '') {
  const base = parseHex(hex);
  const lum = luminance(toHex(base));
  const dark = lum < 0.06;
  const light = lum > 0.55;
  const white = [246, 245, 250];
  const black = [16, 15, 20];
  const upper = dark ? mix(base, white, 0.06) : base;
  return {
    upper: toHex(upper),
    overlay: toHex(dark ? mix(base, white, 0.2) : mix(base, black, light ? 0.13 : 0.24)),
    shade: toHex(mix(upper, black, dark ? 0.35 : 0.3)),
    midsole: toHex(family === 'brown' ? mix(base, black, 0.45) : dark && family === 'black' ? [34, 33, 40] : [236, 234, 242]),
    outsole: toHex(family === 'brown' ? [58, 40, 26] : light ? [40, 38, 46] : [26, 25, 31]),
    lace: toHex(light ? mix(base, black, 0.55) : mix(base, white, 0.75)),
    stitch: light ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.35)',
    node: '#A855F7',
    rim: dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.14)',
  };
}

// ------------------------------------------------------------------ ทรง
/** เลือกทรงจากข้อมูลสินค้า */
export function silhouetteFor(product = {}) {
  const cat = (product.category && product.category.slug) || '';
  const name = `${product.name || ''} ${product.model || ''}`.toLowerCase();
  if (cat === 'boots-outdoor' || /\bboot/.test(name)) return 'boot';
  if (/\b(hi|high)\b/.test(name) || cat === 'basketball') return 'high';
  if (cat === 'running' || /boost|gel|kayano|2002r|air max/.test(name)) return 'runner';
  return 'low';
}

const UPPERS = {
  low: 'M54 168 C46 140 47 112 60 96 C68 87 82 86 98 92 C114 98 132 104 154 104 L178 100 C190 74 206 64 224 66 L236 74 C262 94 302 112 352 126 C402 138 440 146 452 158 C459 166 452 170 444 170 L54 170 Z',
  high: 'M54 168 C44 130 44 82 56 46 C60 36 74 32 90 34 C104 36 116 40 128 46 L150 40 C164 26 186 22 200 28 L208 40 C226 74 262 104 330 124 C392 138 438 146 452 158 C459 166 452 170 444 170 L54 170 Z',
  runner: 'M58 160 C48 136 50 112 64 98 C74 88 88 88 104 94 C122 100 140 104 162 102 L186 96 C198 74 214 66 232 70 L242 78 C270 98 312 114 360 124 C406 132 440 140 452 150 C458 156 452 160 444 160 L58 160 Z',
  boot: 'M58 164 C50 124 50 80 60 40 C64 30 78 26 96 28 C112 30 128 34 142 40 L162 36 C176 24 196 22 210 28 L218 38 C232 70 262 100 322 116 C388 130 432 140 446 154 C452 162 446 166 438 166 L58 166 Z',
};

const SOLES = {
  low: { mid: 'M50 164 L446 164 C458 166 460 176 452 184 C448 188 442 189 436 189 L60 189 C48 189 44 180 46 172 Z', out: 'M56 186 H440 Q458 186 456 196 Q454 203 444 203 H60 Q44 203 44 195 Q44 186 56 186 Z' },
  high: { mid: 'M50 164 L446 164 C458 166 460 176 452 184 C448 188 442 189 436 189 L60 189 C48 189 44 180 46 172 Z', out: 'M56 186 H440 Q458 186 456 196 Q454 203 444 203 H60 Q44 203 44 195 Q44 186 56 186 Z' },
  runner: { mid: 'M54 154 L448 148 C462 150 464 166 452 178 C444 186 430 188 414 186 C380 182 352 190 320 190 C280 190 250 182 214 186 C180 190 140 192 100 190 C70 189 54 184 50 174 C48 166 50 158 54 154 Z', out: 'M66 186 C110 192 170 192 214 188 C250 184 282 194 320 194 C356 194 384 188 416 190 C432 192 446 192 452 196 Q454 204 440 204 H70 Q52 204 52 196 Q54 186 66 186 Z' },
  boot: { mid: 'M52 160 L440 160 C454 162 456 172 448 180 C444 184 438 185 432 185 L62 185 C50 185 46 176 48 168 Z', out: 'M54 182 H440 Q460 182 458 196 Q456 206 444 206 H58 Q42 206 42 196 Q42 182 54 182 Z' },
};

const OVERLAYS = {
  low: [
    'M374 130 C410 138 442 146 452 158 C459 166 452 170 444 170 L384 170 C368 160 364 144 374 130 Z',
    'M54 168 C46 140 47 112 60 96 C74 102 96 114 108 132 C116 146 116 158 112 170 L54 170 Z',
  ],
  high: [
    'M362 128 C404 138 440 146 452 158 C459 166 452 170 444 170 L376 170 C358 160 352 142 362 128 Z',
    'M54 168 C44 130 44 82 56 46 C72 58 98 84 112 116 C120 136 122 156 118 170 L54 170 Z',
  ],
  runner: [
    'M380 126 C414 132 442 140 452 150 C458 156 452 160 444 160 L392 160 C376 152 372 138 380 126 Z',
    'M58 160 C48 136 50 112 64 98 C80 104 100 116 112 134 C118 144 118 152 116 160 L58 160 Z',
  ],
  boot: [
    'M356 120 C398 130 432 140 446 154 C452 162 446 166 438 166 L368 166 C350 156 346 136 356 120 Z',
    'M58 164 C50 124 50 80 60 40 C78 54 104 84 118 116 C126 136 128 152 124 166 L58 166 Z',
  ],
};

/** เส้นแนวผูกเชือก [x1, y1, x2, y2] — กำหนดตำแหน่งเชือกผูก */
const EYESTAYS = {
  low: [182, 102, 334, 124],
  high: [156, 46, 318, 122],
  runner: [190, 98, 342, 122],
  boot: [168, 42, 312, 114],
};

/** ข้อมูลรูปทรงล้วน (ไม่มี DOM) — [tag, attrs, layer] · layer ใช้ยกชั้นแบบ 3D */
export function sneakerShapes(silhouette = 'low', palette = artPalette('#8B5CF6')) {
  const kind = UPPERS[silhouette] ? silhouette : 'low';
  const sole = SOLES[kind];
  const [x1, y1, x2, y2] = EYESTAYS[kind];
  const shapes = [
    ['ellipse', { cx: 250, cy: 214, rx: 210, ry: 10, fill: 'rgba(0,0,0,0.55)' }, 'shadow'],
    ['path', { d: sole.out, fill: palette.outsole }, 'sole'],
    ['path', { d: sole.mid, fill: palette.midsole }, 'sole'],
    ['path', { d: UPPERS[kind], fill: palette.upper, stroke: palette.rim, 'stroke-width': 1.5 }, 'upper'],
    ...OVERLAYS[kind].map((d) => ['path', { d, fill: palette.overlay }, 'upper']),
    // แนวตะเข็บเหนือพื้น
    ['path', { d: kind === 'runner' ? 'M70 150 L440 144' : `M64 ${kind === 'boot' ? 156 : 160} L440 ${kind === 'boot' ? 156 : 160}`, stroke: palette.stitch, 'stroke-width': 2, 'stroke-dasharray': '6 6', fill: 'none' }, 'detail'],
    // แผงเชือกผูก
    ['path', { d: `M${x1} ${y1} L${x2} ${y2}`, stroke: palette.overlay, 'stroke-width': 18, 'stroke-linecap': 'round', fill: 'none' }, 'detail'],
  ];
  const count = kind === 'high' || kind === 'boot' ? 7 : 5;
  for (let i = 0; i < count; i += 1) {
    const t = (i + 0.5) / count;
    const cx = x1 + (x2 - x1) * t;
    const cy = y1 + (y2 - y1) * t;
    shapes.push(['path', { d: `M${(cx - 9).toFixed(1)} ${(cy - 7).toFixed(1)} L${(cx + 9).toFixed(1)} ${(cy + 7).toFixed(1)}`, stroke: palette.lace, 'stroke-width': 4, 'stroke-linecap': 'round' }, 'detail']);
  }
  // ปลอกคอหลัง + จุด node ของ Dexsin
  const collar = { low: 'M60 96 C72 88 86 88 98 92', high: 'M56 46 C64 36 78 34 92 35', runner: 'M64 98 C76 90 90 90 104 94', boot: 'M60 40 C70 30 84 28 98 29' }[kind];
  shapes.push(['path', { d: collar, stroke: palette.shade, 'stroke-width': 7, 'stroke-linecap': 'round', fill: 'none' }, 'detail']);
  const node = { low: [86, 140], high: [88, 128], runner: [90, 132], boot: [92, 128] }[kind];
  shapes.push(['circle', { cx: node[0], cy: node[1], r: 9, fill: 'none', stroke: palette.node, 'stroke-width': 2.5 }, 'detail']);
  shapes.push(['circle', { cx: node[0], cy: node[1], r: 3.5, fill: palette.node }, 'detail']);
  return shapes;
}

export const ART_LAYERS = ['shadow', 'sole', 'upper', 'detail'];

/**
 * แปลงรูปทรงเป็นภาพลายเส้นแบบ Editorial (ไอวอรีบนถ่าน) — ใช้กับ Design Direction ใหม่
 * สีของสินค้าแสดงเป็นแผงสีที่ส่วน overlay เท่านั้น เพื่อให้ภาพดูเป็นงานวาดเทคนิคมากกว่าภาพการ์ตูน
 */
export function lineShapes(silhouette = 'low', { hex = '#8B5CF6', ink = '#ECE7DD', paper = '#0D0D0F', accent = '#8B5CF6' } = {}) {
  const base = sneakerShapes(silhouette, artPalette(hex));
  const [x1, y1, x2, y2] = EYESTAYS[UPPERS[silhouette] ? silhouette : 'low'];
  const floor = silhouette === 'runner' ? 160 : silhouette === 'boot' ? 166 : 170;
  const seams = [
    // ตะเข็บแผงข้าง (quarter) และแผงหน้าเท้า (vamp)
    ['path', { d: `M${x1 + 6} ${y1 + 14} C${x1 - 8} ${y1 + 44} ${x1 - 22} ${floor - 26} ${x1 - 32} ${floor}`, fill: 'none', stroke: ink, 'stroke-width': 1, 'stroke-opacity': 0.55, 'data-art': 'ink' }, 'detail'],
    ['path', { d: `M${x2 - 4} ${y2 + 10} C${x2 + 4} ${y2 + 22} ${x2 + 10} ${floor - 14} ${x2 + 16} ${floor}`, fill: 'none', stroke: ink, 'stroke-width': 1, 'stroke-opacity': 0.55, 'data-art': 'ink' }, 'detail'],
  ];
  const drawn = base.map(([tag, attrs, layer], i) => {
    const a = { ...attrs };
    if (layer === 'shadow') return [tag, { ...a, fill: 'rgba(0,0,0,0.6)', 'data-art': 'shadow' }, layer];
    if (tag === 'circle') return [tag, a.fill === 'none' ? { ...a, stroke: accent, 'stroke-width': 1.4 } : { ...a, fill: accent }, layer];
    if (a.stroke && a.fill !== undefined && a.fill === 'none' && a['stroke-width'] >= 7) {
      return [tag, { ...a, stroke: ink, 'stroke-width': 1.1, fill: 'none', 'stroke-opacity': 0.9, 'data-art': 'ink' }, layer]; // collar / eyestay → เส้นคู่
    }
    if (a['stroke-dasharray']) return [tag, { ...a, stroke: ink, 'stroke-opacity': 0.45, 'stroke-width': 0.9, 'stroke-dasharray': '3 4', 'data-art': 'ink' }, layer];
    if (a.stroke && !a.fill) return [tag, { ...a, stroke: ink, 'stroke-width': 1.3, 'data-art': 'ink' }, layer]; // laces
    const isOverlay = layer === 'upper' && i > 3;
    return [tag, {
      d: a.d,
      fill: isOverlay ? hex : paper,
      'fill-opacity': isOverlay ? 0.9 : 1,
      stroke: ink,
      'stroke-width': layer === 'sole' ? 1.2 : 1.5,
      'stroke-linejoin': 'round',
      'data-art': isOverlay ? 'ink' : 'paper ink', // 12.3: ธีมพื้นอ่อนเปลี่ยนสีผ่าน CSS (editorial.css)
    }, layer];
  });
  return [...drawn, ...seams];
}

function buildSvg(shapes, { title = '', className = 'dx-art' } = {}) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', ART_VIEWBOX);
  svg.setAttribute('class', className);
  svg.setAttribute('focusable', 'false');
  if (title) {
    svg.setAttribute('role', 'img');
    const t = document.createElementNS(SVG_NS, 'title');
    t.textContent = title;
    svg.append(t);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }
  for (const [tag, attrs] of shapes) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.append(el);
  }
  return svg;
}

/** ภาพลายเส้น Editorial เป็น <svg> */
export function sneakerLineSvg({ hex, silhouette = 'low', layers = null, title = '', ink, paper, accent } = {}) {
  const shapes = lineShapes(silhouette, { hex: HEX_RE.test(hex || '') ? hex : '#8B5CF6', ink, paper, accent })
    .filter(([, , layer]) => !layers || layers.includes(layer));
  return buildSvg(shapes, { title, className: 'ed-art' });
}

/**
 * สร้าง <svg> ภาพแทนรองเท้า
 * @param {{ hex?: string, family?: string, silhouette?: string, layers?: string[], title?: string }} opts
 *   layers — วาดเฉพาะบางชั้น (ใช้ซ้อนชั้นแบบ 3D ในหน้าสินค้า)
 */
export function sneakerSvg({ hex, family, silhouette = 'low', layers = null, title = '' } = {}) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', ART_VIEWBOX);
  svg.setAttribute('class', 'dx-art');
  svg.setAttribute('focusable', 'false');
  if (title) {
    svg.setAttribute('role', 'img');
    const t = document.createElementNS(SVG_NS, 'title');
    t.textContent = title;
    svg.append(t);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }
  for (const [tag, attrs, layer] of sneakerShapes(silhouette, artPalette(hex, family))) {
    if (layers && !layers.includes(layer)) continue;
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.append(el);
  }
  return svg;
}

/** สำหรับเรนเดอร์ตัวอย่างใน Node (ไม่ใช้ในหน้าเว็บ) */
export function sneakerMarkup({ hex, family, silhouette = 'low', size = 480, line = false } = {}) {
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const body = (line ? lineShapes(silhouette, { hex }) : sneakerShapes(silhouette, artPalette(hex, family)))
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${esc(v)}"`).join(' ')}/>`).join('');
  return `<svg xmlns="${SVG_NS}" viewBox="${ART_VIEWBOX}" width="${size}" height="${size / 2}">${body}</svg>`;
}
