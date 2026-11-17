/**
 * public/assets/js/admin/members.js — /admin/members รายชื่อสมาชิก (Phase 8.5)
 *   GET /api/v1/admin/members?q=&status=&role=&page=   · คลิกชื่อ → /admin/member?id=
 */

import { api } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { money, thaiDateTime } from '../core/commerce.js';
import { initAdmin, loadFailed, tableMessage, pager, urlFilters } from './shell.js';

const form = qs('[data-mb-filter]');
let list;

async function load() {
  const tbody = qs('[data-mb-rows]');
  tbody.setAttribute('aria-busy', 'true');
  try {
    const { data, meta } = await api.get('/api/v1/admin/members', { query: { ...list.query(), limit: 30 } });
    qs('[data-mb-count]').textContent = `พบ ${formatNumber(meta.total)} บัญชี`;
    if (!data.length) tableMessage(tbody, 'ไม่พบบัญชีตามเงื่อนไขนี้');
    else {
      render(tbody, data.map((m) => h('tr', {},
        h('td', {}, h('a', { class: 'ed-link', href: `/admin/member?${new URLSearchParams({ id: m.id })}` }, m.name), h('br'),
          h('small', { class: 'adm-muted' }, `${m.email}${m.phone ? ` · ${m.phone}` : ''}`)),
        h('td', {}, h('span', { class: 'cx-status', dataset: { state: m.status === 'active' ? 'confirmed' : 'cancelled' } }, m.status === 'active' ? 'ใช้งานได้' : 'ถูกระงับ')),
        h('td', { class: 'is-num' }, formatNumber(m.points)),
        h('td', { class: 'is-num' }, formatNumber(m.orderCount)),
        h('td', { class: 'is-num' }, money(m.spent)),
        h('td', {}, m.lastLoginAt ? thaiDateTime(m.lastLoginAt) : '–', h('br'), h('small', { class: 'adm-muted' }, `สมัคร ${thaiDateTime(m.memberSince)}`)))));
    }
    pager(qs('[data-mb-pager]'), meta, (p) => list.go(p));
  } catch (error) { loadFailed(tbody, error, load); } finally { tbody.removeAttribute('aria-busy'); }
}

if (await initAdmin('members')) {
  list = urlFilters({ form, fields: ['q', 'status', 'role'], defaults: { role: 'member' }, onChange: load });
  qs('[data-mb-reset]').addEventListener('click', () => { form.reset(); list.go(1); });
  load();
}
