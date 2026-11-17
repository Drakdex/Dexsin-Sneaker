/**
 * public/assets/js/pages/about.js — เกี่ยวกับเรา /about (ระบบ 2 About Us)
 *   GET /api/v1/pages/about → sections (page_sections) + team (team_members)
 *   แต่ละส่วนมี state: ready | draft (ติดป้าย "ร่าง") | missing (ติดป้าย "รอข้อมูลจริง")
 *   ทีมงาน / ภาพบรรยากาศร้าน ยังไม่มีข้อมูลจริง → แสดงช่องว่างพร้อมป้าย (ไม่ใส่ข้อมูลแต่งขึ้น)
 *   เนื้อหาแก้ได้จาก Admin (Phase 8)
 */

import { api } from '../core/api.js';
import { h, qs, render } from '../core/dom.js';
import { initSite, loadPublicSettings, isConfigured } from '../core/site.js';
import { initEditorial } from '../core/editorial-motion.js';

initSite();
initEditorial();

const STORY_KEYS = ['concept', 'history', 'origin'];
const main = qs('[data-about]');
const tag = (state) => (state === 'ready' ? null
  : h('span', { class: ['ed-tag', 'ab__tag', state === 'missing' ? 'is-missing' : null] }, state === 'draft' ? 'ร่าง' : 'รอข้อมูลจริง'));
const text = (s) => (s.state === 'missing'
  ? h('p', { class: 'ab__note' }, s.note || 'ร้านยังไม่ได้เพิ่มเนื้อหาส่วนนี้')
  : h('p', { class: 'ab__body' }, s.body));
const placeholder = (message) => h('div', { class: 'ab__placeholder' }, h('p', {}, message), tag('missing'));

function renderAbout({ sections, team }) {
  const story = sections
    .filter((s) => STORY_KEYS.includes(s.key))
    .sort((a, b) => STORY_KEYS.indexOf(a.key) - STORY_KEYS.indexOf(b.key));
  render(qs('[data-ab-story]'), story.length
    ? story.map((s) => h('article', { class: 'ab__chapter' },
      h('h3', { class: 'ab__chapter-title' }, s.title || '', ' ', tag(s.state)),
      text(s),
      s.image ? h('img', { class: 'ab__img', src: s.image.url, alt: s.title || '', loading: 'lazy' }) : null))
    : placeholder('ร้านยังไม่ได้เพิ่มเรื่องราวของร้าน'));

  const highlights = sections.filter((s) => s.key === 'highlight');
  render(qs('[data-ab-highlights]'), highlights.length
    ? highlights.map((s, i) => h('li', { class: 'ab__highlight' },
      h('span', { class: 'ab__no', 'aria-hidden': 'true' }, String(i + 1).padStart(2, '0')),
      h('h3', { class: 'ab__chapter-title' }, s.title || '', ' ', tag(s.state)),
      text(s)))
    : h('li', {}, placeholder('ร้านยังไม่ได้เพิ่มจุดเด่นของร้าน')));

  render(qs('[data-ab-team]'), team.length
    ? h('ul', { class: 'ab__members' }, team.map((m) => h('li', { class: 'ab__member' },
      m.photo
        ? h('img', { class: 'ab__photo', src: m.photo.url, alt: m.name, loading: 'lazy' })
        : h('span', { class: 'ab__photo ab__photo--empty', 'aria-hidden': 'true' }, [...m.name][0] || '•'),
      h('p', { class: 'ab__member-name' }, m.name),
      h('p', { class: 'ed-caption' }, m.role),
      m.bio ? h('p', { class: 'ab__body' }, m.bio) : null)))
    : placeholder('ร้านยังไม่ได้เพิ่มข้อมูลทีมงาน'));

  const gallery = sections.filter((s) => s.key === 'gallery' && s.image);
  render(qs('[data-ab-gallery]'), gallery.length
    ? h('div', { class: 'ab__photos' }, gallery.map((s) => h('figure', {},
      h('img', { src: s.image.url, alt: s.title || 'บรรยากาศร้าน', loading: 'lazy' }),
      s.title ? h('figcaption', { class: 'ed-caption' }, s.title) : null)))
    : placeholder('ภาพบรรยากาศร้าน — รอภาพถ่ายจริงจากร้าน'));

  qs('[data-ab-draft]').hidden = sections.every((s) => s.state === 'ready') && team.length > 0 && gallery.length > 0;
}

async function load() {
  try {
    const [{ data }, settings] = await Promise.all([api.get('/api/v1/pages/about'), loadPublicSettings()]);
    if (isConfigured(settings['store.tagline'])) qs('[data-store-tagline-lead]').textContent = settings['store.tagline'];
    renderAbout(data);
  } catch (error) {
    const retry = h('button', { class: 'ed-link', type: 'button', on: { click: load } }, 'ลองใหม่');
    for (const box of [qs('[data-ab-story]'), qs('[data-ab-team]'), qs('[data-ab-gallery]')]) render(box);
    render(qs('[data-ab-highlights]'));
    render(qs('[data-ab-story]'), h('p', { class: 'ab__empty' }, `โหลดเนื้อหาไม่สำเร็จ: ${error.message} `, retry));
  } finally {
    main.removeAttribute('aria-busy');
  }
}

load();
