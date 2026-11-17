'use strict';

/**
 * server/services/admin/inbox.service.js — ข้อความติดต่อจากลูกค้า (Phase 8.5, ระบบ 20 Contact & Inquiry)
 *   list()    กรองสถานะ/หัวข้อ · ค้นหาเลขอ้างอิง/ชื่อ/อีเมล/เรื่อง · นับตามสถานะ
 *   update()  เปลี่ยนสถานะ new → in_progress → replied → closed (ย้อนได้) + บันทึกการตอบกลับ
 *             สถานะ replied ต้องมีบันทึกการตอบกลับ · ตั้ง replied_by/replied_at เมื่อบันทึกคำตอบ
 * ยังไม่ส่งอีเมลจริง (ยังไม่มีบริการส่งอีเมล) — ผู้ดูแลตอบลูกค้าทางอีเมล/โทรศัพท์เอง แล้วบันทึกไว้ที่นี่
 */

const AppError = require('../../utils/AppError');
const time = require('../../utils/storeTime');
const { likeContains, int } = require('./common');

function createAdminInboxService({ db, audit, now = () => new Date(), timezone = '+07:00' }) {
  const stamp = (d = now()) => time.toDb(d, timezone);
  const iso = (v) => time.iso(v, timezone);

  const SELECT = `SELECT c.*, u.first_name AS r_first, u.last_name AS r_last, m.id AS member_id
                    FROM contacts c LEFT JOIN users u ON u.id = c.replied_by LEFT JOIN users m ON m.id = c.user_id`;
  const toRow = (c) => ({
    id: Number(c.id), ticketNumber: c.ticket_number, name: c.name, email: c.email, phone: c.phone, topic: c.topic, subject: c.subject,
    message: c.message, status: c.status, adminReply: c.admin_reply, repliedAt: iso(c.replied_at),
    repliedBy: c.r_first ? `${c.r_first} ${c.r_last}`.trim() : null, memberId: c.member_id === null ? null : Number(c.member_id),
    createdAt: iso(c.created_at), updatedAt: iso(c.updated_at),
  });

  async function list({ status, topic, q, page = 1, limit = 30 } = {}) {
    const where = [];
    const params = [];
    if (status) { where.push('c.status = ?'); params.push(status); }
    if (topic) { where.push('c.topic = ?'); params.push(topic); }
    if (q) {
      const like = likeContains(q);
      where.push(`(c.ticket_number LIKE ? ESCAPE '!' OR c.name LIKE ? ESCAPE '!' OR c.email LIKE ? ESCAPE '!' OR c.subject LIKE ? ESCAPE '!')`);
      params.push(like, like, like, like);
    }
    const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ n }] = await db.query(`SELECT COUNT(*) AS n FROM contacts c ${sqlWhere}`, params);
    const rows = await db.query(`${SELECT} ${sqlWhere} ORDER BY CASE c.status WHEN 'new' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END, c.created_at DESC, c.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit]);
    const counts = await db.query('SELECT status, COUNT(*) AS n FROM contacts GROUP BY status');
    return {
      items: rows.map(toRow),
      meta: { page, limit, total: int(n) },
      counts: Object.fromEntries(counts.map((r) => [r.status, int(r.n)])),
    };
  }

  async function update(id, { status, adminReply = null }, { adminId, ip }) {
    await db.withTransaction(async (tx) => {
      const c = await tx.queryOne('SELECT * FROM contacts WHERE id = ?', [id]);
      if (!c) throw AppError.notFound('ไม่พบข้อความนี้', 'CONTACT_NOT_FOUND');
      const reply = adminReply && String(adminReply).trim() ? String(adminReply).trim() : null;
      if (status === 'replied' && !reply && !c.admin_reply) {
        throw AppError.validation([{ field: 'adminReply', message: 'บันทึกสิ่งที่ตอบลูกค้าก่อนเปลี่ยนเป็น "ตอบกลับแล้ว"' }]);
      }
      const at = stamp();
      const replyChanged = reply !== null && reply !== c.admin_reply;
      await tx.query(
        `UPDATE contacts SET status = ?, admin_reply = ?, replied_by = ?, replied_at = ?, updated_at = ? WHERE id = ?`,
        [status, reply ?? c.admin_reply, replyChanged ? adminId : c.replied_by, replyChanged ? at : c.replied_at, at, id],
      );
      await audit.log(tx, { adminId, ip, action: 'contact.update', entityType: 'contact', entityId: Number(id), details: { ticket: c.ticket_number, from: c.status, to: status, replied: replyChanged } });
    });
    return toRow(await db.queryOne(`${SELECT} WHERE c.id = ?`, [id]));
  }

  return { list, update };
}

module.exports = { createAdminInboxService };
