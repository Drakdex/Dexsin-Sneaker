'use strict';

/**
 * server/services/pages.service.js — เนื้อหาหน้า About Us จาก page_sections + team_members
 * ---------------------------------------------------------------------------
 * เนื้อหาที่ยังไม่ใช่ของจริงติดสถานะให้หน้าเว็บแสดงป้าย (ห้ามแสดงเหมือนข้อมูลจริง):
 *   '[รอข้อมูลจริง…]'  → state 'missing'  (body = null, note = ข้อความในวงเล็บ)
 *   '[ร่าง] …' / '[ตัวอย่าง] …' → state 'draft' (body = ข้อความหลังป้าย)
 *   อื่น ๆ              → state 'ready'
 * รูปแนบใช้เฉพาะไฟล์ visibility = public
 */

const uploadUrl = (p) => (p ? `/uploads/${String(p).split('/').map(encodeURIComponent).join('/')}` : null);

function classify(raw) {
  const text = raw === null || raw === undefined ? '' : String(raw).trim();
  if (!text) return { state: 'missing', body: null, note: null };
  const draft = /^\[(?:ร่าง|ตัวอย่าง)\]\s*/.exec(text);
  if (draft) return { state: 'draft', body: text.slice(draft[0].length), note: null };
  const pending = /^\[(.*)\]$/s.exec(text);
  if (pending) return { state: 'missing', body: null, note: pending[1].trim() };
  return { state: 'ready', body: text, note: null };
}

function createPagesService({ db }) {
  async function about() {
    const [sections, team] = await Promise.all([
      db.query(
        `SELECT s.id, s.section_key, s.title, s.body, m.file_path
           FROM page_sections s LEFT JOIN media_files m ON m.id = s.media_id AND m.visibility = 'public'
          WHERE s.page = 'about' AND s.is_active = 1
          ORDER BY s.sort_order, s.id`,
      ),
      db.query(
        `SELECT t.id, t.name, t.role_title, t.bio, m.file_path
           FROM team_members t LEFT JOIN media_files m ON m.id = t.photo_media_id AND m.visibility = 'public'
          WHERE t.is_active = 1
          ORDER BY t.sort_order, t.id`,
      ),
    ]);
    return {
      sections: sections.map((s) => ({
        id: Number(s.id),
        key: s.section_key,
        title: s.title,
        ...classify(s.body),
        image: s.file_path ? { url: uploadUrl(s.file_path) } : null,
      })),
      team: team.map((t) => ({
        id: Number(t.id),
        name: t.name,
        role: t.role_title,
        bio: t.bio,
        photo: t.file_path ? { url: uploadUrl(t.file_path) } : null,
      })),
    };
  }

  return { about };
}

module.exports = { createPagesService, classify };
