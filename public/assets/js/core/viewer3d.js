/**
 * public/assets/js/core/viewer3d.js — Phase 12.4 ดูสินค้าแบบ 3D (โหลดเมื่อผู้ใช้กด "ดูแบบ 3D" เท่านั้น)
 * ---------------------------------------------------------------------------
 * - three.js r170 เก็บในโปรเจกต์ (public/assets/vendor/three — script-src 'self', ไม่ใช้ CDN / import map / eval)
 * - ยังไม่มีไฟล์โมเดลจริงของแต่ละรุ่น (เจ้าของเลือก 5 ธ.ค. 2026) → สร้างรองเท้า 3D จากโค้ดตาม "ประเภท"
 *   (low / high / runner / boot จาก silhouetteFor) และสีที่เลือก — เป็น "โมเดล 3D ตัวอย่าง" ไม่ใช่รูปทรงจริงของรุ่น
 *   หน้าเว็บต้องติดป้ายนี้เสมอ (CLAUDE.md ข้อ 4) · อนาคตมีไฟล์ .glb: เพิ่ม source แบบ 'gltf' ใน buildModel() ได้ที่เดียว
 * - หมุน 360° (ลากเมาส์/นิ้ว, ลูกศร) · ซูม (ล้อเมาส์, สองนิ้ว, ปุ่ม +/−) · รีเซ็ตมุมมอง · reduced-motion = ไม่หมุนเอง
 * - วาดเฉพาะเมื่อมีการเปลี่ยน (หรือหมุนเอง) · หยุดเมื่อพ้นจอ/แท็บซ่อน · dispose() คืนหน่วยความจำ GPU ทั้งหมด
 */

import * as THREE from '../../vendor/three/three.module.min.js';

// ---------------------------------------------------------------- รูปทรงตามประเภท (หน่วย: ความยาวรองเท้า = 1)
// h = ความสูงของ upper ตามแนวยาว [x, h] จากส้น (-0.5) ถึงปลายเท้า (0.5) · opening = ช่องใส่เท้า
export const SHAPES = Object.freeze({
  low: { sole: 0.055, out: 0.02, width: 0.19, h: [[-0.5, 0.25], [-0.42, 0.28], [-0.2, 0.28], [-0.1, 0.24], [0.1, 0.19], [0.3, 0.15], [0.5, 0.1]], opening: [-0.42, -0.17] },
  runner: { sole: 0.085, out: 0.016, width: 0.18, h: [[-0.5, 0.23], [-0.42, 0.26], [-0.22, 0.25], [-0.1, 0.21], [0.1, 0.17], [0.3, 0.13], [0.5, 0.08]], opening: [-0.42, -0.19] },
  high: { sole: 0.06, out: 0.022, width: 0.195, h: [[-0.5, 0.45], [-0.4, 0.5], [-0.22, 0.5], [-0.12, 0.42], [0.05, 0.24], [0.3, 0.16], [0.5, 0.1]], opening: [-0.4, -0.2] },
  boot: { sole: 0.07, out: 0.04, width: 0.205, h: [[-0.5, 0.49], [-0.4, 0.54], [-0.2, 0.54], [-0.1, 0.46], [0.05, 0.27], [0.3, 0.18], [0.5, 0.12]], opening: [-0.4, -0.19] },
});
// ความกว้างตามแนวยาว (สัดส่วนของ width): ส้นแคบ เอวคอด หน้าเท้ากว้าง
const FOOT = [[-0.5, 0.78], [-0.3, 0.86], [-0.05, 0.8], [0.2, 1], [0.35, 0.97], [0.5, 0.72]];

const smooth = (t) => t * t * (3 - 2 * t);
function interp(points, x) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x <= x1) { const [x0, y0] = points[i - 1]; return y0 + (y1 - y0) * smooth((x - x0) / (x1 - x0)); }
  }
  return points[points.length - 1][1];
}
const endRound = (x, p) => Math.max(0, 1 - Math.abs(2 * x) ** p) ** (1 / p); // 1 กลางเท้า → 0 ที่ปลาย
const halfWidth = (spec, x) => spec.width * interp(FOOT, x) * endRound(x, 4);
const upperHeight = (spec, x) => interp(spec.h, x) * endRound(x, 10);

