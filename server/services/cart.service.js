'use strict';

/**
 * server/services/cart.service.js — ตะกร้าสินค้าและรายการโปรด (Phase 7)
 * ---------------------------------------------------------------------------
 * ตะกร้า (cart_items อ้างอิง SKU = สี × ไซซ์)
 *   lines()        รายการพร้อมราคาปัจจุบัน สถานะ และจำนวนสูงสุดที่เลือกได้
 *   summary()      lines + ยอดรวม + ค่าส่งตามค่าตั้ง (ยังไม่รวมส่วนลด — ส่วนลดคิดตอน checkout)
 *   add()          เพิ่ม/รวมจำนวน · ไม่เกินของที่เหลือ และไม่เกิน order.max_qty_per_item
 *   setQuantity(), remove(), count()
 * ตะกร้าไม่กันสต็อก — กันจริงตอนสร้างคำสั่งซื้อ (checkout.service.js)
 *
 * รายการโปรด (wishlists อ้างอิงสินค้า)
 *   wishlist(), addWishlist(), removeWishlist()
 */

const AppError = require('../utils/AppError');
const { totals } = require('./pricing');

const DB_MAX_QTY = 10; // CHECK chk_cart_items_qty

const LINE_SQL = `
  SELECT ci.id, ci.variant_id, ci.quantity,
         pv.sku, pv.is_active AS variant_active,
         pc.id AS color_id, pc.color_name, pc.color_code, pc.color_hex, pc.is_active AS color_active,
         s.label AS size_label, s.eu_size,
         p.id AS product_id, p.slug, p.name, p.status, p.brand_id, p.category_id, p.is_bookable,
         p.base_price, p.sale_price,
         b.name AS brand_name, b.is_active AS brand_active, cat.is_active AS category_active,
         COALESCE(i.quantity_on_hand - i.quantity_reserved, 0) AS available,
         (SELECT mf.file_path FROM product_images pi JOIN media_files mf ON mf.id = pi.media_id AND mf.visibility = 'public'
           WHERE pi.product_id = p.id AND (pi.color_id = pc.id OR pi.color_id IS NULL)
           ORDER BY (pi.color_id IS NULL), pi.is_primary DESC, pi.sort_order, pi.id LIMIT 1) AS image_path
    FROM cart_items ci
    JOIN product_variants pv ON pv.id = ci.variant_id
    JOIN product_colors pc   ON pc.id = pv.color_id
    JOIN sizes s             ON s.id = pv.size_id
    JOIN products p          ON p.id = pv.product_id
    JOIN brands b            ON b.id = p.brand_id
    JOIN categories cat      ON cat.id = p.category_id
    LEFT JOIN inventory i    ON i.variant_id = pv.id`;

const VARIANT_SQL = `
  SELECT pv.id, pv.sku, pv.is_active AS variant_active, pc.is_active AS color_active, pc.color_name, s.label AS size_label,
         p.id AS product_id, p.name, p.status, p.is_bookable, p.base_price, p.sale_price,
         b.is_active AS brand_active, cat.is_active AS category_active,
         COALESCE(i.quantity_on_hand - i.quantity_reserved, 0) AS available
    FROM product_variants pv
    JOIN product_colors pc ON pc.id = pv.color_id
    JOIN sizes s           ON s.id = pv.size_id
    JOIN products p        ON p.id = pv.product_id
    JOIN brands b          ON b.id = p.brand_id
    JOIN categories cat    ON cat.id = p.category_id
    LEFT JOIN inventory i  ON i.variant_id = pv.id
   WHERE pv.id = ?`;

const truthy = (v) => v === 1 || v === true;
const uploadUrl = (p) => (p ? `/uploads/${String(p).split('/').map(encodeURIComponent).join('/')}` : null);

/** สินค้านี้ขายได้หรือไม่ (เปิดทุกชั้น: SKU สี สินค้า แบรนด์ หมวด) */
function isSellable(r) {
  return truthy(r.variant_active) && truthy(r.color_active) && r.status === 'active' && truthy(r.brand_active) && truthy(r.category_active);
}

