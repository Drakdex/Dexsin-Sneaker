'use strict';

/**
 * server/services/admin/taxonomy.service.js — แบรนด์ · หมวดหมู่ · แบนเนอร์ (Phase 8.4)
 * ---------------------------------------------------------------------------
 *   brands / categories   list (+ จำนวนสินค้า/เงื่อนไขโปรโมชั่น) · create · update ·
 *                         remove (ไม่มีการใช้งาน → ลบได้เลย · มีสินค้า/โปรโมชั่น → ต้องระบุ moveTo ย้ายไปรายการอื่นก่อนลบ)
 *                         slug ซ้ำ → 409 · หมวดแม่ห้ามเป็นตัวเอง
 *   categories (8.8)      setImage / removeImage — รูปจริงของหมวด (media_files context category, public) · ลบหมวด = ลบรูปด้วย
 *                         แทนรูป = ชี้ image_media_id ไปไฟล์ใหม่ แล้วลบไฟล์เก่าหลัง commit (ระบบเก็บไฟล์เดิม: ดิสก์ / Vercel Blob)
 *   banners               list · create (ต้องมีรูป) · update (เปลี่ยนรูปได้) · remove (ลบไฟล์หลัง commit)
 *                         ลิงก์ต้องเป็น path ภายในเว็บ (validator internalPath) · ช่วงเวลาแสดงตามเวลาร้าน
 */

const AppError = require('../../utils/AppError');
const time = require('../../utils/storeTime');
const { int, truthy } = require('./common');

const uploadUrl = (p) => (p ? `/uploads/${String(p).split('/').map(encodeURIComponent).join('/')}` : null);

