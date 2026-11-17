'use strict';

/**
 * server/services/admin/marketing.service.js — โปรโมชั่น · เงื่อนไขคะแนน · สิทธิ์วันเกิด · ของรางวัล · รายการแลก (Phase 8.5)
 * ---------------------------------------------------------------------------
 * โปรโมชั่น   list (live/scheduled/ended/inactive/deleted — ไม่รวมคูปองส่วนตัวจากการแลกคะแนน) · detail · create · update
 *             targets (หมวด/แบรนด์/สินค้า) แทนที่ทั้งชุด · รหัสซ้ำ 409 · จำกัดสิทธิ์ทั้งหมดต้อง ≥ จำนวนที่ใช้ไปแล้ว
 *             remove: เคยถูกใช้ → soft delete (deleted_at) ไม่งั้นลบจริง · รูปโปรโมชั่น (หน้าแรก) อัปโหลด/ลบ
 * คะแนน      loyalty_rules list/create/update (checkout.markPaid ใช้ rule ที่เปิดอยู่และอยู่ในช่วงเวลา id ล่าสุด)
 * วันเกิด      birthday_privileges list/create/update (ระบบใช้ตัวที่เปิดอยู่ id น้อยสุด)
 * ของรางวัล   rewards list/create/update/remove (ลบได้เฉพาะที่ไม่เคยถูกแลก)
 * รายการแลก   list · approve (item) · fulfill (item) · cancel (item ที่ยังไม่ส่งมอบ → คืนคะแนน type reversal + คืนจำนวนของรางวัล)
 *             คูปองออกให้ทันทีตอนแลก (fulfilled) จึงยกเลิกจากหน้านี้ไม่ได้
 */

const AppError = require('../../utils/AppError');
const time = require('../../utils/storeTime');
const { likeContains, num, int, truthy } = require('./common');

const uploadUrl = (p) => (p ? `/uploads/${String(p).split('/').map(encodeURIComponent).join('/')}` : null);

