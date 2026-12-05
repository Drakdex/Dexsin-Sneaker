/**
 * public/assets/js/admin/chat.js — /admin/chat Live Chat ฝั่งผู้ดูแล (Phase 13.3)
 *   GET   /api/v1/admin/chat/conversations?status=&q=&page=   รายการ + counts + unread (ทุก 5 วิ)
 *   GET   /api/v1/admin/chat/conversations/:id/messages        ห้องที่เปิด (?after= ทุก 3 วิ · ?before= ประวัติ)
 *   POST  .../messages · POST .../read · PATCH /:id { status: closed | active }
 * เปิดหน้านี้ = ผู้ดูแลออนไลน์ (server บันทึกทุกคำขอ) · แท็บซ่อนหยุด polling
 * 13.4 Socket.IO ('inbox:update') → โหลดรายการ/ห้องทันที และ polling ช้าลงเป็น 30 วิ (ยังบันทึกออนไลน์ < 60 วิ)
 * ข้อความแสดงด้วย h() (textContent) เท่านั้น
 */

import { api } from '../core/api.js';
import { h, qs, render, formatNumber } from '../core/dom.js';
import { toastError } from '../core/ui.js';
import { thaiDateTime } from '../core/commerce.js';
import { initAdmin, pager, setNavBadges } from './shell.js';
import { connectRealtime } from '../core/realtime.js';

const LIST_MS = 5000;
const ROOM_MS = 3000;
const STATUS = { unanswered: 'ยังไม่ตอบ', active: 'กำลังคุย', closed: 'ปิดแล้ว' };
const wrap = qs('[data-chat]');
const roomsBox = qs('[data-chat-rooms]');
const roomBox = qs('[data-chat-room]');
const params = new URLSearchParams(location.search);
const filter = { status: params.get('status') || 'unanswered', q: params.get('q') || '', page: 1 };
const room = { id: Number(params.get('id')) || 0, conv: null, messages: new Map(), lastId: 0, hasMore: false };
let listTimer = null;
let roomTimer = null;
let els = null;
let socket = null;
const LIVE_MS = 30000;
const live = () => !!(socket && socket.connected);
async function ensureSocket() {
  if (socket) return;
  socket = await connectRealtime({
    'inbox:update': ({ conversationId } = {}) => { refreshList(); if (conversationId === room.id) refreshRoom(); },
    connect: () => { refreshList(); refreshRoom(); },
  });
}

const time = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }); };
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);

function syncUrl() {
  const q = new URLSearchParams();
  if (filter.status !== 'unanswered') q.set('status', filter.status);
  if (filter.q) q.set('q', filter.q);
  if (room.id) q.set('id', String(room.id));
  history.replaceState(null, '', `/admin/chat${q.toString() ? `?${q}` : ''}`);
}

// ---------------------------------------------------------------- รายการ
function drawTabs(counts) {
  const tab = (key, label) => h('a', {
    href: `/admin/chat?status=${key}`, 'aria-current': filter.status === key ? 'page' : null,
    on: { click: (ev) => { ev.preventDefault(); filter.status = key; filter.page = 1; syncUrl(); refreshList(); } },
  }, label, key !== 'all' && counts[key] ? ` (${formatNumber(counts[key])})` : '');
  render(qs('[data-chat-tabs]'), ...Object.entries(STATUS).map(([k, l]) => tab(k, l)), tab('all', 'ทั้งหมด'));
}
function roomItem(c) {
  const preview = c.lastMessage ? `${c.lastMessage.from === 'admin' ? 'ร้าน: ' : ''}${c.lastMessage.body}` : '';
  return h('li', {}, h('button', { type: 'button', 'aria-current': c.id === room.id ? 'true' : null, on: { click: () => openRoom(c.id) } },
    h('span', { class: 'adm-chat__who' }, c.customer.name || '(ไม่มีชื่อ)', c.customer.type === 'guest' ? ' · Guest' : ''),
    h('span', { class: 'adm-chat__when' }, time(c.lastMessageAt)),
    h('span', { class: 'adm-chat__preview' }, preview),
    c.unread ? h('span', { class: 'adm-chat__unread', 'aria-label': `ยังไม่อ่าน ${c.unread}` }, c.unread > 99 ? '99+' : String(c.unread)) : null));
}
async function refreshList() {
  clearTimeout(listTimer);
  if (!document.hidden) {
    try {
      const { data } = await api.get('/api/v1/admin/chat/conversations', { query: { status: filter.status === 'all' ? undefined : filter.status, q: filter.q || undefined, page: filter.page } });
      drawTabs(data.counts);
      render(roomsBox, ...(data.items.length ? data.items.map(roomItem) : [h('li', { class: 'adm-empty' }, filter.q ? 'ไม่พบแชทที่ค้นหา' : 'ไม่มีแชทในสถานะนี้')]));
      pager(qs('[data-chat-pager]'), data.meta, (p) => { filter.page = p; refreshList(); });
      setNavBadges({ chat: data.counts.unanswered });
      document.title = `${data.unread ? `(${data.unread}) ` : ''}Live Chat — Dexsin Admin`;
      if (data.realtime) ensureSocket();
    } catch (e) { if (!roomsBox.children.length || roomsBox.textContent === 'กำลังโหลด…') render(roomsBox, h('li', { class: 'adm-empty' }, 'โหลดรายการไม่สำเร็จ — จะลองใหม่อัตโนมัติ')); }
  }
  listTimer = setTimeout(refreshList, live() ? LIVE_MS : LIST_MS);
}

