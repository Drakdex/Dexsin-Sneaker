/**
 * public/assets/js/admin/charts.js — ตัวช่วยกราฟของแผงผู้ดูแล (Phase 9) บน Chart.js 4.4.9 (ไฟล์ local /assets/vendor)
 *   loadChartJs()                 โหลดไลบรารีครั้งแรกที่ต้องใช้ (หน้าอื่นไม่โหลด) · CSP script-src 'self' ผ่าน
 *   lineChart(canvas, opts)       เส้นเดียว (เช่น รายได้) — เส้น ivory 2px + เส้นแนวตั้งตาม hover
 *   barChart(canvas, opts)        แท่งเดียว (เช่น จำนวนคำสั่งซื้อ) — แท่งบาง มุมบนโค้ง 4px ชิดฐาน
 *   opts: { labels, titles, values, format, name }  titles = ข้อความหัว tooltip ต่อจุด · format = ฟังก์ชันแสดงค่า
 * หลักการ: หนึ่งกราฟหนึ่งแกน (ไม่ใช้ 2 แกน y) · สีจาก token ของ Design System v2 · grid เส้นบาง ·
 *          เคารพ prefers-reduced-motion · เรียกซ้ำกับ canvas เดิม = อัปเดตข้อมูล (ไม่กะพริบ)
 * กราฟเป็นส่วนเสริม — ทุกกราฟต้องมีตารางข้อมูลคู่กันในหน้า (ผู้ใช้ screen reader / พิมพ์)
 */

import { prefersReducedMotion } from '../core/dom.js';

const SRC = '/assets/vendor/chart.umd.min.js';
let loading = null;

export function loadChartJs() {
  if (window.Chart) return Promise.resolve(window.Chart);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SRC;
      s.addEventListener('load', () => (window.Chart ? resolve(window.Chart) : reject(new Error('โหลดไลบรารีกราฟไม่สำเร็จ'))));
      s.addEventListener('error', () => { loading = null; s.remove(); reject(new Error('โหลดไลบรารีกราฟไม่สำเร็จ')); });
      document.head.append(s);
    });
  }
  return loading;
}

function theme() {
  const css = getComputedStyle(document.documentElement);
  const t = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  return {
    ivory: t('--ed-ivory', '#ECE7DD'), bone: t('--ed-bone', '#C4BDB0'), stone: t('--ed-stone', '#8F8A81'),
    graphite: t('--ed-graphite', '#151518'), carbon: t('--ed-carbon', '#060607'),
    line: t('--ed-line', 'rgba(236,231,221,0.10)'), lineStrong: t('--ed-line-strong', 'rgba(236,231,221,0.28)'),
    purple: t('--ed-purple', '#8B5CF6'), lilac: t('--ed-lilac', '#E9D5FF'), ink: t('--ed-purple-ink', '#C4B5FD'),
    font: t('--ed-body', 'system-ui, sans-serif'),
  };
}

/** พื้นใต้เส้นกราฟ: ม่วงจางไล่ลงจนโปร่ง (canvas gradient — ไม่เกี่ยวกับ CSP) */
function areaFill(ctx) {
  const { chart } = ctx;
  const area = chart.chartArea;
  if (!area) return 'transparent';
  const g = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
  g.addColorStop(0, 'rgba(139, 92, 246, 0.32)');
  g.addColorStop(1, 'rgba(139, 92, 246, 0)');
  return g;
}

/** เส้นแนวตั้งบาง ๆ ที่จุดที่ชี้อยู่ (crosshair) */
const crosshair = {
  id: 'dxCrosshair',
  afterDatasetsDraw(chart, _args, opts) {
    const active = chart.tooltip && chart.tooltip.getActiveElements();
    if (!active || !active.length) return;
    const { ctx, chartArea } = chart;
    const x = active[0].element.x;
    ctx.save();
    ctx.strokeStyle = opts.color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.stroke();
    ctx.restore();
  },
};

function baseOptions(c, { titles, format }) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: prefersReducedMotion() ? false : { duration: 350 },
    interaction: { mode: 'index', intersect: false },
    layout: { padding: { top: 8, right: 8 } },
    plugins: {
      legend: { display: false }, // กราฟชุดเดียว — หัวข้อกราฟบอกชื่อแล้ว
      tooltip: {
        backgroundColor: c.graphite, borderColor: c.lineStrong, borderWidth: 1, padding: 10, cornerRadius: 4,
        titleColor: c.ivory, bodyColor: c.bone, displayColors: false,
        titleFont: { family: c.font, weight: '500', size: 13 }, bodyFont: { family: c.font, size: 13 },
        callbacks: {
          title: (items) => (items.length ? titles[items[0].dataIndex] : ''),
          label: (item) => format(item.parsed.y),
        },
      },
      dxCrosshair: { color: c.lineStrong },
    },
    scales: {
      x: {
        grid: { display: false }, border: { color: c.line },
        ticks: { color: c.stone, font: { family: c.font, size: 12 }, maxRotation: 0, autoSkip: true, autoSkipPadding: 16 },
      },
      y: {
        beginAtZero: true, grid: { color: c.line, drawTicks: false }, border: { display: false },
        ticks: { color: c.stone, font: { family: c.font, size: 12 }, padding: 8, maxTicksLimit: 5, precision: 0, callback: (v) => format(v, true) },
      },
    },
  };
}

const charts = new WeakMap();

async function draw(canvas, type, opts, dataset) {
  const Chart = await loadChartJs();
  const existing = charts.get(canvas);
  if (existing) {
    existing.data.labels = opts.labels;
    existing.data.datasets[0].data = opts.values;
    existing.options.plugins.tooltip.callbacks.title = (items) => (items.length ? opts.titles[items[0].dataIndex] : '');
    existing.update();
    return existing;
  }
  const c = theme();
  const chart = new Chart(canvas, {
    type,
    data: { labels: opts.labels, datasets: [{ label: opts.name, data: opts.values, ...dataset(c) }] },
    options: baseOptions(c, opts),
    plugins: type === 'line' ? [crosshair] : [],
  });
  charts.set(canvas, chart);
  return chart;
}

/** ทิ้งกราฟของ canvas ที่กำลังจะถูกแทนที่ (รายงาน 9.2 สร้างมุมมองใหม่ทุกครั้งที่โหลด) */
export function destroyChart(canvas) {
  const chart = canvas && charts.get(canvas);
  if (chart) { chart.destroy(); charts.delete(canvas); }
}

export function lineChart(canvas, opts) {
  return draw(canvas, 'line', opts, (c) => ({
    borderColor: c.ink, borderWidth: 2, cubicInterpolationMode: 'monotone', fill: 'origin', backgroundColor: areaFill,
    pointRadius: opts.values.length <= 16 ? 3 : 0, pointBackgroundColor: c.lilac, pointBorderWidth: 0,
    pointHoverRadius: 5, pointHoverBackgroundColor: c.lilac, pointHoverBorderColor: c.purple, pointHoverBorderWidth: 2, pointHitRadius: 14,
  }));
}

export function barChart(canvas, opts) {
  return draw(canvas, 'bar', opts, (c) => ({
    backgroundColor: c.purple, hoverBackgroundColor: c.ink,
    borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'start',
    maxBarThickness: 28, categoryPercentage: 0.8, barPercentage: 0.9,
  }));
}
