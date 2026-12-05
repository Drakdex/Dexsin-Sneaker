/**
 * js/core/realtime.js — ต่อ Socket.IO ของ Live Chat (Phase 13.4)
 * โหลด /socket.io/socket.io.js (เสิร์ฟจาก server เราเอง — ผ่าน CSP script-src 'self') ครั้งเดียว เฉพาะเมื่อ API บอก realtime: true
 * (Vercel ไม่มี socket → ไม่โหลด ใช้ polling) · Socket.IO ต่อใหม่เองเมื่อเน็ตหลุด · โหลดไม่ได้ = คืน null แล้วหน้าเว็บ polling ต่อ
 */

import { h } from './dom.js';

let loader = null;
function loadClient() {
  if (window.io) return Promise.resolve(window.io);
  if (!loader) {
    loader = new Promise((resolve) => {
      const s = h('script', { src: '/socket.io/socket.io.js', defer: true });
      s.addEventListener('load', () => resolve(window.io || null));
      s.addEventListener('error', () => resolve(null));
      document.head.append(s);
    });
  }
  return loader;
}

/** @returns {Promise<import('socket.io-client').Socket|null>} */
export async function connectRealtime(handlers = {}) {
  const io = await loadClient();
  if (!io) return null;
  const socket = io({ path: '/socket.io', withCredentials: true });
  for (const [name, fn] of Object.entries(handlers)) socket.on(name, fn);
  return socket;
}