// ---------------------------------------------------------------- ห้อง
function bubble(m) {
  const meta = m.from === 'admin'
    ? `${m.adminName || 'ร้าน'} · ${time(m.createdAt)}${m.pending ? ' · กำลังส่ง…' : room.conv && m.id <= room.conv.customerReadUpTo ? ' · ลูกค้าอ่านแล้ว' : ''}`
    : time(m.createdAt);
  return h('div', { class: ['adm-chat__msg', `adm-chat__msg--${m.from}`] }, h('p', { class: 'adm-chat__bubble' }, m.body), h('span', { class: 'adm-chat__meta', title: thaiDateTime(m.createdAt) }, meta));
}
function drawMessages({ keepScroll = false } = {}) {
  const log = els.log;
  const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  const prev = log.scrollHeight;
  const list = [...room.messages.values()].sort((a, b) => (a.id || Infinity) - (b.id || Infinity) || a.seq - b.seq);
  render(log, room.hasMore ? els.more : null, ...list.map(bubble));
  if (keepScroll) log.scrollTop = log.scrollHeight - prev;
  else if (nearBottom || els.first) { log.scrollTop = log.scrollHeight; els.first = false; }
}
function drawHead() {
  const c = room.conv;
  const closed = c.status === 'closed';
  render(els.head,
    h('button', { class: 'ed-btn ed-btn--line ed-btn--sm adm-chat__back', type: 'button', on: { click: closeRoom } }, '‹ รายการ'),
    h('div', {}, h('h2', {}, c.customer.name || '(ไม่มีชื่อ)'),
      h('p', { class: 'ed-caption' }, c.customer.type === 'member' ? 'สมาชิก · ' : 'Guest · ', c.customer.email || '',
        c.customer.memberId ? [' · ', h('a', { class: 'ed-link', href: `/admin/member?id=${c.customer.memberId}` }, 'ดูบัญชีสมาชิก')] : null,
        ` · ${STATUS[c.status]}`)),
    h('div', { class: 'adm-chat__actions' },
      h('button', { class: 'ed-btn ed-btn--line ed-btn--sm', type: 'button', on: { click: () => setStatus(closed ? 'active' : 'closed') } }, closed ? 'เปิดแชทอีกครั้ง' : 'ปิดแชท')));
}
let seq = 0;
function upsert(m) { room.messages.set(`s${m.id}`, { ...m, seq: seq += 1 }); if (m.id > room.lastId) room.lastId = m.id; }