function createAdminTaxonomyService({ db, audit, removeFile = async () => {}, now = () => new Date(), timezone = '+07:00' }) {
  const stamp = (d = now()) => time.toDb(d, timezone);
  const iso = (v) => time.iso(v, timezone);
  const local = (v) => (v ? time.fromDb(v, timezone).slice(0, 16) : null); // 'YYYY-MM-DD HH:MM' สำหรับฟอร์ม

  const dupSlug = (error) => (error.code === 'ER_DUP_ENTRY'
    ? AppError.conflict('ชื่อหรือ Slug นี้ถูกใช้แล้ว', 'SLUG_TAKEN', [{ field: 'slug', message: 'ชื่อหรือ Slug ซ้ำกับรายการอื่น' }])
    : error);

  // ---------------------------------------------------------------- แบรนด์ / หมวดหมู่ (โครงเดียวกัน)
  function taxonomy(kind) {
    const table = kind === 'brand' ? 'brands' : 'categories';
    const fk = kind === 'brand' ? 'brand_id' : 'category_id';
    const label = kind === 'brand' ? 'แบรนด์' : 'หมวดหมู่';

    async function list() {
      const rows = await db.query(
        `SELECT t.*${kind === 'category' ? ', mf.file_path AS image_path, mf.width AS image_width, mf.height AS image_height' : ''},
                (SELECT COUNT(*) FROM products p WHERE p.${fk} = t.id) AS product_count,
                (SELECT COUNT(*) FROM products p WHERE p.${fk} = t.id AND p.status = 'active') AS active_count,
                (SELECT COUNT(*) FROM promotion_targets pt WHERE pt.${fk} = t.id) AS promotion_count
           FROM ${table} t${kind === 'category' ? ' LEFT JOIN media_files mf ON mf.id = t.image_media_id' : ''} ORDER BY t.sort_order, t.name`,
      );
      return rows.map((r) => ({
        id: Number(r.id), name: r.name, slug: r.slug, description: r.description, sortOrder: int(r.sort_order), isActive: truthy(r.is_active),
        productCount: int(r.product_count), activeCount: int(r.active_count), promotionCount: int(r.promotion_count),
        ...(kind === 'category' ? {
          parentId: r.parent_id === null ? null : Number(r.parent_id),
          image: r.image_path ? { url: uploadUrl(r.image_path), width: int(r.image_width) || null, height: int(r.image_height) || null } : null,
        } : {}),
      }));
    }

    async function find(run, id) {
      const r = await run.queryOne(`SELECT * FROM ${table} WHERE id = ?`, [id]);
      if (!r) throw AppError.notFound(`ไม่พบ${label}นี้`, `${kind.toUpperCase()}_NOT_FOUND`);
      return r;
    }

    async function checkParent(tx, id, parentId) {
      if (kind !== 'category' || !parentId) return;
      if (id && Number(parentId) === Number(id)) throw AppError.validation([{ field: 'parentId', message: 'หมวดแม่ต้องไม่ใช่หมวดเดียวกัน' }]);
      await find(tx, parentId);
    }

    async function create(b, { adminId, ip }) {
      return db.withTransaction(async (tx) => {
        await checkParent(tx, null, b.parentId);
        const at = stamp();
        const cols = ['name', 'slug', 'description', 'sort_order', 'is_active', 'created_at', 'updated_at'];
        const vals = [b.name, b.slug, b.description || null, b.sortOrder || 0, b.isActive === false ? 0 : 1, at, at];
        if (kind === 'category') { cols.push('parent_id'); vals.push(b.parentId || null); }
        let r;
        try { r = await tx.query(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, vals); } catch (error) { throw dupSlug(error); }
        await audit.log(tx, { adminId, ip, action: `${kind}.create`, entityType: kind, entityId: Number(r.insertId), details: { name: b.name, slug: b.slug } });
        return Number(r.insertId);
      });
    }

    async function update(id, b, { adminId, ip }) {
      await db.withTransaction(async (tx) => {
        await find(tx, id);
        await checkParent(tx, id, b.parentId);
        const sets = ['name = ?', 'slug = ?', 'description = ?', 'sort_order = ?', 'is_active = ?', 'updated_at = ?'];
        const vals = [b.name, b.slug, b.description || null, b.sortOrder || 0, b.isActive === false ? 0 : 1, stamp()];
        if (kind === 'category') { sets.push('parent_id = ?'); vals.push(b.parentId || null); }
        try { await tx.query(`UPDATE ${table} SET ${sets.join(', ')} WHERE id = ?`, [...vals, id]); } catch (error) { throw dupSlug(error); }
        await audit.log(tx, { adminId, ip, action: `${kind}.update`, entityType: kind, entityId: Number(id), details: { name: b.name, isActive: b.isActive } });
      });
    }

    /**
     * ลบแบรนด์/หมวดหมู่
     *   ไม่มีสินค้าและไม่อยู่ในเงื่อนไขโปรโมชั่น → ลบได้เลย
     *   มีการใช้งาน → ต้องส่ง moveTo: ย้ายสินค้า + เงื่อนไขโปรโมชั่นไปรายการนั้นก่อน (ใน transaction เดียวกัน) แล้วจึงลบ
     *     สินค้า คำสั่งซื้อ และประวัติเดิมไม่ถูกลบ · โปรโมชั่นที่อ้างทั้งสองรายการอยู่แล้ว → ตัดแถวซ้ำทิ้ง
     * @returns {{ products: number, promotionTargets: number, to: { id, name } | null }}
     */
    async function remove(id, { adminId, ip }, { moveTo = null } = {}) {
      let oldFile = null;
      const out = await db.withTransaction(async (tx) => {
        const r = await find(tx, id);
        const [{ n }] = await tx.query(`SELECT COUNT(*) AS n FROM products WHERE ${fk} = ?`, [id]);
        const [{ t }] = await tx.query(`SELECT COUNT(*) AS t FROM promotion_targets WHERE ${fk} = ?`, [id]);
        const products = int(n);
        const targets = int(t);
        let to = null;
        if (moveTo) {
          if (Number(moveTo) === Number(id)) throw AppError.validation([{ field: 'moveTo', message: `ต้องเลือก${label}อื่นที่ไม่ใช่รายการที่จะลบ` }]);
          const dest = await tx.queryOne(`SELECT id, name FROM ${table} WHERE id = ?`, [moveTo]);
          if (!dest) throw AppError.validation([{ field: 'moveTo', message: `ไม่พบ${label}ปลายทาง` }]);
          to = { id: Number(dest.id), name: dest.name };
        } else if (products > 0) {
          throw AppError.conflict(`${label}นี้มีสินค้า ${products} รายการ — เลือก${label}ที่จะย้ายสินค้าไปก่อนลบ หรือปิดใช้งานแทน`, 'IN_USE');
        } else if (targets > 0) {
          throw AppError.conflict(`${label}นี้ถูกใช้ในเงื่อนไขโปรโมชั่น — เลือก${label}ที่จะย้ายเงื่อนไขไปก่อนลบ หรือปิดใช้งานแทน`, 'IN_USE');
        }
        if (to) {
          if (products > 0) await tx.query(`UPDATE products SET ${fk} = ?, updated_at = ? WHERE ${fk} = ?`, [to.id, stamp(), id]);
          if (targets > 0) {
            const dup = await tx.query(
              `SELECT a.id FROM promotion_targets a
                 JOIN promotion_targets b ON b.promotion_id = a.promotion_id AND b.${fk} = ?
                WHERE a.${fk} = ?`,
              [to.id, id],
            );
            if (dup.length) await tx.query(`DELETE FROM promotion_targets WHERE id IN (${dup.map(() => '?').join(', ')})`, dup.map((d) => d.id));
            await tx.query(`UPDATE promotion_targets SET ${fk} = ? WHERE ${fk} = ?`, [to.id, id]);
          }
        }
        if (kind === 'category') await tx.query('UPDATE categories SET parent_id = NULL WHERE parent_id = ?', [id]);
        await tx.query(`DELETE FROM ${table} WHERE id = ?`, [id]);
        if (kind === 'category' && r.image_media_id) oldFile = await dropMedia(tx, r.image_media_id); // 8.8 ไม่ทิ้งไฟล์รูปค้าง
        await audit.log(tx, {
          adminId, ip, action: `${kind}.delete`, entityType: kind, entityId: Number(id),
          details: { name: r.name, ...(to ? { movedTo: to.name, movedToId: to.id, products, promotionTargets: targets } : {}) },
        });
        return { products: to ? products : 0, promotionTargets: to ? targets : 0, to };
      });
      if (oldFile) await removeFile(oldFile, 'public').catch(() => {});
      return out;
    }

    /** 8.8 ตั้ง/แทนรูปหมวด — file มาจาก uploadImages (ตรวจชนิดจาก magic bytes แล้ว) */
    async function setImage(id, file, { adminId, ip }) {
      if (kind !== 'category') throw AppError.notFound();
      if (!file) throw AppError.badRequest('กรุณาเลือกไฟล์รูปภาพ', undefined, 'FILE_REQUIRED');
      const oldFile = await db.withTransaction(async (tx) => {
        const r = await find(tx, id);
        const mediaId = await insertMedia(tx, file, adminId, 'category');
        await tx.query('UPDATE categories SET image_media_id = ?, updated_at = ? WHERE id = ?', [mediaId, stamp(), id]);
        const old = r.image_media_id ? await dropMedia(tx, r.image_media_id) : null;
        await audit.log(tx, { adminId, ip, action: 'category.image', entityType: 'category', entityId: Number(id), details: { name: r.name, file: file.filePath, replaced: old } });
        return old;
      });
      if (oldFile) await removeFile(oldFile, 'public').catch(() => {});
      return list();
    }

    async function removeImage(id, { adminId, ip }) {
      if (kind !== 'category') throw AppError.notFound();
      const oldFile = await db.withTransaction(async (tx) => {
        const r = await find(tx, id);
        if (!r.image_media_id) throw AppError.notFound('หมวดนี้ยังไม่มีรูป', 'CATEGORY_IMAGE_NOT_FOUND');
        await tx.query('UPDATE categories SET image_media_id = NULL, updated_at = ? WHERE id = ?', [stamp(), id]);
        const old = await dropMedia(tx, r.image_media_id);
        await audit.log(tx, { adminId, ip, action: 'category.image_remove', entityType: 'category', entityId: Number(id), details: { name: r.name, file: old } });
        return old;
      });
      if (oldFile) await removeFile(oldFile, 'public').catch(() => {});
      return list();
    }

    return { list, create, update, remove, ...(kind === 'category' ? { setImage, removeImage } : {}) };
  }

  // ---------------------------------------------------------------- แบนเนอร์
  async function bannerList() {
    const rows = await db.query(
      `SELECT bn.*, mf.file_path, mf.width, mf.height FROM banners bn JOIN media_files mf ON mf.id = bn.media_id
        ORDER BY bn.placement, bn.sort_order, bn.id`,
    );
    const at = stamp();
    return rows.map((r) => {
      const starts = r.starts_at ? time.fromDb(r.starts_at, timezone) : null;
      const ends = r.ends_at ? time.fromDb(r.ends_at, timezone) : null;
      const live = truthy(r.is_active) && (!starts || starts <= at) && (!ends || ends > at);
      return {
        id: Number(r.id), title: r.title, subtitle: r.subtitle, ctaLabel: r.cta_label, linkUrl: r.link_url, placement: r.placement,
        sortOrder: int(r.sort_order), isActive: truthy(r.is_active), startsAt: local(r.starts_at), endsAt: local(r.ends_at),
        startsAtIso: iso(r.starts_at), endsAtIso: iso(r.ends_at), live,
        image: { url: uploadUrl(r.file_path), width: r.width === null ? null : Number(r.width), height: r.height === null ? null : Number(r.height) },
      };
    });
  }

  async function insertMedia(tx, file, adminId, context = 'banner') {
    const r = await tx.query(
      `INSERT INTO media_files (context, visibility, file_path, original_name, mime_type, size_bytes, width, height, checksum_sha256, uploaded_by, created_at)
       VALUES (?, 'public', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [context, file.filePath, String(file.originalName || context).slice(0, 255), file.mimeType, file.sizeBytes, file.width || null, file.height || null, file.checksum || null, adminId, stamp()],
    );
    return Number(r.insertId);
  }

  /** ลบแถว media ถ้าไม่มีที่อื่นใช้ — คืน path ของไฟล์ให้ลบหลัง commit (null = ยังมีที่ใช้อยู่) */
  async function dropMedia(tx, mediaId) {
    const m = await tx.queryOne('SELECT file_path FROM media_files WHERE id = ?', [mediaId]);
    if (!m) return null;
    const used = await tx.queryOne(
      `SELECT 1 AS u FROM categories WHERE image_media_id = ? UNION ALL SELECT 1 FROM brands WHERE logo_media_id = ? UNION ALL SELECT 1 FROM product_images WHERE media_id = ?
        UNION ALL SELECT 1 FROM banners WHERE media_id = ? LIMIT 1`, [mediaId, mediaId, mediaId, mediaId]);
    if (used) return null;
    await tx.query('DELETE FROM media_files WHERE id = ?', [mediaId]);
    return m.file_path;
  }

  const bannerVals = (b) => [b.title, b.subtitle || null, b.ctaLabel || null, b.linkUrl || null, b.placement || 'hero', b.sortOrder || 0, b.isActive === false ? 0 : 1, b.startsAt || null, b.endsAt || null];

  async function bannerCreate(b, file, { adminId, ip }) {
    if (!file) throw AppError.badRequest('กรุณาเลือกรูปแบนเนอร์', undefined, 'FILE_REQUIRED');
    return db.withTransaction(async (tx) => {
      const mediaId = await insertMedia(tx, file, adminId);
      const at = stamp();
      const r = await tx.query(
        `INSERT INTO banners (title, subtitle, cta_label, link_url, placement, sort_order, is_active, starts_at, ends_at, media_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [...bannerVals(b), mediaId, at, at],
      );
      await audit.log(tx, { adminId, ip, action: 'banner.create', entityType: 'banner', entityId: Number(r.insertId), details: { title: b.title, placement: b.placement } });
      return Number(r.insertId);
    });
  }

  async function bannerUpdate(id, b, file, { adminId, ip }) {
    const old = await db.withTransaction(async (tx) => {
      const cur = await tx.queryOne('SELECT bn.*, mf.file_path FROM banners bn JOIN media_files mf ON mf.id = bn.media_id WHERE bn.id = ?', [id]);
      if (!cur) throw AppError.notFound('ไม่พบแบนเนอร์นี้', 'BANNER_NOT_FOUND');
      const mediaId = file ? await insertMedia(tx, file, adminId) : Number(cur.media_id);
      await tx.query(
        `UPDATE banners SET title = ?, subtitle = ?, cta_label = ?, link_url = ?, placement = ?, sort_order = ?, is_active = ?, starts_at = ?, ends_at = ?,
                media_id = ?, updated_at = ? WHERE id = ?`,
        [...bannerVals(b), mediaId, stamp(), id],
      );
      let orphan = null;
      if (file) {
        const still = await tx.queryOne('SELECT id FROM banners WHERE media_id = ? LIMIT 1', [cur.media_id]);
        if (!still) { await tx.query('DELETE FROM media_files WHERE id = ?', [cur.media_id]); orphan = cur.file_path; }
      }
      await audit.log(tx, { adminId, ip, action: 'banner.update', entityType: 'banner', entityId: Number(id), details: { title: b.title, imageReplaced: !!file, isActive: b.isActive } });
      return orphan;
    });
    if (old) await removeFile(old, 'public').catch(() => {});
  }

  async function bannerRemove(id, { adminId, ip }) {
    const path = await db.withTransaction(async (tx) => {
      const cur = await tx.queryOne('SELECT bn.*, mf.file_path FROM banners bn JOIN media_files mf ON mf.id = bn.media_id WHERE bn.id = ?', [id]);
      if (!cur) throw AppError.notFound('ไม่พบแบนเนอร์นี้', 'BANNER_NOT_FOUND');
      await tx.query('DELETE FROM banners WHERE id = ?', [id]);
      const still = await tx.queryOne('SELECT id FROM banners WHERE media_id = ? LIMIT 1', [cur.media_id]);
      if (!still) await tx.query('DELETE FROM media_files WHERE id = ?', [cur.media_id]);
      await audit.log(tx, { adminId, ip, action: 'banner.delete', entityType: 'banner', entityId: Number(id), details: { title: cur.title } });
      return still ? null : cur.file_path;
    });
    if (path) await removeFile(path, 'public').catch(() => {});
  }

  return {
    brands: taxonomy('brand'),
    categories: taxonomy('category'),
    banners: { list: bannerList, create: bannerCreate, update: bannerUpdate, remove: bannerRemove },
  };
}

module.exports = { createAdminTaxonomyService };
