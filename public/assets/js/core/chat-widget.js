/**
 * js/core/chat-widget.js — Live Chat ฝั่งลูกค้า (Phase 13.2) · เรียกจาก initSite() ทุกหน้าร้าน (ยกเว้น /checkout)
 * ---------------------------------------------------------------------------
 * ปุ่มลอยมุมขวาล่าง → หน้าต่างแชท · สมาชิกพิมพ์ได้ทันที · Guest กรอกชื่อ/อีเมลครั้งแรก (cookie httpOnly จาก server)
 * รับข้อความใหม่: Socket.IO (13.4, เฉพาะ server ที่รันค้าง) ส่งสัญญาณ → โหลดผ่าน REST ทันที · ไม่มี socket = polling เปิด 4 วิ / ปิด 30 วิ · แท็บซ่อนหยุด
 * ส่งซ้ำได้ปลอดภัย (clientMsgId) · แสดงข้อความด้วย textContent เท่านั้น · ผู้ดูแลไม่เห็นปุ่มนี้ (ตอบที่ /admin/chat)
 */

import { api } from './api.js';
import { h } from './dom.js';
import { getSession } from './session.js';
import { connectRealtime } from './realtime.js';

const OPEN_MS = 4000;
const IDLE_MS = 30000;
const MAX = 1000;
const SVG = 'http://www.w3.org/2000/svg';

