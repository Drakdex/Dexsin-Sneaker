'use strict';

/**
 * server/services/admin/about-content.service.js — เนื้อหาหน้า About Us (Phase 8.6)
 * ---------------------------------------------------------------------------
 *   sections   page_sections (page = about): history · origin · concept · highlight · gallery
 *              สถานะเนื้อหาใช้กติกาเดียวกับหน้าร้าน (pages.service classify):
 *                "[รอข้อมูลจริง…]" = missing · "[ร่าง] …" / "[ตัวอย่าง] …" = draft · อื่น ๆ = ready
 *              → เมื่อใส่ข้อมูลจริงให้ลบป้ายในวงเล็บออก หน้าร้านจะเลิกแสดงป้าย "ร่าง/รอข้อมูลจริง" เอง
 *              รูปประกอบ (media context page) อัปโหลด/ลบ — ส่วน gallery แสดงหน้าร้านเฉพาะที่มีรูป
 *   team       team_members CRUD + รูป (context team)
 * ลบไฟล์จริงหลัง commit · บันทึก admin_activity_logs ทุกการเปลี่ยนแปลง
 */

const AppError = require('../../utils/AppError');
const time = require('../../utils/storeTime');
const { classify } = require('../pages.service');
const { int, truthy } = require('./common');

const uploadUrl = (p) => (p ? `/uploads/${String(p).split('/').map(encodeURIComponent).join('/')}` : null);

