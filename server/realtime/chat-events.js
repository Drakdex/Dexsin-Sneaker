'use strict';

/**
 * server/realtime/chat-events.js — จุดกระจายเหตุการณ์แชท (Phase 13)
 * controller ส่ง event หลังบันทึกลงฐานข้อมูลแล้วเท่านั้น → ชั้น Socket.IO (13.4, เฉพาะ npm start) ส่งต่อถึงเบราว์เซอร์
 * บน Vercel ไม่มีผู้ฟัง event → หน้าเว็บใช้ polling REST แทน
 *   'message'  { conversationId, message (แถว DB) }
 *   'read'     { conversationId, side, lastId }
 *   'status'   { conversationId, status }
 */

const { EventEmitter } = require('node:events');

const chatEvents = new EventEmitter();
chatEvents.setMaxListeners(20);

module.exports = { chatEvents };