const newId = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : `m${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
const clock = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }); };
const errorText = (e) => (e && e.status === 429 ? 'ส่งถี่เกินไป กรุณารอสักครู่' : (e && e.message) || 'ส่งไม่สำเร็จ กรุณาลองใหม่');

function icon() {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8'); svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', 'M4 5h16v11H9l-5 4V5z'); path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

export async function initChatWidget() {
  if (document.querySelector('.dx-chat') || location.pathname.startsWith('/checkout')) return;
  const user = await getSession();
  if (user && user.role === 'admin') return;

  const css = h('link', { rel: 'stylesheet', href: '/assets/css/editorial/chat-widget.css' });
  document.head.append(css);

  // ---------------------------------------------------------------- state
  const state = { open: false, started: !!user, messages: new Map(), lastId: 0, readUpTo: 0, hasMore: false, status: null, loaded: false };
  let timer = null;
  let socket = null; // Socket.IO (null = polling อย่างเดียว)
  let realtime = false;
  const live = () => !!(socket && socket.connected);
  async function ensureSocket() {
    if (socket || !realtime || !state.started) return;
    socket = await connectRealtime({ 'chat:update': () => poll(), connect: () => poll() });
  }

  // ---------------------------------------------------------------- DOM
  const badge = h('span', { class: 'dx-chat__badge', hidden: true, 'aria-hidden': 'true' });
  const fab = h('button', { type: 'button', class: 'dx-chat__fab', 'aria-label': 'แชทกับร้าน', 'aria-expanded': 'false', 'aria-controls': 'dx-chat-panel' }, icon(), badge);
  const presence = h('p', { class: 'dx-chat__presence' }, h('span', { class: 'dx-chat__dot', 'aria-hidden': 'true' }), h('span', {}, 'กำลังตรวจสถานะ…'));
  const closeBtn = h('button', { type: 'button', class: 'dx-chat__close', 'aria-label': 'ปิดหน้าต่างแชท' }, '×');
  const log = h('div', { class: 'dx-chat__log', role: 'log', 'aria-live': 'polite', 'aria-label': 'ข้อความ' });
  const more = h('button', { type: 'button', class: 'dx-chat__more', hidden: true }, 'โหลดข้อความก่อนหน้า');
  const notice = h('p', { class: 'dx-chat__note', hidden: true });
  const list = h('div', { class: 'dx-chat__list' });
  log.append(more, h('p', { class: 'dx-chat__note' }, 'สอบถามสินค้า ไซซ์ คำสั่งซื้อ หรือการจองได้ที่นี่ · ', h('a', { href: '/contact' }, 'ติดต่อทางอื่น')), list, notice);

  const error = h('p', { class: 'dx-chat__error', role: 'alert' });
  const text = h('textarea', { id: 'dx-chat-text', rows: '1', maxlength: String(MAX), placeholder: 'พิมพ์ข้อความ…', 'aria-label': 'ข้อความ' });
  const sendBtn = h('button', { type: 'submit', class: 'dx-chat__send' }, 'ส่ง');
  const nameIn = h('input', { id: 'dx-chat-name', name: 'name', autocomplete: 'name', minlength: '2', maxlength: '150', required: true });
  const emailIn = h('input', { id: 'dx-chat-email', name: 'email', type: 'email', autocomplete: 'email', maxlength: '191', required: true });
  const guestFields = h('div', { class: 'dx-chat__guest', hidden: true },
    h('label', { for: 'dx-chat-name' }, 'ชื่อ'), nameIn,
    h('label', { for: 'dx-chat-email' }, 'อีเมล (ใช้ติดต่อกลับ)'), emailIn,
    h('p', { class: 'dx-chat__hint' }, 'ข้อมูลใช้ตอบแชทนี้เท่านั้น ลบอัตโนมัติเมื่อไม่มีการคุยเกิน 90 วัน · มีบัญชีอยู่แล้ว? ', h('a', { href: `/login?next=${encodeURIComponent(location.pathname)}` }, 'เข้าสู่ระบบ')));
  const form = h('form', { class: 'dx-chat__form', novalidate: true }, guestFields, error, h('div', { class: 'dx-chat__row' }, text, sendBtn));

  const panel = h('section', { id: 'dx-chat-panel', class: 'dx-chat__panel', role: 'dialog', 'aria-label': 'แชทกับ DEXSIN Support', hidden: true },
    h('div', { class: 'dx-chat__head' }, h('div', {}, h('h2', { class: 'dx-chat__title' }, 'DEXSIN Support'), presence), closeBtn),
    log, form);
  const root = h('div', { class: 'dx-chat' }, fab, panel);
  document.body.append(root);

  // ---------------------------------------------------------------- render
  function setPresence(online) {
    presence.classList.toggle('is-online', !!online);
    presence.lastChild.textContent = online ? 'ออนไลน์ · ตอบเร็ว' : 'ออฟไลน์ · ทิ้งข้อความไว้ได้ ร้านจะตอบเมื่อกลับมา';
  }
  function setBadge(n) {
    badge.hidden = !(n > 0);
    badge.textContent = n > 9 ? '9+' : String(n || '');
    fab.setAttribute('aria-label', n > 0 ? `แชทกับร้าน (ข้อความใหม่ ${n})` : 'แชทกับร้าน');
  }
  function metaOf(m) {
    if (m.from !== 'me') return clock(m.createdAt);
    if (m.pending) return 'กำลังส่ง…';
    return `${clock(m.createdAt)} · ${m.id <= state.readUpTo ? 'อ่านแล้ว' : 'ส่งแล้ว'}`;
  }
  function bubble(m) {
    const meta = h('span', { class: ['dx-chat__meta', m.failed && 'is-failed'] });
    if (m.failed) meta.append(`ส่งไม่สำเร็จ · `, h('button', { type: 'button', class: 'dx-chat__retry', on: { click: () => retry(m.key) } }, 'ลองใหม่'));
    else meta.textContent = metaOf(m);
    return h('div', { class: ['dx-chat__msg', `dx-chat__msg--${m.from}`], dataset: { key: m.key } }, h('p', { class: 'dx-chat__bubble' }, m.body), meta);
  }
  function renderAll({ keepScroll = false } = {}) {
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    const prevHeight = log.scrollHeight;
    const items = [...state.messages.values()].sort((a, b) => (a.id || Infinity) - (b.id || Infinity) || a.seq - b.seq);
    list.replaceChildren(...items.map(bubble));
    more.hidden = !state.hasMore;
    notice.hidden = state.status !== 'closed';
    notice.textContent = 'ร้านปิดเรื่องนี้แล้ว — พิมพ์ข้อความเพื่อคุยต่อได้';
    guestFields.hidden = state.started;
    if (keepScroll) log.scrollTop = log.scrollHeight - prevHeight;
    else if (nearBottom || !state.loaded) log.scrollTop = log.scrollHeight;
  }
  let seq = 0;
  function upsert(m) {
    const key = `s${m.id}`;
    state.messages.set(key, { ...m, key, seq: seq += 1 });
    if (m.id > state.lastId) state.lastId = m.id;
  }

  // ---------------------------------------------------------------- server
  async function markRead() {
    const lastSupport = [...state.messages.values()].filter((m) => m.from === 'support' && m.id).reduce((a, m) => Math.max(a, m.id), 0);
    if (!state.open || document.hidden || !lastSupport) return;
    try { const { data } = await api.post('/api/v1/chat/read', { lastId: lastSupport }); setBadge(data.unread); } catch { /* ลองใหม่รอบถัดไป */ }
  }
  /** ดึงข้อความใหม่ (หรือทั้งหมดครั้งแรก) — 13.4 Socket.IO เรียกฟังก์ชันนี้เมื่อมี event */
  async function refresh() {
    const query = state.loaded && state.lastId ? { after: state.lastId } : {};
    const { data } = await api.get('/api/v1/chat/conversation', { query, timeoutMs: 10000 });
    setPresence(data.adminsOnline);
    if (data.conversation) {
      state.started = true;
      state.status = data.conversation.status;
      state.readUpTo = data.conversation.readUpTo || 0;
    }
    if (!state.loaded) state.hasMore = data.hasMore;
    data.messages.forEach(upsert);
    state.loaded = true;
    renderAll();
    setBadge(data.conversation ? data.conversation.unread : 0);
    await markRead();
  }
  async function poll() {
    clearTimeout(timer);
    if (!document.hidden) {
      try {
        if (state.open) await refresh();
        else {
          const { data } = await api.get('/api/v1/chat/status', { timeoutMs: 8000 });
          if (data.staff) { root.remove(); return; }
          realtime = !!data.realtime;
          setBadge(data.unread);
          if (data.hasConversation) state.started = true;
        }
        ensureSocket();
      } catch { /* เน็ตหลุด — ลองใหม่รอบถัดไป ข้อความไม่หายเพราะเก็บที่ server */ }
    }
    timer = setTimeout(poll, state.open && !live() ? OPEN_MS : IDLE_MS);
  }

  async function deliver(m) {
    const body = { body: m.body, clientMsgId: m.clientMsgId };
    try {
      let data;
      if (!state.started) {
        ({ data } = await api.post('/api/v1/chat/conversations', { ...body, name: nameIn.value.trim(), email: emailIn.value.trim() }));
        state.started = true;
        ensureSocket(); // Guest ได้ cookie แล้ว — ต่อ socket ได้
        state.messages.delete(m.key);
        data.messages.forEach(upsert);
        state.status = data.conversation.status;
      } else {
        ({ data } = await api.post('/api/v1/chat/messages', body));
        state.messages.delete(m.key);
        upsert(data.message);
        state.status = data.conversation.status;
      }
      error.textContent = '';
    } catch (e) {
      if (e && e.code === 'CHAT_GUEST_REQUIRED') { state.started = false; state.messages.delete(m.key); text.value = m.body; error.textContent = 'กรุณากรอกชื่อและอีเมลก่อนเริ่มแชท'; } else if (e && e.status === 422 && !state.started) {
        state.messages.delete(m.key); text.value = m.body;
        const f = e.fieldErrors ? e.fieldErrors() : {};
        error.textContent = f.name || f.email || f.body || errorText(e);
      } else {
        const cur = state.messages.get(m.key);
        if (cur) { cur.pending = false; cur.failed = true; }
        error.textContent = errorText(e);
      }
    }
    renderAll();
  }
  function retry(key) {
    const m = state.messages.get(key);
    if (!m) return;
    m.failed = false; m.pending = true;
    renderAll();
    text.focus(); // ปุ่มลองใหม่ถูกลบจากหน้า — ย้าย focus ไม่ให้หลุดไป body
    deliver(m);
  }

  // ---------------------------------------------------------------- events
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const body = text.value.trim();
    error.textContent = '';
    if (!body) { error.textContent = 'กรุณาพิมพ์ข้อความ'; text.focus(); return; }
    if (body.length > MAX) { error.textContent = `ข้อความยาวได้ไม่เกิน ${MAX} ตัวอักษร`; return; }
    if (!state.started) {
      if (nameIn.value.trim().length < 2) { error.textContent = 'กรุณากรอกชื่อ (อย่างน้อย 2 ตัวอักษร)'; nameIn.focus(); return; }
      if (!emailIn.checkValidity() || !emailIn.value.trim()) { error.textContent = 'กรุณากรอกอีเมลให้ถูกต้อง'; emailIn.focus(); return; }
    }
    const key = `p${newId()}`;
    const m = { key, id: 0, from: 'me', body, createdAt: new Date().toISOString(), pending: true, clientMsgId: newId(), seq: seq += 1 };
    state.messages.set(key, m);
    text.value = '';
    renderAll();
    log.scrollTop = log.scrollHeight;
    sendBtn.disabled = true;
    try { await deliver(m); } finally { sendBtn.disabled = false; text.focus(); }
  });
  text.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); form.requestSubmit(); }
  });
  more.addEventListener('click', async () => {
    const oldest = [...state.messages.values()].filter((m) => m.id).reduce((a, m) => Math.min(a, m.id), Infinity);
    if (!Number.isFinite(oldest)) return;
    try {
      const { data } = await api.get('/api/v1/chat/conversation', { query: { before: oldest } });
      data.messages.forEach(upsert);
      state.hasMore = data.hasMore;
      renderAll({ keepScroll: true });
    } catch (e) { error.textContent = errorText(e); }
  });

  function setOpen(open) {
    state.open = open;
    root.classList.toggle('is-open', open);
    panel.hidden = !open;
    fab.setAttribute('aria-expanded', String(open));
    if (open) {
      renderAll();
      (state.started ? text : nameIn).focus();
    } else fab.focus();
    poll();
  }
  fab.addEventListener('click', () => setOpen(true));
  closeBtn.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && state.open) setOpen(false); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

  poll();
  return { refresh, root };
}
