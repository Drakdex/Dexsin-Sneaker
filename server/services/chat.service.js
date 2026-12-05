'use strict';

/**
 * server/services/chat.service.js — Live Chat ลูกค้า ↔ ร้าน (Phase 13)
 * ---------------------------------------------------------------------------
 * ลูกค้า 1 คน = 1 ห้อง: สมาชิกผูก user_id · Guest ผูก SHA-256 ของ token ใน cookie (ไม่เก็บ token จริง)
 * สถานะ: unanswered (รอร้านตอบ) → active (ร้านตอบแล้ว) → closed · ลูกค้าพิมพ์หลังปิด = unanswered อีกครั้ง
 * อ่านแล้ว: customer_last_read_id / admin_last_read_id · ยังไม่อ่าน = ข้อความของอีกฝ่ายที่ id มากกว่านั้น
 * ฝั่งลูกค้าไม่เห็นชื่อ/อีเมลผู้ดูแล (แสดงเป็น DEXSIN Support) และไม่เห็นห้องอื่น — ทุกฟังก์ชันฝั่งลูกค้ารับห้องที่ controller หาให้จาก session/cookie เท่านั้น
 * SQL รันได้ทั้ง MySQL/MariaDB/TiDB และ SQLite (เวลาคิดใน JS)
 */

const crypto = require('node:crypto');
const AppError = require('../utils/AppError');
const time = require('../utils/storeTime');
const { likeContains, int } = require('./admin/common');

const CHAT_STATUS = Object.freeze(['unanswered', 'active', 'closed']);
const CHAT_LIMITS = Object.freeze({ bodyMax: 1000, pageSize: 50, onlineSeconds: 60, guestDays: 90 });

const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