function createAdminMarketingService({ db, audit, removeFile = async () => {}, now = () => new Date(), timezone = '+07:00' }) {
  const stamp = (d = now()) => time.toDb(d, timezone);
  const local = (v) => (v ? time.fromDb(v, timezone).slice(0, 16) : null);
  const iso = (v) => time.iso(v, timezone);
  const requireReason = (r, field = 'note') => { if (!r || String(r).trim().length < 3) throw AppError.validation([{ field, message: 'กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร' }]); };

  // ================================================================ โปรโมชั่น
  function promoState(p, at) {
    if (p.deleted_at) return 'deleted';
    if (!truthy(p.is_active)) return 'inactive';
    if (time.fromDb(p.starts_at, timezone) > at) return 'scheduled';
    if (time.fromDb(p.ends_at, timezone) <= at || (p.usage_limit_total !== null && int(p.used_count) >= int(p.usage_limit_total))) return 'ended';
    return 'live';
  }
  const STATE_SQL = {
    live: "pr.deleted_at IS NULL AND pr.is_active = 1 AND pr.starts_at <= ? AND pr.ends_at > ? AND (pr.usage_limit_total IS NULL OR pr.used_count < pr.usage_limit_total)",
    scheduled: 'pr.deleted_at IS NULL AND pr.is_active = 1 AND pr.starts_at > ?',
    ended: 'pr.deleted_at IS NULL AND pr.is_active = 1 AND pr.starts_at <= ? AND (pr.ends_at <= ? OR (pr.usage_limit_total IS NOT NULL AND pr.used_count >= pr.usage_limit_total))',
    inactive: 'pr.deleted_at IS NULL AND pr.is_active = 0',
    deleted: 'pr.deleted_at IS NOT NULL',
  };
  const STATE_PARAMS = { live: 2, scheduled: 1, ended: 2, inactive: 0, deleted: 0 };

  function toPromo(p, at) {
    return {
      id: Number(p.id), name: p.name, description: p.description, code: p.code, discountType: p.discount_type, discountValue: num(p.discount_value),
      maxDiscount: num(p.max_discount_amount), minOrder: num(p.min_order_amount), appliesTo: p.applies_to,
      startsAt: local(p.starts_at), endsAt: local(p.ends_at), startsAtIso: iso(p.starts_at), endsAtIso: iso(p.ends_at),
      usageLimitTotal: p.usage_limit_total === null ? null : int(p.usage_limit_total), usageLimitPerUser: p.usage_limit_per_user === null ? null : int(p.usage_limit_per_user),
      usedCount: int(p.used_count), showOnHomepage: truthy(p.show_on_homepage), isActive: truthy(p.is_active),
      image: p.file_path ? { url: uploadUrl(p.file_path) } : null, state: promoState(p, at),
    };
  }

  async function promotions({ q, state, page = 1, limit = 30 } = {}) {
    const at = stamp();
    const where = ['pr.assigned_user_id IS NULL'];
    const params = [];
    if (state) { where.push(STATE_SQL[state]); for (let i = 0; i < STATE_PARAMS[state]; i += 1) params.push(at); }
    if (!state) where.push('pr.deleted_at IS NULL');
    if (q) { const like = likeContains(q); where.push("(pr.name LIKE ? ESCAPE '!' OR pr.code LIKE ? ESCAPE '!')"); params.push(like, like); }
    const sqlWhere = `WHERE ${where.join(' AND ')}`;
    const [{ n }] = await db.query(`SELECT COUNT(*) AS n FROM promotions pr ${sqlWhere}`, params);
    const rows = await db.query(
      `SELECT pr.*, mf.file_path FROM promotions pr LEFT JOIN media_files mf ON mf.id = pr.banner_media_id ${sqlWhere}
        ORDER BY pr.created_at DESC, pr.id DESC LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]);
    const [{ c }] = await db.query('SELECT COUNT(*) AS c FROM promotions WHERE assigned_user_id IS NOT NULL AND deleted_at IS NULL');
    return { items: rows.map((r) => toPromo(r, at)), meta: { page, limit, total: int(n) }, personalCoupons: int(c) };
  }

  async function findPromo(run, id) {
    const p = await run.queryOne('SELECT pr.*, mf.file_path FROM promotions pr LEFT JOIN media_files mf ON mf.id = pr.banner_media_id WHERE pr.id = ? AND pr.assigned_user_id IS NULL', [id]);
    if (!p) throw AppError.notFound('ไม่พบโปรโมชั่นนี้', 'PROMOTION_NOT_FOUND');
    return p;
  }

  async function promotionOptions() {
    const [categories, brands, products] = await Promise.all([
      db.query('SELECT id, name FROM categories ORDER BY sort_order, name'),
      db.query('SELECT id, name FROM brands ORDER BY sort_order, name'),
      db.query("SELECT id, name FROM products WHERE status <> 'archived' ORDER BY name"),
    ]);
    const m = (r) => ({ id: Number(r.id), name: r.name });
    return { categories: categories.map(m), brands: brands.map(m), products: products.map(m) };
  }

  async function promotion(id) {
    const p = await findPromo(db, id);
    const [targets, [{ n }]] = await Promise.all([
      db.query('SELECT category_id, brand_id, product_id FROM promotion_targets WHERE promotion_id = ?', [id]),
      db.query('SELECT COUNT(*) AS n FROM promotion_usages WHERE promotion_id = ? AND is_reverted = 0', [id]),
    ]);
    const ids = (k) => targets.filter((t) => t[k] !== null).map((t) => Number(t[k]));
    return {
      promotion: { ...toPromo(p, stamp()), categoryIds: ids('category_id'), brandIds: ids('brand_id'), productIds: ids('product_id'), usageCount: int(n) },
      options: await promotionOptions(),
    };
  }

  const PROMO_COLS = [
    ['name', 'name'], ['description', 'description'], ['code', 'code'], ['discountType', 'discount_type'], ['discountValue', 'discount_value'],
    ['maxDiscount', 'max_discount_amount'], ['minOrder', 'min_order_amount'], ['appliesTo', 'applies_to'], ['startsAt', 'starts_at'], ['endsAt', 'ends_at'],
    ['usageLimitTotal', 'usage_limit_total'], ['usageLimitPerUser', 'usage_limit_per_user'], ['showOnHomepage', 'show_on_homepage'], ['isActive', 'is_active'],
  ];
  const promoVals = (b) => PROMO_COLS.map(([k]) => {
    const v = b[k];
    if (v === undefined) return k === 'minOrder' ? 0 : null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (k === 'maxDiscount' && b.discountType !== 'percent') return null;
    return v;
  });
  const dupCode = (error) => (error.code === 'ER_DUP_ENTRY'
    ? AppError.conflict('รหัสส่วนลดนี้ถูกใช้แล้ว', 'CODE_TAKEN', [{ field: 'code', message: 'รหัสส่วนลดซ้ำ' }]) : error);

  async function writeTargets(tx, id, b) {
    await tx.query('DELETE FROM promotion_targets WHERE promotion_id = ?', [id]);
    if (b.appliesTo !== 'targets') return;
    const checks = [['categories', 'category_id', b.categoryIds, 'categoryIds'], ['brands', 'brand_id', b.brandIds, 'brandIds'], ['products', 'product_id', b.productIds, 'productIds']];
    for (const [table, col, list, field] of checks) {
      const uniq = [...new Set(list || [])];
      if (!uniq.length) continue;
      const found = await tx.query(`SELECT id FROM ${table} WHERE id IN (${uniq.map(() => '?').join(',')})`, uniq);
      if (found.length !== uniq.length) throw AppError.validation([{ field, message: 'มีรายการที่ไม่พบในระบบ' }]);
      for (const tid of uniq) {
        await tx.query(`INSERT INTO promotion_targets (promotion_id, ${col}) VALUES (?, ?)`, [id, tid]);
      }
    }
  }

  async function createPromotion(b, { adminId, ip }) {
    const id = await db.withTransaction(async (tx) => {
      const at = stamp();
      let r;
      try {
        r = await tx.query(
          `INSERT INTO promotions (${PROMO_COLS.map(([, c]) => c).join(', ')}, used_count, created_by, created_at, updated_at)
           VALUES (${PROMO_COLS.map(() => '?').join(', ')}, 0, ?, ?, ?)`, [...promoVals(b), adminId, at, at]);
      } catch (error) { throw dupCode(error); }
      const newId = Number(r.insertId);
      await writeTargets(tx, newId, b);
      await audit.log(tx, { adminId, ip, action: 'promotion.create', entityType: 'promotion', entityId: newId, details: { name: b.name, code: b.code || null } });
      return newId;
    });
    return promotion(id);
  }

  async function updatePromotion(id, b, { adminId, ip }) {
    await db.withTransaction(async (tx) => {
      const p = await findPromo(tx, id);
      if (p.deleted_at) throw AppError.conflict('โปรโมชั่นนี้ถูกลบแล้ว แก้ไขไม่ได้', 'PROMOTION_DELETED');
      if (b.usageLimitTotal !== null && b.usageLimitTotal !== undefined && b.usageLimitTotal < int(p.used_count)) {
        throw AppError.validation([{ field: 'usageLimitTotal', message: `ต้องไม่น้อยกว่าจำนวนที่ใช้ไปแล้ว (${int(p.used_count)})` }]);
      }
      try {
        await tx.query(`UPDATE promotions SET ${PROMO_COLS.map(([, c]) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, [...promoVals(b), stamp(), id]);
      } catch (error) { throw dupCode(error); }
      await writeTargets(tx, id, b);
      await audit.log(tx, { adminId, ip, action: 'promotion.update', entityType: 'promotion', entityId: Number(id), details: { name: b.name, code: b.code || null, isActive: b.isActive } });
    });
    return promotion(id);
  }

  async function removePromotion(id, { adminId, ip }) {
    const out = await db.withTransaction(async (tx) => {
      const p = await findPromo(tx, id);
      if (p.deleted_at) throw AppError.conflict('โปรโมชั่นนี้ถูกลบแล้ว', 'PROMOTION_DELETED');
      const [{ n }] = await tx.query('SELECT COUNT(*) AS n FROM promotion_usages WHERE promotion_id = ?', [id]);
      const used = int(n) > 0 || int(p.used_count) > 0;
      if (used) {
        await tx.query('UPDATE promotions SET deleted_at = ?, is_active = 0, show_on_homepage = 0, updated_at = ? WHERE id = ?', [stamp(), stamp(), id]);
      } else {
        await tx.query('UPDATE banners SET promotion_id = NULL WHERE promotion_id = ?', [id]);
        await tx.query('DELETE FROM promotions WHERE id = ?', [id]);
        if (p.banner_media_id) await tx.query('DELETE FROM media_files WHERE id = ?', [p.banner_media_id]);
      }
      await audit.log(tx, { adminId, ip, action: 'promotion.delete', entityType: 'promotion', entityId: Number(id), details: { name: p.name, code: p.code, soft: used } });
      return { soft: used, file: !used && p.file_path ? p.file_path : null };
    });
    if (out.file) await removeFile(out.file, 'public').catch(() => {});
    return { soft: out.soft };
  }

  async function setPromotionImage(id, file, { adminId, ip }) {
    if (!file) throw AppError.badRequest('กรุณาเลือกรูป', undefined, 'FILE_REQUIRED');
    const old = await db.withTransaction(async (tx) => {
      const p = await findPromo(tx, id);
      const m = await tx.query(
        `INSERT INTO media_files (context, visibility, file_path, original_name, mime_type, size_bytes, width, height, checksum_sha256, uploaded_by, created_at)
         VALUES ('promotion', 'public', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [file.filePath, String(file.originalName || 'promotion').slice(0, 255), file.mimeType, file.sizeBytes, file.width || null, file.height || null, file.checksum || null, adminId, stamp()]);
      await tx.query('UPDATE promotions SET banner_media_id = ?, updated_at = ? WHERE id = ?', [Number(m.insertId), stamp(), id]);
      if (p.banner_media_id) await tx.query('DELETE FROM media_files WHERE id = ?', [p.banner_media_id]);
      await audit.log(tx, { adminId, ip, action: 'promotion.image', entityType: 'promotion', entityId: Number(id), details: { replaced: !!p.banner_media_id } });
      return p.file_path;
    });
    if (old) await removeFile(old, 'public').catch(() => {});
    return promotion(id);
  }

  async function removePromotionImage(id, { adminId, ip }) {
    const old = await db.withTransaction(async (tx) => {
      const p = await findPromo(tx, id);
      if (!p.banner_media_id) throw AppError.notFound('โปรโมชั่นนี้ไม่มีรูป', 'IMAGE_NOT_FOUND');
      await tx.query('UPDATE promotions SET banner_media_id = NULL, updated_at = ? WHERE id = ?', [stamp(), id]);
      await tx.query('DELETE FROM media_files WHERE id = ?', [p.banner_media_id]);
      await audit.log(tx, { adminId, ip, action: 'promotion.image', entityType: 'promotion', entityId: Number(id), details: { removed: true } });
      return p.file_path;
    });
    await removeFile(old, 'public').catch(() => {});
    return promotion(id);
  }

  // ================================================================ เงื่อนไขคะแนน
  const toRule = (r) => ({
    id: Number(r.id), name: r.name, amountPerPoint: num(r.amount_per_point), multiplier: num(r.multiplier), minOrderAmount: num(r.min_order_amount),
    pointsExpiryDays: r.points_expiry_days === null ? null : int(r.points_expiry_days), isActive: truthy(r.is_active), startsAt: local(r.starts_at), endsAt: local(r.ends_at),
  });
  async function rules() {
    const rows = await db.query('SELECT * FROM loyalty_rules ORDER BY id DESC');
    const at = stamp();
    const live = rows.find((r) => truthy(r.is_active) && (!r.starts_at || time.fromDb(r.starts_at, timezone) <= at) && (!r.ends_at || time.fromDb(r.ends_at, timezone) > at));
    return rows.map((r) => ({ ...toRule(r), inUse: !!live && Number(live.id) === Number(r.id) }));
  }
  const ruleVals = (b) => [b.name, b.amountPerPoint, b.multiplier ?? 1, b.minOrderAmount ?? 0, b.pointsExpiryDays ?? null, b.isActive === false ? 0 : 1, b.startsAt || null, b.endsAt || null];
  async function saveRule(id, b, { adminId, ip }) {
    if (b.startsAt && b.endsAt && b.endsAt <= b.startsAt) throw AppError.validation([{ field: 'endsAt', message: 'เวลาสิ้นสุดต้องหลังเวลาเริ่ม' }]);
    await db.withTransaction(async (tx) => {
      const at = stamp();
      let rid = id;
      if (id) {
        const r = await tx.query(`UPDATE loyalty_rules SET name = ?, amount_per_point = ?, multiplier = ?, min_order_amount = ?, points_expiry_days = ?, is_active = ?,
                                  starts_at = ?, ends_at = ?, updated_at = ? WHERE id = ?`, [...ruleVals(b), at, id]);
        if (Number(r.affectedRows) !== 1) throw AppError.notFound('ไม่พบเงื่อนไขนี้', 'RULE_NOT_FOUND');
      } else {
        const r = await tx.query(`INSERT INTO loyalty_rules (name, amount_per_point, multiplier, min_order_amount, points_expiry_days, is_active, starts_at, ends_at, created_at, updated_at)
                                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [...ruleVals(b), at, at]);
        rid = Number(r.insertId);
      }
      await audit.log(tx, { adminId, ip, action: id ? 'loyalty.update' : 'loyalty.create', entityType: 'loyalty_rule', entityId: Number(rid), details: { name: b.name, amountPerPoint: b.amountPerPoint, multiplier: b.multiplier, isActive: b.isActive } });
    });
    return rules();
  }

  // ================================================================ สิทธิ์วันเกิด
  const toPriv = (r) => ({
    id: Number(r.id), name: r.name, description: r.description, validScope: r.valid_scope, discountType: r.discount_type, discountValue: num(r.discount_value),
    maxDiscount: num(r.max_discount_amount), minOrderAmount: num(r.min_order_amount), bonusPoints: int(r.bonus_points),
    stackableWithPromo: truthy(r.stackable_with_promo), isActive: truthy(r.is_active),
  });
  async function birthdays() {
    const rows = await db.query('SELECT * FROM birthday_privileges ORDER BY id');
    const live = rows.find((r) => truthy(r.is_active));
    return rows.map((r) => ({ ...toPriv(r), inUse: !!live && Number(live.id) === Number(r.id) }));
  }
  async function saveBirthday(id, b, { adminId, ip }) {
    const discount = b.discountType && b.discountValue > 0;
    const vals = [b.name, b.description || null, b.validScope || 'birth_month', discount ? b.discountType : null, discount ? b.discountValue : null,
      discount && b.discountType === 'percent' ? (b.maxDiscount ?? null) : null, b.minOrderAmount ?? 0, b.bonusPoints ?? 0, b.stackableWithPromo ? 1 : 0, b.isActive === false ? 0 : 1];
    await db.withTransaction(async (tx) => {
      const at = stamp();
      let rid = id;
      if (id) {
        const r = await tx.query(`UPDATE birthday_privileges SET name = ?, description = ?, valid_scope = ?, discount_type = ?, discount_value = ?, max_discount_amount = ?,
                                  min_order_amount = ?, bonus_points = ?, stackable_with_promo = ?, is_active = ?, updated_at = ? WHERE id = ?`, [...vals, at, id]);
        if (Number(r.affectedRows) !== 1) throw AppError.notFound('ไม่พบสิทธิ์นี้', 'PRIVILEGE_NOT_FOUND');
      } else {
        const r = await tx.query(`INSERT INTO birthday_privileges (name, description, valid_scope, discount_type, discount_value, max_discount_amount, min_order_amount,
                                  bonus_points, stackable_with_promo, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [...vals, at, at]);
        rid = Number(r.insertId);
      }
      await audit.log(tx, { adminId, ip, action: id ? 'birthday.update' : 'birthday.create', entityType: 'birthday_privilege', entityId: Number(rid), details: { name: b.name, isActive: b.isActive } });
    });
    return birthdays();
  }

  // ================================================================ ของรางวัล
  const toReward = (r) => ({
    id: Number(r.id), name: r.name, description: r.description, rewardType: r.reward_type, pointsRequired: int(r.points_required),
    couponDiscountType: r.coupon_discount_type, couponDiscountValue: num(r.coupon_discount_value), couponValidDays: r.coupon_valid_days === null ? null : int(r.coupon_valid_days),
    couponMinOrder: num(r.coupon_min_order), stockQuantity: r.stock_quantity === null ? null : int(r.stock_quantity),
    perUserLimit: r.per_user_limit === null ? null : int(r.per_user_limit), sortOrder: int(r.sort_order), isActive: truthy(r.is_active),
    startsAt: local(r.starts_at), endsAt: local(r.ends_at), redeemed: int(r.redeemed), pending: int(r.pending),
  });
  async function rewards() {
    const rows = await db.query(
      `SELECT r.*, (SELECT COUNT(*) FROM reward_redemptions x WHERE x.reward_id = r.id AND x.status <> 'cancelled') AS redeemed,
              (SELECT COUNT(*) FROM reward_redemptions x WHERE x.reward_id = r.id AND x.status IN ('pending','approved')) AS pending
         FROM rewards r ORDER BY r.sort_order, r.id`);
    return rows.map(toReward);
  }
  async function saveReward(id, b, { adminId, ip }) {
    const coupon = b.rewardType === 'coupon';
    const vals = [b.name, b.description || null, b.rewardType, b.pointsRequired,
      coupon ? b.couponDiscountType : null, coupon ? b.couponDiscountValue : null, coupon ? b.couponValidDays : null, coupon ? (b.couponMinOrder ?? 0) : null,
      b.stockQuantity ?? null, b.perUserLimit ?? null, b.sortOrder ?? 0, b.isActive === false ? 0 : 1, b.startsAt || null, b.endsAt || null];
    await db.withTransaction(async (tx) => {
      const at = stamp();
      let rid = id;
      if (id) {
        const cur = await tx.queryOne('SELECT reward_type FROM rewards WHERE id = ?', [id]);
        if (!cur) throw AppError.notFound('ไม่พบของรางวัลนี้', 'REWARD_NOT_FOUND');
        const [{ n }] = await tx.query('SELECT COUNT(*) AS n FROM reward_redemptions WHERE reward_id = ?', [id]);
        if (int(n) > 0 && cur.reward_type !== b.rewardType) throw AppError.validation([{ field: 'rewardType', message: 'มีการแลกไปแล้ว เปลี่ยนประเภทไม่ได้' }]);
        await tx.query(`UPDATE rewards SET name = ?, description = ?, reward_type = ?, points_required = ?, coupon_discount_type = ?, coupon_discount_value = ?,
                        coupon_valid_days = ?, coupon_min_order = ?, stock_quantity = ?, per_user_limit = ?, sort_order = ?, is_active = ?, starts_at = ?, ends_at = ?,
                        updated_at = ? WHERE id = ?`, [...vals, at, id]);
      } else {
        const r = await tx.query(`INSERT INTO rewards (name, description, reward_type, points_required, coupon_discount_type, coupon_discount_value, coupon_valid_days,
                        coupon_min_order, stock_quantity, per_user_limit, sort_order, is_active, starts_at, ends_at, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [...vals, at, at]);
        rid = Number(r.insertId);
      }
      await audit.log(tx, { adminId, ip, action: id ? 'reward.update' : 'reward.create', entityType: 'reward', entityId: Number(rid), details: { name: b.name, type: b.rewardType, points: b.pointsRequired } });
    });
    return rewards();
  }
  async function removeReward(id, { adminId, ip }) {
    await db.withTransaction(async (tx) => {
      const r = await tx.queryOne('SELECT name FROM rewards WHERE id = ?', [id]);
      if (!r) throw AppError.notFound('ไม่พบของรางวัลนี้', 'REWARD_NOT_FOUND');
      const [{ n }] = await tx.query('SELECT COUNT(*) AS n FROM reward_redemptions WHERE reward_id = ?', [id]);
      if (int(n) > 0) throw AppError.conflict('ของรางวัลนี้เคยถูกแลกแล้ว ลบไม่ได้ — ให้ปิดการแลกแทน', 'IN_USE');
      await tx.query('DELETE FROM rewards WHERE id = ?', [id]);
      await audit.log(tx, { adminId, ip, action: 'reward.delete', entityType: 'reward', entityId: Number(id), details: { name: r.name } });
    });
    return rewards();
  }

  // ================================================================ รายการแลกของรางวัล
  const REDEEM_SELECT = `
    SELECT x.*, r.name AS reward_name, r.reward_type, u.first_name, u.last_name, u.email, u.phone, p.code AS coupon_code,
           h.first_name AS h_first, h.last_name AS h_last
      FROM reward_redemptions x
      JOIN rewards r ON r.id = x.reward_id
      JOIN users u ON u.id = x.user_id
      LEFT JOIN promotions p ON p.id = x.promotion_id
      LEFT JOIN users h ON h.id = x.handled_by`;
  function toRedemption(x) {
    const item = x.reward_type === 'item';
    return {
      id: Number(x.id), code: x.redemption_code, reward: x.reward_name, type: x.reward_type, pointsSpent: int(x.points_spent), status: x.status,
      couponCode: x.coupon_code, note: x.note, createdAt: iso(x.created_at), fulfilledAt: iso(x.fulfilled_at), cancelledAt: iso(x.cancelled_at),
      handledBy: x.h_first ? `${x.h_first} ${x.h_last}`.trim() : null,
      member: { id: Number(x.user_id), name: `${x.first_name} ${x.last_name}`.trim(), email: x.email, phone: x.phone },
      allowed: {
        approve: item && x.status === 'pending',
        fulfill: item && ['pending', 'approved'].includes(x.status),
        cancel: item && ['pending', 'approved'].includes(x.status),
      },
    };
  }
  async function redemptions({ status, q, page = 1, limit = 30 } = {}) {
    const where = [];
    const params = [];
    if (status) { where.push('x.status = ?'); params.push(status); }
    if (q) {
      const like = likeContains(q);
      where.push(`(x.redemption_code LIKE ? ESCAPE '!' OR u.email LIKE ? ESCAPE '!' OR u.first_name LIKE ? ESCAPE '!' OR u.last_name LIKE ? ESCAPE '!' OR r.name LIKE ? ESCAPE '!')`);
      params.push(like, like, like, like, like);
    }
    const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ n }] = await db.query(`SELECT COUNT(*) AS n FROM reward_redemptions x JOIN rewards r ON r.id = x.reward_id JOIN users u ON u.id = x.user_id ${sqlWhere}`, params);
    const rows = await db.query(`${REDEEM_SELECT} ${sqlWhere} ORDER BY x.created_at DESC, x.id DESC LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]);
    return { items: rows.map(toRedemption), meta: { page, limit, total: int(n) } };
  }

  async function redemptionAction(id, { action, note = null }, { adminId, ip }) {
    if (action === 'cancel') requireReason(note);
    await db.withTransaction(async (tx) => {
      const x = await tx.queryOne(`${REDEEM_SELECT} WHERE x.id = ?`, [id]);
      if (!x) throw AppError.notFound('ไม่พบรายการแลกนี้', 'REDEMPTION_NOT_FOUND');
      const allowed = toRedemption(x).allowed;
      if (!allowed[action]) throw AppError.conflict(x.reward_type === 'coupon' ? 'คูปองออกให้สมาชิกแล้ว ดำเนินการจากหน้านี้ไม่ได้' : 'สถานะรายการแลกนี้ทำรายการนี้ไม่ได้', 'REDEMPTION_STATE');
      const at = stamp();
      const from = x.status;
      if (action === 'approve') {
        const r = await tx.query("UPDATE reward_redemptions SET status = 'approved', handled_by = ?, note = COALESCE(?, note), updated_at = ? WHERE id = ? AND status = 'pending'", [adminId, note, at, id]);
        if (Number(r.affectedRows) !== 1) throw AppError.conflict('สถานะเพิ่งเปลี่ยน กรุณาโหลดใหม่', 'REDEMPTION_STATE');
      } else if (action === 'fulfill') {
        const r = await tx.query("UPDATE reward_redemptions SET status = 'fulfilled', fulfilled_at = ?, handled_by = ?, note = COALESCE(?, note), updated_at = ? WHERE id = ? AND status IN ('pending','approved')",
          [at, adminId, note, at, id]);
        if (Number(r.affectedRows) !== 1) throw AppError.conflict('สถานะเพิ่งเปลี่ยน กรุณาโหลดใหม่', 'REDEMPTION_STATE');
      } else {
        const r = await tx.query("UPDATE reward_redemptions SET status = 'cancelled', cancelled_at = ?, handled_by = ?, note = ?, updated_at = ? WHERE id = ? AND status IN ('pending','approved')",
          [at, adminId, note, at, id]);
        if (Number(r.affectedRows) !== 1) throw AppError.conflict('สถานะเพิ่งเปลี่ยน กรุณาโหลดใหม่', 'REDEMPTION_STATE');
        // คืนคะแนน + คืนจำนวนของรางวัล
        const pts = int(x.points_spent);
        await tx.query('UPDATE loyalty_accounts SET points_balance = points_balance + ?, lifetime_redeemed = CASE WHEN lifetime_redeemed >= ? THEN lifetime_redeemed - ? ELSE 0 END WHERE user_id = ?',
          [pts, pts, pts, x.user_id]);
        const { points_balance: bal } = await tx.queryOne('SELECT points_balance FROM loyalty_accounts WHERE user_id = ?', [x.user_id]);
        await tx.query(
          `INSERT INTO point_transactions (user_id, type, points, balance_after, reference_type, reference_id, description, created_by, created_at)
           VALUES (?, 'reversal', ?, ?, 'reward_redemption', ?, ?, ?, ?)`,
          [x.user_id, pts, bal, id, `คืนคะแนน: ยกเลิกการแลก ${x.reward_name} (${note})`.slice(0, 255), adminId, at]);
        await tx.query('UPDATE rewards SET stock_quantity = stock_quantity + 1 WHERE id = ? AND stock_quantity IS NOT NULL', [x.reward_id]);
      }
      await audit.log(tx, { adminId, ip, action: `redemption.${action}`, entityType: 'reward_redemption', entityId: Number(id), details: { code: x.redemption_code, reward: x.reward_name, from, note } });
    });
    return toRedemption(await db.queryOne(`${REDEEM_SELECT} WHERE x.id = ?`, [id]));
  }

  return {
    promotions, promotion, promotionOptions, createPromotion, updatePromotion, removePromotion, setPromotionImage, removePromotionImage,
    rules, saveRule, birthdays, saveBirthday, rewards, saveReward, removeReward, redemptions, redemptionAction,
  };
}

module.exports = { createAdminMarketingService };
