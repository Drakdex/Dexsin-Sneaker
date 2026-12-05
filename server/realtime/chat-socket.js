'use strict';

/**
 * server/realtime/chat-socket.js — Socket.IO สำหรับ Live Chat (Phase 13.4 · เฉพาะ npm start — Vercel ไม่โหลดไฟล์นี้)
 * ---------------------------------------------------------------------------
 * ส่งแค่ "สัญญาณให้โหลดใหม่" ไม่ส่งเนื้อหาข้อความ → หน้าเว็บดึงข้อมูลผ่าน REST เดิม (ตรวจสิทธิ์ที่เดียว ไม่มีข้อมูลรั่วทาง socket)
 *   ลูกค้า  → 'chat:update'   เมื่อห้องของตัวเองมีข้อความใหม่ / อ่านแล้ว / ปิด-เปิด
 *   ผู้ดูแล → 'inbox:update' { conversationId }
 * ไม่มี event จาก client → server เลย (ไม่มีช่องให้ส่งข้อความหรือขอเข้าห้องอื่น)
 * ห้อง: ผู้ดูแล 'admins' · สมาชิก 'user:<id>' · Guest 'conv:<id>' (จาก cookie dx_chat) — server เลือกให้จาก session เท่านั้น
 * ความปลอดภัย: Origin ต้องตรงกับ Host · ไม่มี session = ตัด · ตรวจ session ซ้ำทุก 5 นาที (เปลี่ยนรหัส/ถูกระงับ = ตัด) · ≤ 10 การเชื่อมต่อ/IP
 */

const { chatEvents } = require('./chat-events');

const PER_IP = 10;
const RECHECK_MS = 5 * 60_000;

function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    const k = part.slice(0, i).trim();
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* ข้าม cookie ที่เข้ารหัสผิด */ }
  }
  return out;
}

/** Origin ต้องเป็นโดเมนเดียวกับ Host (กันเว็บอื่นเปิด socket ด้วย cookie ของลูกค้า) */
function sameOrigin(headers) {
  if (!headers.origin) return true; // ไม่ใช่เบราว์เซอร์ (เบราว์เซอร์ส่ง Origin กับ WebSocket/XHR เสมอ)
  try { return new URL(headers.origin).host === headers.host; } catch { return false; }
}

/**
 * @param {import('node:http').Server} server
 * @param {{ chat, resolveUser: (req) => Promise<{user}>, events?, guestCookie?: string }} deps
 */
function attachChatSocket(server, { chat, resolveUser, events = chatEvents, guestCookie = 'dx_chat' }) {
  const { Server } = require('socket.io');
  const io = new Server(server, {
    path: '/socket.io',
    serveClient: true,
    maxHttpBufferSize: 1024,
    allowRequest: (req, cb) => cb(null, sameOrigin(req.headers)),
  });
  const perIp = new Map();

  /** ห้องของผู้เชื่อมต่อ (null = ไม่มีสิทธิ์) */
  async function identify(headers) {
    const cookies = parseCookies(headers.cookie);
    const req = { cookies, headers, get: (n) => headers[String(n).toLowerCase()] };
    const { user } = await resolveUser(req);
    if (user) return user.role === 'admin' ? { room: 'admins', key: `a${user.id}` } : { room: `user:${user.id}`, key: `u${user.id}` };
    const conv = await chat.byGuestToken(cookies[guestCookie]);
    return conv ? { room: `conv:${conv.id}`, key: `g${conv.id}` } : null;
  }

  io.use(async (socket, next) => {
    const ip = socket.handshake.address;
    if ((perIp.get(ip) || 0) >= PER_IP) return next(new Error('TOO_MANY_CONNECTIONS'));
    try {
      const who = await identify(socket.handshake.headers);
      if (!who) return next(new Error('UNAUTHORIZED'));
      socket.data.who = who;
      return next();
    } catch {
      return next(new Error('UNAVAILABLE'));
    }
  });

  io.on('connection', (socket) => {
    const ip = socket.handshake.address;
    perIp.set(ip, (perIp.get(ip) || 0) + 1);
    socket.join(socket.data.who.room);
    socket.on('disconnect', () => {
      const n = (perIp.get(ip) || 1) - 1;
      if (n > 0) perIp.set(ip, n); else perIp.delete(ip);
    });
  });

  // ตรวจ session ซ้ำ — เปลี่ยนรหัสผ่าน/ถูกระงับ/ลดสิทธิ์ = ตัดการเชื่อมต่อ
  const recheck = setInterval(async () => {
    for (const socket of io.of('/').sockets.values()) {
      try {
        const who = await identify(socket.handshake.headers);
        if (!who || who.room !== socket.data.who.room) socket.disconnect(true);
      } catch { /* ฐานข้อมูลสะดุด — ตรวจรอบหน้า */ }
    }
  }, RECHECK_MS);
  recheck.unref();

  /** ส่งสัญญาณถึงลูกค้าเจ้าของห้อง + ผู้ดูแลทุกคน */
  async function notify({ conversationId }) {
    try {
      const conv = await chat.byId(conversationId);
      if (!conv) return;
      io.to(conv.user_id ? `user:${conv.user_id}` : `conv:${conv.id}`).emit('chat:update');
      io.to('admins').emit('inbox:update', { conversationId: Number(conv.id) });
    } catch { /* socket เป็นตัวเสริม — หน้าเว็บยัง polling สำรอง */ }
  }
  for (const name of ['message', 'read', 'status']) events.on(name, notify);
  events.realtime = true;

  return {
    io,
    close: () => new Promise((resolve) => {
      clearInterval(recheck);
      for (const name of ['message', 'read', 'status']) events.off(name, notify);
      events.realtime = false;
      io.close(() => resolve());
    }),
  };
}

module.exports = { attachChatSocket, parseCookies, sameOrigin };