function createCartService({ db, settings }) {
  /** ค่าตั้งที่ใช้กับตะกร้า (อ่านใหม่ทุกครั้ง เพื่อให้ Admin เปลี่ยนแล้วมีผลทันที) */
  async function config() {
    const s = await settings();
    return {
      maxQty: Math.max(1, Math.min(DB_MAX_QTY, Math.trunc(s['order.max_qty_per_item'] ?? 5))),
      flatFee: Number(s['shipping.flat_fee'] ?? 0),
      freeThreshold: s['shipping.free_threshold'] === null || s['shipping.free_threshold'] === undefined ? null : Number(s['shipping.free_threshold']),
    };
  }

  function toLine(r, maxQty) {
    const available = Math.max(0, Number(r.available) || 0);
    const sellable = isSellable(r);
    const unit = Number(r.sale_price ?? r.base_price);
    let status = 'ok';
    if (!sellable) status = 'unavailable';
    else if (available === 0) status = 'out_of_stock';
    else if (available < r.quantity) status = 'insufficient';
    return {
      id: Number(r.id),
      variantId: Number(r.variant_id),
      sku: r.sku,
      productId: Number(r.product_id),
      brandId: Number(r.brand_id),
      categoryId: Number(r.category_id),
      slug: r.slug,
      name: r.name,
      brandName: r.brand_name,
      color: { id: Number(r.color_id), name: r.color_name, code: r.color_code, hex: r.color_hex },
      size: { label: r.size_label, eu: Number(r.eu_size) },
      image: r.image_path ? { url: uploadUrl(r.image_path) } : null,
      unitPrice: unit,
      basePrice: Number(r.base_price),
      quantity: Number(r.quantity),
      lineTotal: Math.round(unit * Number(r.quantity) * 100) / 100,
      available: sellable ? available : 0,
      maxQuantity: sellable ? Math.min(maxQty, available) : 0,
      status,
      isBookable: truthy(r.is_bookable),
    };
  }

  async function lines(userId, run = db) {
    const cfg = await config();
    const rows = await run.query(`${LINE_SQL} WHERE ci.user_id = ? ORDER BY ci.created_at DESC, ci.id DESC`, [userId]);
    return rows.map((r) => toLine(r, cfg.maxQty));
  }

  async function summary(userId) {
    const cfg = await config();
    const items = await lines(userId);
    const ready = items.filter((l) => l.status === 'ok');
    const subtotal = ready.reduce((s, l) => s + l.lineTotal, 0);
    return {
      items,
      count: items.reduce((s, l) => s + l.quantity, 0),
      canCheckout: items.length > 0 && ready.length === items.length,
      ...totals({ subtotal, flatFee: cfg.flatFee, freeThreshold: cfg.freeThreshold }),
      freeShippingThreshold: cfg.freeThreshold,
    };
  }

  async function count(userId) {
    const [r] = await db.query('SELECT COALESCE(SUM(quantity), 0) AS n FROM cart_items WHERE user_id = ?', [userId]);
    return Number(r.n) || 0;
  }

  async function sellableVariant(variantId) {
    const v = await db.queryOne(VARIANT_SQL, [variantId]);
    if (!v) throw AppError.notFound('ไม่พบสินค้าตัวเลือกนี้', 'VARIANT_NOT_FOUND');
    if (!isSellable(v)) throw AppError.conflict('สินค้านี้หยุดจำหน่ายแล้ว', 'PRODUCT_UNAVAILABLE');
    return v;
  }

  function stockError(v, wanted) {
    const left = Math.max(0, Number(v.available));
    return AppError.conflict(
      left === 0 ? `${v.name} สี ${v.color_name} ไซซ์ ${v.size_label} หมดแล้ว` : `${v.name} ไซซ์ ${v.size_label} เหลือ ${left} คู่ (ต้องการ ${wanted})`,
      'OUT_OF_STOCK',
      [{ field: 'quantity', message: `เหลือ ${left} คู่` }],
    );
  }

  async function add(userId, { variantId, quantity = 1 }) {
    const cfg = await config();
    const v = await sellableVariant(variantId);
    const existing = await db.queryOne('SELECT id, quantity FROM cart_items WHERE user_id = ? AND variant_id = ?', [userId, variantId]);
    const next = (existing ? Number(existing.quantity) : 0) + quantity;
    if (next > cfg.maxQty) {
      throw AppError.conflict(`สั่งได้สูงสุด ${cfg.maxQty} คู่ต่อรายการ`, 'QTY_LIMIT', [{ field: 'quantity', message: `สูงสุด ${cfg.maxQty} คู่` }]);
    }
    if (next > Number(v.available)) throw stockError(v, next);
    if (existing) {
      await db.query('UPDATE cart_items SET quantity = ? WHERE id = ? AND user_id = ?', [next, existing.id, userId]);
    } else {
      try {
        await db.query('INSERT INTO cart_items (user_id, variant_id, quantity) VALUES (?, ?, ?)', [userId, variantId, next]);
      } catch (error) {
        // กดเพิ่มพร้อมกันสองครั้ง → แถวถูกสร้างไปแล้ว ให้รวมจำนวนแทน
        if (error.code !== 'ER_DUP_ENTRY') throw error;
        await db.query(
          'UPDATE cart_items SET quantity = quantity + ? WHERE user_id = ? AND variant_id = ? AND quantity + ? <= ?',
          [quantity, userId, variantId, quantity, Math.min(cfg.maxQty, Number(v.available))],
        );
      }
    }
    return summary(userId);
  }

  async function setQuantity(userId, itemId, quantity) {
    const cfg = await config();
    const item = await db.queryOne('SELECT id, variant_id FROM cart_items WHERE id = ? AND user_id = ?', [itemId, userId]);
    if (!item) throw AppError.notFound('ไม่พบรายการนี้ในตะกร้า', 'CART_ITEM_NOT_FOUND');
    if (quantity > cfg.maxQty) throw AppError.conflict(`สั่งได้สูงสุด ${cfg.maxQty} คู่ต่อรายการ`, 'QTY_LIMIT', [{ field: 'quantity', message: `สูงสุด ${cfg.maxQty} คู่` }]);
    const v = await sellableVariant(item.variant_id);
    if (quantity > Number(v.available)) throw stockError(v, quantity);
    await db.query('UPDATE cart_items SET quantity = ? WHERE id = ? AND user_id = ?', [quantity, itemId, userId]);
    return summary(userId);
  }

  async function remove(userId, itemId) {
    const r = await db.query('DELETE FROM cart_items WHERE id = ? AND user_id = ?', [itemId, userId]);
    if (Number(r.affectedRows) === 0) throw AppError.notFound('ไม่พบรายการนี้ในตะกร้า', 'CART_ITEM_NOT_FOUND');
    return summary(userId);
  }

  // ---------------------------------------------------------------- wishlist
  async function wishlist(userId) {
    const rows = await db.query(
      `SELECT w.product_id, w.created_at, c.slug, c.name, c.brand_name, c.base_price, c.sale_price, c.effective_price,
              c.stock_status, c.primary_image, c.category_slug, c.status, c.model,
              (SELECT pc.color_hex FROM product_colors pc WHERE pc.product_id = c.id AND pc.is_active = 1 ORDER BY pc.sort_order, pc.id LIMIT 1) AS color_hex,
              (SELECT COUNT(*) FROM product_colors pc WHERE pc.product_id = c.id AND pc.is_active = 1) AS color_count
         FROM wishlists w JOIN v_product_catalog c ON c.id = w.product_id
        WHERE w.user_id = ?
        ORDER BY w.created_at DESC, w.id DESC`,
      [userId],
    );
    return rows.map((r) => ({
      productId: Number(r.product_id),
      slug: r.slug,
      name: r.name,
      model: r.model,
      brandName: r.brand_name,
      categorySlug: r.category_slug,
      price: { base: Number(r.base_price), sale: r.sale_price === null ? null : Number(r.sale_price), effective: Number(r.effective_price) },
      stockStatus: r.status === 'active' ? r.stock_status : 'unavailable',
      image: r.primary_image ? { url: uploadUrl(r.primary_image) } : null,
      colorHex: r.color_hex,
      colorCount: Number(r.color_count) || 0,
    }));
  }

  async function addWishlist(userId, productId) {
    const p = await db.queryOne("SELECT id FROM products WHERE id = ? AND status = 'active'", [productId]);
    if (!p) throw AppError.notFound('ไม่พบสินค้านี้', 'PRODUCT_NOT_FOUND');
    try {
      await db.query('INSERT INTO wishlists (user_id, product_id) VALUES (?, ?)', [userId, productId]);
    } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY') throw error; // มีอยู่แล้ว = สำเร็จ
    }
    return wishlist(userId);
  }

  async function removeWishlist(userId, productId) {
    await db.query('DELETE FROM wishlists WHERE user_id = ? AND product_id = ?', [userId, productId]);
    return wishlist(userId);
  }

  return { lines, summary, count, add, setQuantity, remove, wishlist, addWishlist, removeWishlist, config };
}

module.exports = { createCartService, isSellable };
