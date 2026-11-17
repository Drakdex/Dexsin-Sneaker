/**
 * public/assets/js/core/particles.js
 * ---------------------------------------------------------------------------
 * ฉากหลัง particle แสง neon บน <canvas>
 *   - วาด sprite แสงไว้ล่วงหน้าครั้งเดียว (ไม่ใช้ shadowBlur ทุกเฟรม → ลื่นบนมือถือ)
 *   - รองรับจอความละเอียดสูง (จำกัด DPR ที่ 2)
 *   - หยุดวาดเมื่อสลับแท็บ / ไม่ทำงานในโหมดลดการเคลื่อนไหว
 *   - warp(): อนุภาคพุ่งออกจากกลางจอ ใช้ตอน transition
 */

const COLORS = ['168, 85, 247', '139, 92, 246', '196, 181, 253', '255, 255, 255'];

function makeSprite(rgb) {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, `rgba(${rgb}, 1)`);
  grad.addColorStop(0.18, `rgba(${rgb}, 0.85)`);
  grad.addColorStop(0.45, `rgba(${rgb}, 0.18)`);
  grad.addColorStop(1, `rgba(${rgb}, 0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ count: (w:number,h:number)=>number, colors?: string[] }} options  colors = "r, g, b" (ตัวสุดท้ายใช้เป็นประกายสีขาว)
 */
export function createParticleField(canvas, { count, colors = COLORS }) {
  const ctx = canvas.getContext('2d', { alpha: true });
  const sprites = colors.map(makeSprite);
  const accent = sprites.length - 1;
  let w = 0; let h = 0; let dpr = 1;
  let particles = [];
  let raf = 0;
  let running = false;
  let intensity = 0.35;     // 0–1 ความสว่างรวม (เพิ่มตอนรองเท้าปรากฏ)
  let targetIntensity = 0.35;
  let warpUntil = 0;
  let last = 0;

  const rand = (a, b) => a + Math.random() * (b - a);
  function spawn(p = {}, anywhere = true) {
    p.x = rand(0, w);
    p.y = anywhere ? rand(0, h) : h + rand(0, 40);
    p.r = rand(0.6, 2.4);
    p.vx = rand(-0.08, 0.08);
    p.vy = -rand(0.12, 0.55);
    p.tw = rand(0, Math.PI * 2);
    p.tws = rand(0.6, 1.8);
    p.c = Math.random() < 0.12 ? accent : Math.floor(rand(0, accent));
    return p;
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = count(w, h);
    while (particles.length < n) particles.push(spawn());
    particles.length = n;
  }

  function frame(t) {
    const dt = Math.min(48, t - (last || t)) / 16.67;
    last = t;
    intensity += (targetIntensity - intensity) * 0.04;
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    const warp = t < warpUntil;
    const cx = w / 2; const cy = h / 2;
    for (const p of particles) {
      if (warp) {
        const dx = p.x - cx; const dy = p.y - cy;
        const d = Math.hypot(dx, dy) || 1;
        p.x += (dx / d) * 9 * dt; p.y += (dy / d) * 9 * dt;
      } else {
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
      p.tw += 0.03 * p.tws * dt;
      if (p.y < -20 || p.x < -40 || p.x > w + 40 || p.y > h + 60) spawn(p, false);
      const a = (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(p.tw))) * intensity;
      const s = p.r * (warp ? 10 : 7);
      ctx.globalAlpha = Math.min(1, a);
      ctx.drawImage(sprites[p.c], p.x - s / 2, p.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    if (running) raf = requestAnimationFrame(frame);
  }

  function onVisibility() {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (running && !raf) { last = 0; raf = requestAnimationFrame(frame); }
  }

  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);

  return {
    start() { if (running) return; running = true; last = 0; raf = requestAnimationFrame(frame); },
    stop() { running = false; cancelAnimationFrame(raf); raf = 0; },
    setIntensity(v) { targetIntensity = Math.max(0, Math.min(1, v)); },
    warp(ms = 900) { warpUntil = performance.now() + ms; targetIntensity = 1; },
    destroy() {
      this.stop();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