/** ผิวโค้งแบบ loft: ตัดขวางทุกช่วง x เป็นโค้งครึ่งวงรีจากข้างหนึ่งข้ามหลังเท้าไปอีกข้าง */
// fade: ปลายด้านที่ชิ้นทับ (หัว/ส้น) ค่อย ๆ จมลงผิว upper → รอยต่อโค้งตามผิว ไม่ใช่ขอบตัดเหลี่ยม
function loftGeometry(spec, { from = -0.5, to = 0.5, base, scaleW = 1, scaleH = 1, nx = 72, nt = 36, fade = null }) {
  const pos = [];
  const idx = [];
  for (let i = 0; i <= nx; i++) {
    const x = from + (to - from) * (i / nx);
    const u = i / nx;
    const k = fade ? smooth(Math.min(1, (fade === 'start' ? u : 1 - u) / 0.35)) : 1;
    const w = halfWidth(spec, x) * 0.96 * (0.97 + (scaleW - 0.97) * k);
    const hh = upperHeight(spec, x) * (scaleH >= 1 ? 0.97 + (scaleH - 0.97) * k : scaleH);
    for (let j = 0; j <= nt; j++) {
      const t = Math.PI * (j / nt);
      const s = Math.sin(t) ** 0.55;              // ข้างตั้ง หลังเท้ามน
      const y = base + hh * s;
      const z = w * Math.cos(t) * (1 - 0.22 * s);  // ด้านบนแคบลงเหมือนทรงเท้า
      pos.push(x, y, z);
    }
  }
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nt; j++) {
      const a = i * (nt + 1) + j;
      const b = a + nt + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** พื้นรองเท้า: รูปรอยเท้าดันขึ้นเป็นแผ่นหนา ขอบมน */
function soleGeometry(spec, { flare, thickness, y0 }) {
  const shape = new THREE.Shape();
  const n = 60;
  for (let i = 0; i <= n; i++) {
    const x = -0.5 + i / n;
    const z = halfWidth(spec, x) * flare;
    if (i === 0) shape.moveTo(x, z); else shape.lineTo(x, z);
  }
  for (let i = n; i >= 0; i--) { const x = -0.5 + i / n; shape.lineTo(x, -halfWidth(spec, x) * flare); }
  const bevel = Math.min(0.014, thickness / 3);
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, thickness - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0 + bevel, 0);
  g.computeVertexNormals();
  return g;
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256; // วงกลมจางหมดก่อนถึงขอบ (แผ่นยืดเป็นวงรี) — ไม่มีขอบแข็งบนพื้นสีอ่อน
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 126);
  g.addColorStop(0, 'rgba(0,0,0,0.5)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.18)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

const luminance = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; // ค่า linear

/** สร้างกลุ่ม mesh ของรองเท้า + คืนฟังก์ชันเปลี่ยนสี */
function buildModel(silhouette, hex) {
  const spec = SHAPES[silhouette] || SHAPES.low;
  const isBoot = silhouette === 'boot';
  const group = new THREE.Group();
  const base = spec.out + spec.sole;
  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.02, ...extra });

  const upperMat = mat('#8B5CF6', { roughness: isBoot ? 0.85 : 0.55 });
  const accentMat = mat('#8B5CF6', { roughness: 0.5 });
  const laceMat = mat('#F4F1EC', { roughness: 0.8 });
  const parts = [
    new THREE.Mesh(soleGeometry(spec, { flare: 1.08, thickness: spec.out, y0: 0 }), mat(isBoot ? '#2A211A' : silhouette === 'runner' ? '#2B2633' : '#D9D2C5', { roughness: 0.9 })),
    new THREE.Mesh(soleGeometry(spec, { flare: 1.05, thickness: spec.sole, y0: spec.out }), mat(isBoot ? '#3B2A1E' : '#F2EFE9', { roughness: 0.7 })),
    new THREE.Mesh(loftGeometry(spec, { base }), upperMat),
    new THREE.Mesh(loftGeometry(spec, { from: 0.2, to: 0.5, base, scaleW: 1.03, scaleH: 1.025, nx: 36, fade: 'start' }), accentMat), // หัวรองเท้า
    new THREE.Mesh(loftGeometry(spec, { from: -0.5, to: -0.22, base, scaleW: 1.035, scaleH: 0.7, nx: 36, fade: 'end' }), accentMat), // แผ่นหุ้มส้น
  ];

  // ช่องใส่เท้า (ซับในสีเข้ม) บนสันด้านบนของส่วนข้อ
  const [o0, o1] = spec.opening;
  const oc = (o0 + o1) / 2;
  const lining = new THREE.Mesh(new THREE.CircleGeometry(1, 40), mat('#151019', { roughness: 1, side: THREE.DoubleSide }));
  lining.rotation.x = -Math.PI / 2;
  lining.scale.set((o1 - o0) / 2, halfWidth(spec, oc) * 0.55, 1);
  lining.position.set(oc, base + upperHeight(spec, oc) + 0.003, 0);
  parts.push(lining);

  // เชือก: แท่งบางพาดขวางหลังเท้า เอียงตามความชัน
  const throat = o1 + 0.03;
  for (let k = 0; k < 6; k++) {
    const x = throat + k * ((0.2 - throat) / 5);
    const y = base + upperHeight(spec, x) - 0.004; // ฝังครึ่งหนึ่งในผิว ไม่ลอย
    const slope = (upperHeight(spec, x + 0.01) - upperHeight(spec, x - 0.01)) / 0.02;
    const lace = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.012, halfWidth(spec, x) * 0.62), laceMat);
    lace.position.set(x, y, 0);
    lace.rotation.z = Math.atan(slope);
    parts.push(lace);
  }
  // ลิ้นรองเท้า + หูดึงส้น
  const tx = o1 + 0.01;
  const tSlope = (upperHeight(spec, tx + 0.01) - upperHeight(spec, tx - 0.01)) / 0.02;
  const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, halfWidth(spec, tx) * 0.5), accentMat);
  tongue.position.set(tx, base + upperHeight(spec, tx) + 0.004, 0);
  tongue.rotation.z = Math.atan(tSlope) + 0.5; // ลิ้นยกขึ้นเล็กน้อยจากหลังเท้า
  const tab = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.06, 0.045), accentMat);
  tab.position.set(-0.47, base + upperHeight(spec, -0.47) - 0.012, 0);
  parts.push(tongue, tab);

  for (const p of parts) group.add(p);

  // เงาบนพื้น (ไม่ใช้ shadow map — เบากว่า)
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.62), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.001;
  group.add(shadow);

  const setColor = (value) => {
    const c = new THREE.Color(/^#[0-9a-f]{6}$/i.test(value || '') ? value : '#8B5CF6');
    upperMat.color.copy(c);
    const light = luminance(c) > 0.45;
    accentMat.color.copy(c).lerp(new THREE.Color(light ? '#3A3340' : '#FFFFFF'), light ? 0.16 : 0.22);
    laceMat.color.set(light ? '#CFC8BE' : '#F4F1EC');
  };
  setColor(hex);
  const top = base + Math.max(...spec.h.map(([, v]) => v));
  return { group, setColor, center: new THREE.Vector3(0, top * 0.48, 0) };
}