function createChatService({ db, audit = null, now = () => new Date(), timezone = '+07:00', randomToken = () => crypto.randomBytes(32).toString('base64url') }) {
  const stamp = (d = now()) => time.toDb(d, timezone);
  const iso = (v) => time.iso(v, timezone);
  const num = (v) => (v === null || v === undefined ? null : Number(v));

  // ------------------------------------------------------------- หาห้อง
  const byUser = (userId) => db.queryOne('SELECT * FROM chat_conversations WHERE user_id = ?', [userId]);
  async function byGuestToken(token) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
    return db.queryOne('SELECT * FROM chat_conversations WHERE guest_token_hash = ? AND user_id IS NULL', [sha256(token)]);
  }
  const byId = (id) => db.queryOne('SELECT * FROM chat_conversations WHERE id = ?', [id]);

  /** สมาชิก: ห้องเดิม หรือสร้างใหม่ (UNIQUE user_id กันสร้างซ้ำเมื่อส่งพร้อมกัน) */
  async function ensureForMember(userId, { ip = null } = {}) {
    const found = await byUser(userId);
    if (found) return found;
    const at = stamp();
    try {
      await db.query(
        `INSERT INTO chat_conversations (user_id, status, ip_address, created_at, updated_at) VALUES (?, 'unanswered', ?, ?, ?)`,
        [userId, ip ? String(ip).slice(0, 45) : null, at, at],
      );
    } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY') throw error;
    }
    return byUser(userId);
  }

  /** Guest: สร้างห้องใหม่ + ข้อความแรก → คืน token (ให้ controller ใส่ cookie) */
  async function startGuest({ name, email, body, clientMsgId = null, ip = null }) {
    if (!String(body || '').trim()) throw AppError.validation([{ field: 'body', message: 'กรุณาพิมพ์ข้อความ' }]);
    const token = randomToken();
    const at = stamp();
    const { insertId } = await db.query(
      `INSERT INTO chat_conversations (guest_name, guest_email, guest_token_hash, status, ip_address, created_at, updated_at)
       VALUES (?, ?, ?, 'unanswered', ?, ?, ?)`,
      [name, email, sha256(token), ip ? String(ip).slice(0, 45) : null, at, at],
    );
    const message = await send(insertId, { senderType: 'customer', body, clientMsgId });
    return { conversation: await byId(insertId), message, token };
  }

  // ------------------------------------------------------------- ข้อความ
  /** ส่งข้อความ · client_msg_id ซ้ำ = คืนข้อความเดิม (ส่งซ้ำตอนเน็ตหลุดไม่เกิดข้อความซ้ำ) */
  async function send(conversationId, { senderType, senderId = null, body, clientMsgId = null }) {
    const text = String(body || '').trim();
    if (!text) throw AppError.validation([{ field: 'body', message: 'กรุณาพิมพ์ข้อความ' }]);
    if (text.length > CHAT_LIMITS.bodyMax) throw AppError.validation([{ field: 'body', message: `ข้อความยาวได้ไม่เกิน ${CHAT_LIMITS.bodyMax} ตัวอักษร` }]);
    const existing = async () => (clientMsgId
      ? db.queryOne('SELECT * FROM chat_messages WHERE conversation_id = ? AND client_msg_id = ?', [conversationId, clientMsgId])
      : null);
    const dup = await existing();
    if (dup) return { row: dup, duplicate: true };

    try {
      return await db.withTransaction(async (tx) => {
        const at = stamp();
        // ล็อกแถวห้องก่อน (UPDATE = exclusive lock) — ถ้า INSERT ข้อความก่อน MySQL จะถือ shared lock จาก FK แล้ว deadlock เมื่อส่งพร้อมกัน
        await tx.query('UPDATE chat_conversations SET updated_at = ? WHERE id = ?', [at, conversationId]);
        const conv = await tx.queryOne('SELECT id, status FROM chat_conversations WHERE id = ?', [conversationId]);
        if (!conv) throw AppError.notFound('ไม่พบห้องแชท', 'CHAT_NOT_FOUND');
        const { insertId } = await tx.query(
          `INSERT INTO chat_messages (conversation_id, sender_type, sender_id, body, client_msg_id, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
          [conversationId, senderType, senderId, text, clientMsgId, at],
        );
        const status = senderType === 'admin' ? 'active' : (conv.status === 'closed' ? 'unanswered' : conv.status);
        // ผู้ส่งอ่านทุกข้อความก่อนหน้าแล้ว
        const readCol = senderType === 'admin' ? 'admin_last_read_id' : 'customer_last_read_id';
        await tx.query(
          `UPDATE chat_conversations SET status = ?, ${readCol} = ?, last_message_at = ?, closed_by = NULL, closed_at = NULL, updated_at = ? WHERE id = ?`,
          [status, insertId, at, at, conversationId],
        );
        return { row: await tx.queryOne('SELECT * FROM chat_messages WHERE id = ?', [insertId]), duplicate: false, status };
      });
    } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY') throw error;
      return { row: await existing(), duplicate: true };
    }
  }

  /** ข้อความในห้อง: after = ใหม่กว่า id นี้ (polling / ต่อเน็ตใหม่) · before = เก่ากว่า (โหลดประวัติ) · ไม่ระบุ = ล่าสุด */
  async function messages(conversationId, { after = null, before = null, limit = CHAT_LIMITS.pageSize } = {}) {
    const n = Math.min(Math.max(int(limit) || CHAT_LIMITS.pageSize, 1), 100);
    let rows;
    if (after !== null && after !== undefined) {
      rows = await db.query('SELECT * FROM chat_messages WHERE conversation_id = ? AND id > ? ORDER BY id ASC LIMIT ?', [conversationId, after, n]);
    } else {
      rows = before
        ? await db.query('SELECT * FROM chat_messages WHERE conversation_id = ? AND id < ? ORDER BY id DESC LIMIT ?', [conversationId, before, n])
        : await db.query('SELECT * FROM chat_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?', [conversationId, n]);
      rows.reverse();
    }
    return { rows, hasMore: rows.length === n };
  }

  /** อ่านถึงข้อความ lastId (ไม่เกินข้อความล่าสุดจริง และไม่ถอยหลัง) */
  async function markRead(conversationId, side, lastId) {
    const col = side === 'admin' ? 'admin_last_read_id' : 'customer_last_read_id';
    const top = await db.queryOne('SELECT MAX(id) AS m FROM chat_messages WHERE conversation_id = ?', [conversationId]);
    const value = Math.min(int(lastId), int(top && top.m));
    if (value > 0) await db.query(`UPDATE chat_conversations SET ${col} = ? WHERE id = ? AND ${col} < ?`, [value, conversationId, value]);
    return byId(conversationId);
  }

  async function unread(conv, side) {
    if (!conv) return 0;
    const from = side === 'admin' ? 'customer' : 'admin';
    const last = side === 'admin' ? conv.admin_last_read_id : conv.customer_last_read_id;
    const r = await db.queryOne('SELECT COUNT(*) AS n FROM chat_messages WHERE conversation_id = ? AND sender_type = ? AND id > ?', [conv.id, from, int(last)]);
    return int(r && r.n);
  }

  // ------------------------------------------------------------- รูปแบบข้อมูลที่ส่งออก
  /** มุมมองลูกค้า — ไม่มี sender_id / ชื่อผู้ดูแล */
  const forCustomer = (conv) => (m) => ({
    id: Number(m.id),
    from: m.sender_type === 'customer' ? 'me' : 'support',
    body: m.body,
    createdAt: iso(m.created_at),
    ...(m.sender_type === 'customer' ? { read: Number(m.id) <= int(conv.admin_last_read_id) } : {}),
  });
  const forAdmin = (conv, names = {}) => (m) => ({
    id: Number(m.id),
    from: m.sender_type,
    body: m.body,
    createdAt: iso(m.created_at),
    ...(m.sender_type === 'admin' ? { adminName: names[m.sender_id] || 'ผู้ดูแล', read: Number(m.id) <= int(conv.customer_last_read_id) } : {}),
  });
  async function adminNames(rows) {
    const ids = [...new Set(rows.filter((m) => m.sender_id).map((m) => Number(m.sender_id)))];
    if (!ids.length) return {};
    const users = await db.query(`SELECT id, first_name FROM users WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
    return Object.fromEntries(users.map((u) => [Number(u.id), u.first_name]));
  }

  // ------------------------------------------------------------- ผู้ดูแลออนไลน์
  async function touchPresence(adminId) {
    const at = stamp();
    const r = await db.query('UPDATE chat_admin_presence SET last_seen_at = ? WHERE admin_id = ?', [at, adminId]);
    if (!r.affectedRows) {
      try { await db.query('INSERT INTO chat_admin_presence (admin_id, last_seen_at) VALUES (?, ?)', [adminId, at]); } catch (error) { if (error.code !== 'ER_DUP_ENTRY') throw error; }
    }
  }
  async function adminsOnline() {
    const since = stamp(new Date(now().getTime() - CHAT_LIMITS.onlineSeconds * 1000));
    const r = await db.queryOne(
      `SELECT COUNT(*) AS n FROM chat_admin_presence p JOIN users u ON u.id = p.admin_id WHERE p.last_seen_at >= ? AND u.role = 'admin' AND u.status = 'active'`,
      [since],
    );
    return int(r && r.n) > 0;
  }

  // ------------------------------------------------------------- ฝั่งผู้ดูแล
  const LIST_SELECT = `SELECT c.*, u.first_name, u.last_name, u.email AS user_email,
      (SELECT m.body FROM chat_messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_body,
      (SELECT m.sender_type FROM chat_messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_sender,
      (SELECT COUNT(*) FROM chat_messages m WHERE m.conversation_id = c.id AND m.sender_type = 'customer' AND m.id > c.admin_last_read_id) AS unread
    FROM chat_conversations c LEFT JOIN users u ON u.id = c.user_id`;
  const toListRow = (c) => ({
    id: Number(c.id),
    status: c.status,
    customer: {
      type: c.user_id ? 'member' : 'guest',
      memberId: num(c.user_id),
      name: c.user_id ? `${c.first_name || ''} ${c.last_name || ''}`.trim() : c.guest_name,
      email: c.user_id ? c.user_email : c.guest_email,
    },
    lastMessage: c.last_body === null || c.last_body === undefined ? null : { body: c.last_body, from: c.last_sender },
    unread: int(c.unread),
    customerReadUpTo: int(c.customer_last_read_id),
    lastMessageAt: iso(c.last_message_at),
    closedAt: iso(c.closed_at),
    createdAt: iso(c.created_at),
  });

  async function list({ status, q, page = 1, limit = 30 } = {}) {
    const where = ['c.last_message_at IS NOT NULL'];
    const params = [];
    if (status) { where.push('c.status = ?'); params.push(status); }
    if (q) {
      const like = likeContains(q);
      where.push(`(u.first_name LIKE ? ESCAPE '!' OR u.last_name LIKE ? ESCAPE '!' OR u.email LIKE ? ESCAPE '!' OR c.guest_name LIKE ? ESCAPE '!' OR c.guest_email LIKE ? ESCAPE '!'
        OR EXISTS (SELECT 1 FROM chat_messages s WHERE s.conversation_id = c.id AND s.body LIKE ? ESCAPE '!'))`);
      params.push(like, like, like, like, like, like);
    }
    const sqlWhere = `WHERE ${where.join(' AND ')}`;
    const [{ n }] = await db.query(`SELECT COUNT(*) AS n FROM chat_conversations c LEFT JOIN users u ON u.id = c.user_id ${sqlWhere}`, params);
    const rows = await db.query(
      `${LIST_SELECT} ${sqlWhere} ORDER BY CASE c.status WHEN 'unanswered' THEN 0 WHEN 'active' THEN 1 ELSE 2 END, c.last_message_at DESC, c.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit],
    );
    return { items: rows.map(toListRow), meta: { page, limit, total: int(n), totalPages: Math.max(1, Math.ceil(int(n) / limit)) }, ...(await summary()) };
  }

  async function summary() {
    const counts = await db.query('SELECT status, COUNT(*) AS n FROM chat_conversations WHERE last_message_at IS NOT NULL GROUP BY status');
    const u = await db.queryOne(
      `SELECT COUNT(*) AS n FROM chat_messages m JOIN chat_conversations c ON c.id = m.conversation_id WHERE m.sender_type = 'customer' AND m.id > c.admin_last_read_id`,
    );
    const out = { unanswered: 0, active: 0, closed: 0 };
    for (const r of counts) out[r.status] = int(r.n);
    return { counts: out, unread: int(u && u.n) };
  }

  async function getForAdmin(id) {
    const c = await db.queryOne(`${LIST_SELECT} WHERE c.id = ?`, [id]);
    if (!c || !c.last_message_at) throw AppError.notFound('ไม่พบห้องแชท', 'CHAT_NOT_FOUND');
    return c;
  }

  async function setStatus(id, status, { adminId, ip = null }) {
    const c = await getForAdmin(id);
    if (c.status === status || (status !== 'closed' && c.status !== 'closed')) return toListRow(c);
    const at = stamp();
    await db.withTransaction(async (tx) => {
      await tx.query(
        'UPDATE chat_conversations SET status = ?, closed_by = ?, closed_at = ?, updated_at = ? WHERE id = ?',
        [status, status === 'closed' ? adminId : null, status === 'closed' ? at : null, at, id],
      );
      if (audit) {
        await audit.log(tx, { adminId, ip, action: status === 'closed' ? 'chat.close' : 'chat.reopen', entityType: 'chat', entityId: Number(id), details: { from: c.status, to: status } });
      }
    });
    return toListRow(await getForAdmin(id));
  }

  /** ลบห้อง Guest ที่ไม่มีความเคลื่อนไหวเกิน guestDays วัน (PDPA · cron รายวัน) */
  async function purgeGuests({ days = CHAT_LIMITS.guestDays } = {}) {
    const before = stamp(new Date(now().getTime() - days * 86_400_000));
    const r = await db.query('DELETE FROM chat_conversations WHERE user_id IS NULL AND COALESCE(last_message_at, created_at) < ?', [before]);
    return int(r && r.affectedRows);
  }

  return {
    byUser, byGuestToken, byId, ensureForMember, startGuest, send, messages, markRead, unread,
    forCustomer, forAdmin, adminNames, touchPresence, adminsOnline,
    list, summary, getForAdmin, toListRow, setStatus, purgeGuests,
  };
}

module.exports = { createChatService, CHAT_STATUS, CHAT_LIMITS, sha256 };