function createAdminAboutService({ db, audit, removeFile = async () => {}, now = () => new Date(), timezone = '+07:00' }) {
  const stamp = (d = now()) => time.toDb(d, timezone);

  async function insertMedia(tx, file, context, adminId) {
    const r = await tx.query(
      `INSERT INTO media_files (context, visibility, file_path, original_name, mime_type, size_bytes, width, height, checksum_sha256, uploaded_by, created_at)
       VALUES (?, 'public', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [context, file.filePath, String(file.originalName || 'image').slice(0, 255), file.mimeType, file.sizeBytes, file.width || null, file.height || null, file.checksum || null, adminId, stamp()]);
    return Number(r.insertId);
  }

  // ---------------------------------------------------------------- sections
  async function sections() {
    const rows = await db.query(
      `SELECT s.*, m.file_path FROM page_sections s LEFT JOIN media_files m ON m.id = s.media_id
        WHERE s.page = 'about' ORDER BY s.sort_order, s.id`);
    return rows.map((s) => ({
      id: Number(s.id), key: s.section_key, title: s.title, body: s.body, sortOrder: int(s.sort_order), isActive: truthy(s.is_active),
      state: classify(s.body).state, image: s.file_path ? { url: uploadUrl(s.file_path) } : null,
    }));
  }

  async function findSection(tx, id) {
    const s = await tx.queryOne("SELECT s.*, m.file_path FROM page_sections s LEFT JOIN media_files m ON m.id = s.media_id WHERE s.id = ? AND s.page = 'about'", [id]);
    if (!s) throw AppError.notFound('ไม่พบส่วนเนื้อหานี้', 'SECTION_NOT_FOUND');
    return s;
  }

  async function saveSection(id, b, { adminId, ip }) {
    await db.withTransaction(async (tx) => {
      const at = stamp();
      const vals = [b.sectionKey, b.title || null, b.body || null, b.sortOrder ?? 0, b.isActive === false ? 0 : 1];
      let sid = id;
      if (id) {
        await findSection(tx, id);
        await tx.query('UPDATE page_sections SET section_key = ?, title = ?, body = ?, sort_order = ?, is_active = ?, updated_by = ?, updated_at = ? WHERE id = ?', [...vals, adminId, at, id]);
      } else {
        const r = await tx.query("INSERT INTO page_sections (page, section_key, title, body, sort_order, is_active, updated_by, created_at, updated_at) VALUES ('about', ?, ?, ?, ?, ?, ?, ?, ?)",
          [...vals, adminId, at, at]);
        sid = Number(r.insertId);
      }
      await audit.log(tx, { adminId, ip, action: id ? 'page.update' : 'page.create', entityType: 'page_section', entityId: Number(sid), details: { key: b.sectionKey, title: b.title, state: classify(b.body).state } });
    });
    return sections();
  }

  async function setSectionImage(id, file, { adminId, ip }) {
    if (!file) throw AppError.badRequest('กรุณาเลือกรูป', undefined, 'FILE_REQUIRED');
    const old = await db.withTransaction(async (tx) => {
      const s = await findSection(tx, id);
      // ไฟล์ถูกเขียนโดย uploadImages({ context: 'page' }) → บันทึก context เดียวกับโฟลเดอร์
      const mediaId = await insertMedia(tx, file, 'page', adminId);
      await tx.query('UPDATE page_sections SET media_id = ?, updated_by = ?, updated_at = ? WHERE id = ?', [mediaId, adminId, stamp(), id]);
      if (s.media_id) await tx.query('DELETE FROM media_files WHERE id = ?', [s.media_id]);
      await audit.log(tx, { adminId, ip, action: 'page.image', entityType: 'page_section', entityId: Number(id), details: { key: s.section_key, replaced: !!s.media_id } });
      return s.file_path;
    });
    if (old) await removeFile(old, 'public').catch(() => {});
    return sections();
  }

  async function removeSection(id, { adminId, ip }) {
    const path = await db.withTransaction(async (tx) => {
      const s = await findSection(tx, id);
      await tx.query('DELETE FROM page_sections WHERE id = ?', [id]);
      if (s.media_id) await tx.query('DELETE FROM media_files WHERE id = ?', [s.media_id]);
      await audit.log(tx, { adminId, ip, action: 'page.delete', entityType: 'page_section', entityId: Number(id), details: { key: s.section_key, title: s.title } });
      return s.file_path;
    });
    if (path) await removeFile(path, 'public').catch(() => {});
    return sections();
  }

  // ---------------------------------------------------------------- team
  async function team() {
    const rows = await db.query('SELECT t.*, m.file_path FROM team_members t LEFT JOIN media_files m ON m.id = t.photo_media_id ORDER BY t.sort_order, t.id');
    return rows.map((t) => ({
      id: Number(t.id), name: t.name, roleTitle: t.role_title, bio: t.bio, sortOrder: int(t.sort_order), isActive: truthy(t.is_active),
      photo: t.file_path ? { url: uploadUrl(t.file_path) } : null,
    }));
  }

  async function findMember(tx, id) {
    const t = await tx.queryOne('SELECT t.*, m.file_path FROM team_members t LEFT JOIN media_files m ON m.id = t.photo_media_id WHERE t.id = ?', [id]);
    if (!t) throw AppError.notFound('ไม่พบสมาชิกทีมนี้', 'TEAM_MEMBER_NOT_FOUND');
    return t;
  }

  async function saveMember(id, b, { adminId, ip }) {
    await db.withTransaction(async (tx) => {
      const at = stamp();
      const vals = [b.name, b.roleTitle, b.bio || null, b.sortOrder ?? 0, b.isActive === false ? 0 : 1];
      let mid = id;
      if (id) {
        await findMember(tx, id);
        await tx.query('UPDATE team_members SET name = ?, role_title = ?, bio = ?, sort_order = ?, is_active = ?, updated_at = ? WHERE id = ?', [...vals, at, id]);
      } else {
        const r = await tx.query('INSERT INTO team_members (name, role_title, bio, sort_order, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [...vals, at, at]);
        mid = Number(r.insertId);
      }
      await audit.log(tx, { adminId, ip, action: id ? 'team.update' : 'team.create', entityType: 'team_member', entityId: Number(mid), details: { name: b.name, role: b.roleTitle } });
    });
    return team();
  }

  async function setMemberPhoto(id, file, { adminId, ip }) {
    if (!file) throw AppError.badRequest('กรุณาเลือกรูป', undefined, 'FILE_REQUIRED');
    const old = await db.withTransaction(async (tx) => {
      const t = await findMember(tx, id);
      const mediaId = await insertMedia(tx, file, 'team', adminId);
      await tx.query('UPDATE team_members SET photo_media_id = ?, updated_at = ? WHERE id = ?', [mediaId, stamp(), id]);
      if (t.photo_media_id) await tx.query('DELETE FROM media_files WHERE id = ?', [t.photo_media_id]);
      await audit.log(tx, { adminId, ip, action: 'team.photo', entityType: 'team_member', entityId: Number(id), details: { name: t.name } });
      return t.file_path;
    });
    if (old) await removeFile(old, 'public').catch(() => {});
    return team();
  }

  async function removeMember(id, { adminId, ip }) {
    const path = await db.withTransaction(async (tx) => {
      const t = await findMember(tx, id);
      await tx.query('DELETE FROM team_members WHERE id = ?', [id]);
      if (t.photo_media_id) await tx.query('DELETE FROM media_files WHERE id = ?', [t.photo_media_id]);
      await audit.log(tx, { adminId, ip, action: 'team.delete', entityType: 'team_member', entityId: Number(id), details: { name: t.name } });
      return t.file_path;
    });
    if (path) await removeFile(path, 'public').catch(() => {});
    return team();
  }

  return { sections, saveSection, setSectionImage, removeSection, team, saveMember, setMemberPhoto, removeMember };
}

module.exports = { createAdminAboutService };