// ---------------------------------------------------------------- ตัวดู
const VIEW = Object.freeze({ yaw: 0.42, pitch: 0.3, zoom: 1 });
const ZOOM_MIN = 0.65;
const ZOOM_MAX = 2.2;

/**
 * @param {HTMLElement} container กล่องที่มีขนาดแน่นอน (canvas เต็มกล่อง)
 * @param {{ silhouette: string, hex?: string, label: string, reducedMotion?: boolean }} opts
 */
export function createSneakerViewer(container, { silhouette, hex, label, reducedMotion = false }) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch (cause) {
    const error = new Error('อุปกรณ์หรือเบราว์เซอร์นี้ไม่รองรับ WebGL');
    error.code = 'NO_WEBGL';
    error.cause = cause;
    throw error;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = 'pd-3d__canvas';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-roledescription', 'ตัวดูโมเดล 3D');
  canvas.setAttribute('aria-label', `${label} — ลากหรือกดลูกศรเพื่อหมุน 360 องศา · ล้อเมาส์ สองนิ้ว หรือปุ่ม + − เพื่อซูม · ปุ่ม 0 เพื่อรีเซ็ตมุมมอง`);
  container.prepend(canvas);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2035, 1.25));
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(2, 3, 2.5);
  const rim = new THREE.DirectionalLight(0xa855f7, 1.4); // แสงม่วงจากด้านหลัง (โทนแบรนด์ ไม่มีน้ำเงิน)
  rim.position.set(-2.5, 1.2, -2);
  const fill = new THREE.DirectionalLight(0xffffff, 0.5);
  fill.position.set(-1, 0.5, 3);
  scene.add(key, rim, fill);

  const model = buildModel(silhouette, hex);
  scene.add(model.group);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
  const view = { ...VIEW };
  let auto = !reducedMotion;
  let baseDist = 2.4;

  const applyCamera = () => {
    const d = baseDist / view.zoom;
    const t = model.center;
    camera.position.set(t.x + d * Math.cos(view.pitch) * Math.sin(view.yaw), t.y + d * Math.sin(view.pitch), t.z + d * Math.cos(view.pitch) * Math.cos(view.yaw));
    camera.lookAt(t);
    container.dataset.yaw = view.yaw.toFixed(3);
    container.dataset.pitch = view.pitch.toFixed(3);
    container.dataset.zoom = view.zoom.toFixed(3);
  };

  // ---- วาดเมื่อจำเป็น
  let raf = 0;
  let last = 0;
  let dirty = true;
  let visible = true;
  const loop = (now) => {
    raf = 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (auto) { view.yaw += dt * 0.35; dirty = true; }
    if (dirty) { applyCamera(); renderer.render(scene, camera); dirty = false; }
    if (visible && auto) raf = requestAnimationFrame(loop); else last = 0;
  };
  const request = () => { dirty = true; if (!raf && visible) raf = requestAnimationFrame(loop); };
  const stopAuto = () => { if (auto) { auto = false; container.dataset.auto = 'false'; } };
  container.dataset.auto = String(auto);

  const resize = () => {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // ให้รองเท้าพอดีกรอบทั้งจอกว้างและจอแคบ
    baseDist = Math.max(2.1, 1.35 / (2 * Math.tan(THREE.MathUtils.degToRad(15)) * camera.aspect));
    camera.updateProjectionMatrix();
    request();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) request(); });
  io.observe(container);
  const onVisibility = () => { visible = !document.hidden; if (visible) request(); };
  document.addEventListener('visibilitychange', onVisibility);

  // ---- ควบคุม: ลาก (หมุน), สองนิ้ว (ซูม), ล้อเมาส์, คีย์บอร์ด
  const clampPitch = (p) => Math.min(1.25, Math.max(-0.12, p));
  const setZoom = (z) => { view.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)); request(); };
  const pointers = new Map();
  let pinch = 0;
  const distance = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const onDown = (e) => {
    stopAuto();
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) pinch = distance();
    container.classList.add('is-dragging');
  };
  const onMove = (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (pointers.size === 1) {
      view.yaw -= (e.clientX - p.x) * 0.009;
      view.pitch = clampPitch(view.pitch + (e.clientY - p.y) * 0.006);
      p.x = e.clientX; p.y = e.clientY;
      request();
    } else if (pointers.size === 2) {
      p.x = e.clientX; p.y = e.clientY;
      const d = distance();
      if (pinch > 0) setZoom(view.zoom * (d / pinch));
      pinch = d;
    }
  };
  const onUp = (e) => {
    pointers.delete(e.pointerId);
    pinch = pointers.size === 2 ? distance() : 0;
    if (!pointers.size) container.classList.remove('is-dragging');
  };
  const onWheel = (e) => { e.preventDefault(); stopAuto(); setZoom(view.zoom * Math.exp(-e.deltaY * 0.0015)); };
  const onKey = (e) => {
    const step = { ArrowLeft: [0.2, 0], ArrowRight: [-0.2, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }[e.key];
    if (step) { e.preventDefault(); stopAuto(); view.yaw += step[0]; view.pitch = clampPitch(view.pitch + step[1]); request(); return; }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); stopAuto(); setZoom(view.zoom * 1.2); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); stopAuto(); setZoom(view.zoom / 1.2); }
    else if (e.key === '0') { e.preventDefault(); api.reset(); }
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('keydown', onKey);

  const api = {
    canvas,
    setColor(value) { model.setColor(value); request(); },
    zoomBy(f) { stopAuto(); setZoom(view.zoom * f); },
    reset() { stopAuto(); Object.assign(view, VIEW); request(); },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      disposeGroup(model.group);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
  resize();
  return api;
}

function disposeGroup(group) {
  group.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
  });
}