async function markRead() {
  const last = [...room.messages.values()].filter((m) => m.from === 'customer' && m.id).reduce((a, m) => Math.max(a, m.id), 0);
  if (!last || document.hidden || room.conv.unread === 0) return;
  try { const { data } = await api.post(`/api/v1/admin/chat/conversations/${room.id}/read`, { lastId: last }); room.conv = data.conversation; } catch { /* รอบถัดไป */ }
}
async function refreshRoom() {
  clearTimeout(roomTimer);
  if (!room.id) return;
  if (!document.hidden) {
    try {
      const { data } = await api.get(`/api/v1/admin/chat/conversations/${room.id}/messages`, { query: room.lastId ? { after: room.lastId } : {} });
      if (!room.lastId) room.hasMore = data.hasMore;
      room.conv = data.conversation;
      data.messages.forEach(upsert);
      drawHead();
      drawMessages();
      await markRead();
    } catch (e) {
      if (e && e.status === 404) { closeRoom(); return; }
    }
  }
  roomTimer = setTimeout(refreshRoom, live() ? LIVE_MS : ROOM_MS);
}
async function openRoom(id) {
  clearTimeout(roomTimer);
  Object.assign(room, { id, conv: null, messages: new Map(), lastId: 0, hasMore: false });
  syncUrl();
  wrap.classList.add('is-room');
  const text = h('textarea', { class: 'ed-input', rows: '2', maxlength: '1000', placeholder: 'พิมพ์คำตอบ… (Enter ส่ง · Shift+Enter ขึ้นบรรทัด)', 'aria-label': 'คำตอบ', id: 'chat-reply' });
  const send = h('button', { class: 'ed-btn ed-btn--sm', type: 'submit' }, 'ส่ง');
  const form = h('form', { class: 'adm-chat__form', novalidate: true, on: { submit: (ev) => { ev.preventDefault(); reply(); } } }, text, send);
  text.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); form.requestSubmit(); } });
  const more = h('button', { class: 'ed-btn ed-btn--line ed-btn--sm adm-chat__more', type: 'button', on: { click: loadOlder } }, 'โหลดข้อความก่อนหน้า');
  els = { head: h('div', { class: 'adm-chat__head' }, h('p', { class: 'adm-muted' }, 'กำลังโหลด…')), log: h('div', { class: 'adm-chat__log', role: 'log', 'aria-live': 'polite' }), text, send, more, first: true };
  render(roomBox, els.head, els.log, form);
  for (const b of roomsBox.querySelectorAll('button[aria-current]')) b.removeAttribute('aria-current');
  await refreshRoom();
  text.focus();
}
function closeRoom() {
  clearTimeout(roomTimer);
  room.id = 0;
  syncUrl();
  wrap.classList.remove('is-room');
  render(roomBox, h('p', { class: 'adm-chat__placeholder adm-muted' }, 'เลือกแชทจากรายการ'));
  refreshList();
}
async function loadOlder() {
  const oldest = [...room.messages.values()].filter((m) => m.id).reduce((a, m) => Math.min(a, m.id), Infinity);
  try {
    const { data } = await api.get(`/api/v1/admin/chat/conversations/${room.id}/messages`, { query: { before: oldest } });
    data.messages.forEach(upsert);
    room.hasMore = data.hasMore;
    drawMessages({ keepScroll: true });
  } catch (e) { toastError(e, 'โหลดประวัติไม่สำเร็จ'); }
}
async function reply() {
  const body = els.text.value.trim();
  if (!body) { els.text.focus(); return; }
  const key = `p${seq += 1}`;
  room.messages.set(key, { id: 0, from: 'admin', body, createdAt: new Date().toISOString(), pending: true, seq });
  els.text.value = '';
  drawMessages();
  els.log.scrollTop = els.log.scrollHeight;
  els.send.disabled = true;
  try {
    const { data } = await api.post(`/api/v1/admin/chat/conversations/${room.id}/messages`, { body, clientMsgId: newId() });
    room.messages.delete(key);
    upsert(data.message);
    room.conv = data.conversation;
    drawHead();
  } catch (e) {
    room.messages.delete(key);
    els.text.value = body;
    toastError(e, 'ส่งข้อความไม่สำเร็จ');
  } finally {
    els.send.disabled = false;
    drawMessages();
    els.text.focus();
  }
  refreshList();
}
async function setStatus(status) {
  try {
    const { data } = await api.patch(`/api/v1/admin/chat/conversations/${room.id}`, { status });
    room.conv = data.conversation;
    drawHead();
    refreshList();
  } catch (e) { toastError(e); }
}

// ---------------------------------------------------------------- เริ่ม
qs('[data-chat-search]').addEventListener('submit', (ev) => {
  ev.preventDefault();
  filter.q = qs('#chat-q').value.trim();
  filter.status = filter.q ? 'all' : filter.status;
  filter.page = 1;
  syncUrl();
  refreshList();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshList(); refreshRoom(); } });

initAdmin('chat').then((user) => {
  if (!user) return;
  qs('#chat-q').value = filter.q;
  refreshList();
  if (room.id) openRoom(room.id);
});

export { refreshList, refreshRoom };
