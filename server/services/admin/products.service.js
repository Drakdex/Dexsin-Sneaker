'use strict';

/**
 * server/services/admin/products.service.js — สินค้า สี SKU สต็อก รูปภาพ (Phase 8.4)
 * ---------------------------------------------------------------------------
 *   list() / detail()                 รายการ (กรองแบรนด์/หมวด/สถานะ/สต็อก) · รายละเอียดครบสำหรับฟอร์มแก้ไข
 *   create() / update()               ข้อมูลสินค้า (slug ซ้ำ → 409) · "ลบ" = status archived (มี FK จากคำสั่งซื้อ)
 *   addColor() / updateColor()        สี (รหัสสีใช้ใน SKU จึงแก้ไม่ได้หลังสร้าง)
 *   addVariants() / updateVariant()   SKU = DX-<id 4 หลัก>-<รหัสสี>-<EU×10> (รูปแบบเดียวกับ seed) + inventory + สต็อกเริ่มต้น (restock)
 *   restock() / adjust()              ผ่าน inventory.js เท่านั้น (movement restock / adjustment)
 *   stockList() / movements()         SKU ใกล้หมด/หมด ทั้งร้าน · ประวัติการเคลื่อนไหวต่อ SKU
 *   addImages() / setPrimary() / reorder() / updateImage() / removeImage()
 *                                     รูปแยกตามสี (color_id NULL = ใช้ได้ทุกสี) · ลบไฟล์จริงหลัง commit
 * ทุกการเปลี่ยนแปลงบันทึก admin_activity_logs ใน transaction เดียวกัน
 */

const AppError = require('../../utils/AppError');
const time = require('../../utils/storeTime');
const inventory = require('../inventory');
const { likeContains, num, int, truthy } = require('./common');

const uploadUrl = (p) => (p ? `/uploads/${String(p).split('/').map(encodeURIComponent).join('/')}` : null);
const pad4 = (n) => String(n).padStart(4, '0');
const skuOf = (productId, colorCode, eu) => `DX-${pad4(productId)}-${colorCode}-${Math.round(Number(eu) * 10)}`;

function createAdminProductsService({ db, audit, removeFile = async () => {}, now = () => new Date(), timezone = '+07:00' }) {
  const stamp = (d = now()) => time.toDb(d, timezone);
  const dateOnly = (v) => (v ? time.fromDb(v, timezone).slice(0, 10) : null);

  // ---------------------------------------------------------------- อ่าน
  async function list({ q, brand_id: brandId, category_id: categoryId, status, stock, page = 1, limit = 20 } = {}) {
    const where = [];
    const params = [];
    if (q) {
      const like = likeContains(q);
      where.push(`(c.name LIKE ? ESCAPE '!' OR c.model LIKE ? ESCAPE '!' OR c.model_code LIKE ? ESCAPE '!' OR c.slug LIKE ? ESCAPE '!'
                   OR EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = c.id AND pv.sku LIKE ? ESCAPE '!'))`);
      params.push(like, like, like, like, like);
    }
    if (brandId) { where.push('c.brand_id = ?'); params.push(brandId); }
    if (categoryId) { where.push('c.category_id = ?'); params.push(categoryId); }
    if (status) { where.push('c.status = ?'); params.push(status); }
    if (stock === 'out') where.push('c.total_available = 0');
    if (stock === 'low') where.push('EXISTS (SELECT 1 FROM v_variant_stock vs WHERE vs.product_id = c.id AND vs.is_active = 1 AND vs.quantity_available <= vs.low_stock_threshold)');
    const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ n }] = await db.query(`SELECT COUNT(*) AS n FROM v_product_catalog c ${sqlWhere}`, params);
    const rows = await db.query(
      `SELECT c.id, c.slug, c.name, c.model, c.status, c.base_price, c.sale_price, c.is_featured, c.is_best_seller, c.is_bookable,
              c.brand_name, c.category_name, c.total_available, c.color_count, c.primary_image, c.sold_count,
              (SELECT COUNT(*) FROM product_variants pv WHERE pv.product_id = c.id) AS variant_count,
              (SELECT COUNT(*) FROM v_variant_stock vs WHERE vs.product_id = c.id AND vs.is_active = 1 AND vs.quantity_available <= vs.low_stock_threshold) AS low_count
         FROM v_product_catalog c ${sqlWhere}
        ORDER BY c.created_at DESC, c.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit],
    );
    return {
      items: rows.map((r) => ({
        id: Number(r.id), slug: r.slug, name: r.name, model: r.model, status: r.status,
        brand: r.brand_name, category: r.category_name,
        price: { base: num(r.base_price), sale: num(r.sale_price) },
        flags: { featured: truthy(r.is_featured), bestSeller: truthy(r.is_best_seller), bookable: truthy(r.is_bookable) },
        available: int(r.total_available), colorCount: int(r.color_count), variantCount: int(r.variant_count), lowCount: int(r.low_count),
        soldCount: int(r.sold_count), image: r.primary_image ? { url: uploadUrl(r.primary_image) } : null,
      })),
      meta: { page, limit, total: int(n) },
    };
  }

  async function findProduct(run, id) {
    const p = await run.queryOne('SELECT * FROM products WHERE id = ?', [id]);
    if (!p) throw AppError.notFound('ไม่พบสินค้านี้', 'PRODUCT_NOT_FOUND');
    return p;
  }

  async function detail(id) {
    const p = await findProduct(db, id);
    const [colors, variants, images, sizes, brands, categories] = await Promise.all([
      db.query('SELECT * FROM product_colors WHERE product_id = ? ORDER BY sort_order, id', [id]),
      db.query('SELECT * FROM v_variant_stock WHERE product_id = ? ORDER BY color_id, size_sort, eu_size', [id]),
      db.query(
        `SELECT pi.id, pi.color_id, pi.alt_text, pi.is_primary, pi.sort_order, mf.file_path, mf.width, mf.height, mf.size_bytes
           FROM product_images pi JOIN media_files mf ON mf.id = pi.media_id
          WHERE pi.product_id = ? ORDER BY pi.is_primary DESC, pi.sort_order, pi.id`, [id]),
      db.query('SELECT id, label, eu_size FROM sizes ORDER BY sort_order, eu_size'),
      db.query('SELECT id, name, is_active FROM brands ORDER BY sort_order, name'),
      db.query('SELECT id, name, is_active FROM categories ORDER BY sort_order, name'),
    ]);
    const image = (r) => ({ id: Number(r.id), colorId: r.color_id === null ? null : Number(r.color_id), url: uploadUrl(r.file_path), alt: r.alt_text, isPrimary: truthy(r.is_primary), sortOrder: int(r.sort_order), width: num(r.width), height: num(r.height) });
    return {
      product: {
        id: Number(p.id), name: p.name, slug: p.slug, brandId: Number(p.brand_id), categoryId: Number(p.category_id), model: p.model,
        modelCode: p.model_code, material: p.material, gender: p.gender, shortDescription: p.short_description, description: p.description,
        basePrice: num(p.base_price), salePrice: num(p.sale_price), shippingDaysMin: int(p.shipping_days_min), shippingDaysMax: int(p.shipping_days_max),
        status: p.status, isFeatured: truthy(p.is_featured), isBestSeller: truthy(p.is_best_seller), isBookable: truthy(p.is_bookable),
        releasedAt: dateOnly(p.released_at), soldCount: int(p.sold_count),
      },
      colors: colors.map((c) => ({
        id: Number(c.id), name: c.color_name, code: c.color_code, hex: c.color_hex, family: c.color_family, sortOrder: int(c.sort_order), isActive: truthy(c.is_active),
        variants: variants.filter((v) => Number(v.color_id) === Number(c.id)).map((v) => ({
          id: Number(v.variant_id), sku: v.sku, sizeId: Number(v.size_id), size: v.size_label, eu: num(v.eu_size), isActive: truthy(v.is_active),
          onHand: int(v.quantity_on_hand), reserved: int(v.quantity_reserved), available: int(v.quantity_available), threshold: int(v.low_stock_threshold),
        })),
        images: images.filter((r) => Number(r.color_id) === Number(c.id)).map(image),
      })),
      genericImages: images.filter((r) => r.color_id === null).map(image),
      options: {
        sizes: sizes.map((s) => ({ id: Number(s.id), label: s.label, eu: num(s.eu_size) })),
        brands: brands.map((b) => ({ id: Number(b.id), name: b.name, isActive: truthy(b.is_active) })),
        categories: categories.map((c) => ({ id: Number(c.id), name: c.name, isActive: truthy(c.is_active) })),
      },
    };
  }

  /** ตัวเลือกสำหรับฟอร์มสร้างสินค้าใหม่ */
  async function options() {
    const [brands, categories] = await Promise.all([
      db.query('SELECT id, name, is_active FROM brands ORDER BY sort_order, name'),
      db.query('SELECT id, name, is_active FROM categories ORDER BY sort_order, name'),
    ]);
    return {
      brands: brands.map((b) => ({ id: Number(b.id), name: b.name, isActive: truthy(b.is_active) })),
      categories: categories.map((c) => ({ id: Number(c.id), name: c.name, isActive: truthy(c.is_active) })),
    };
  }

  // ---------------------------------------------------------------- สินค้า
  const COLS = [
    ['name', 'name'], ['slug', 'slug'], ['brandId', 'brand_id'], ['categoryId', 'category_id'], ['model', 'model'], ['modelCode', 'model_code'],
    ['material', 'material'], ['gender', 'gender'], ['shortDescription', 'short_description'], ['description', 'description'],
    ['basePrice', 'base_price'], ['salePrice', 'sale_price'], ['shippingDaysMin', 'shipping_days_min'], ['shippingDaysMax', 'shipping_days_max'],
    ['status', 'status'], ['isFeatured', 'is_featured'], ['isBestSeller', 'is_best_seller'], ['isBookable', 'is_bookable'], ['releasedAt', 'released_at'],
  ];
  const valuesOf = (b) => COLS.map(([k]) => {
    const v = b[k];
    if (v === undefined) return null;
    return typeof v === 'boolean' ? (v ? 1 : 0) : v;
  });

  async function checkRefs(tx, b) {
    const errors = [];
    if (!(await tx.queryOne('SELECT id FROM brands WHERE id = ?', [b.brandId]))) errors.push({ field: 'brandId', message: 'ไม่พบแบรนด์นี้' });
    if (!(await tx.queryOne('SELECT id FROM categories WHERE id = ?', [b.categoryId]))) errors.push({ field: 'categoryId', message: 'ไม่พบหมวดหมู่นี้' });
    if (b.salePrice !== null && b.salePrice !== undefined && b.salePrice >= b.basePrice) errors.push({ field: 'salePrice', message: 'ราคาขายต้องน้อยกว่าราคาปกติ' });
    if (errors.length) throw AppError.validation(errors);
  }
  const dupSlug = (error) => {
    if (error.code === 'ER_DUP_ENTRY') return AppError.conflict('Slug นี้ถูกใช้แล้ว กรุณาตั้งใหม่', 'SLUG_TAKEN', [{ field: 'slug', message: 'Slug นี้ถูกใช้แล้ว' }]);
    return error;
  };

  async function create(b, { adminId, ip }) {
    const id = await db.withTransaction(async (tx) => {
      await checkRefs(tx, b);
      const at = stamp();
      let r;
      try {
        r = await tx.query(
          `INSERT INTO products (${COLS.map(([, c]) => c).join(', ')}, sold_count, view_count, created_at, updated_at)
           VALUES (${COLS.map(() => '?').join(', ')}, 0, 0, ?, ?)`,
          [...valuesOf(b), at, at],
        );
      } catch (error) { throw dupSlug(error); }
      const newId = Number(r.insertId);
      await audit.log(tx, { adminId, ip, action: 'product.create', entityType: 'product', entityId: newId, details: { name: b.name, slug: b.slug, status: b.status } });
      return newId;
    });
    return detail(id);
  }

  async function update(id, b, { adminId, ip }) {
    await db.withTransaction(async (tx) => {
      const before = await findProduct(tx, id);
      await checkRefs(tx, b);
      try {
        await tx.query(`UPDATE products SET ${COLS.map(([, c]) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, [...valuesOf(b), stamp(), id]);
      } catch (error) { throw dupSlug(error); }
      const changed = COLS.filter(([k, c]) => {
        const old = before[c];
        const nv = valuesOf(b)[COLS.findIndex(([kk]) => kk === k)];
        const norm = (x) => (x === null || x === undefined ? null : String(x instanceof Date ? dateOnly(x) : x).replace(/\.00$/, ''));
        return norm(old) !== norm(nv) && !(c === 'released_at' && dateOnly(old) === nv);
      }).map(([k]) => k);
      await audit.log(tx, { adminId, ip, action: 'product.update', entityType: 'product', entityId: Number(id), details: { name: b.name, changed, status: b.status } });
    });
    return detail(id);
  }

  // ---------------------------------------------------------------- สี
  async function findColor(run, colorId) {
    const c = await run.queryOne('SELECT * FROM product_colors WHERE id = ?', [colorId]);
    if (!c) throw AppError.notFound('ไม่พบสีนี้', 'COLOR_NOT_FOUND');
    return c;
  }

  async function addColor(productId, b, { adminId, ip }) {
    await db.withTransaction(async (tx) => {
      await findProduct(tx, productId);
      const at = stamp();
      try {
        const r = await tx.query(
          'INSERT INTO product_colors (product_id, color_name, color_code, color_hex, color_family, sort_order, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)',
          [productId, b.name, b.code, b.hex || null, b.family, b.sortOrder || 0, at, at],
        );
        await audit.log(tx, { adminId, ip, action: 'color.create', entityType: 'product_color', entityId: Number(r.insertId), details: { productId, name: b.name, code: b.code } });
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') throw AppError.conflict('รหัสสีนี้มีในสินค้านี้แล้ว', 'COLOR_CODE_TAKEN', [{ field: 'code', message: 'รหัสสีซ้ำในสินค้านี้' }]);
        throw error;
      }
    });
    return detail(productId);
  }

  async function updateColor(colorId, b, { adminId, ip }) {
    const c = await db.withTransaction(async (tx) => {
      const color = await findColor(tx, colorId);
      await tx.query('UPDATE product_colors SET color_name = ?, color_hex = ?, color_family = ?, sort_order = ?, is_active = ?, updated_at = ? WHERE id = ?',
        [b.name, b.hex || null, b.family, b.sortOrder || 0, b.isActive ? 1 : 0, stamp(), colorId]);
      await audit.log(tx, { adminId, ip, action: 'color.update', entityType: 'product_color', entityId: Number(colorId), details: { productId: Number(color.product_id), name: b.name, isActive: b.isActive } });
      return color;
    });
    return detail(Number(c.product_id));
  }

  // ---------------------------------------------------------------- SKU (สี × ไซซ์)
  async function addVariants(colorId, { sizeIds, initialStock = 0, lowStockThreshold = 2 }, { adminId, ip }) {
    const color = await db.withTransaction(async (tx) => {
      const c = await findColor(tx, colorId);
      const productId = Number(c.product_id);
      const unique = [...new Set(sizeIds)];
      const sizes = await tx.query(`SELECT id, label, eu_size FROM sizes WHERE id IN (${unique.map(() => '?').join(',')})`, unique);
      if (sizes.length !== unique.length) throw AppError.validation([{ field: 'sizeIds', message: 'มีไซซ์ที่ไม่อยู่ในตารางไซซ์' }]);
      const existing = await tx.query(`SELECT s.label FROM product_variants pv JOIN sizes s ON s.id = pv.size_id WHERE pv.color_id = ? AND pv.size_id IN (${unique.map(() => '?').join(',')})`, [colorId, ...unique]);
      if (existing.length) throw AppError.conflict(`มีไซซ์นี้ในสีนี้แล้ว: ${existing.map((e) => e.label).join(', ')}`, 'VARIANT_EXISTS', [{ field: 'sizeIds', message: 'มีไซซ์ซ้ำ' }]);
      const at = stamp();
      const created = [];
      for (const s of sizes.sort((a, b) => num(a.eu_size) - num(b.eu_size))) {
        const sku = skuOf(productId, c.color_code, s.eu_size);
        let vid;
        try {
          const r = await tx.query('INSERT INTO product_variants (product_id, color_id, size_id, sku, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)', [productId, colorId, s.id, sku, at]);
          vid = Number(r.insertId);
        } catch (error) {
          if (error.code === 'ER_DUP_ENTRY') throw AppError.conflict(`SKU ${sku} ซ้ำกับรายการอื่น`, 'SKU_TAKEN');
          throw error;
        }
        await tx.query('INSERT INTO inventory (variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold, updated_at) VALUES (?, 0, 0, ?, ?)', [vid, lowStockThreshold, at]);
        if (initialStock > 0) await inventory.restock(tx, vid, initialStock, { by: adminId, note: 'สต็อกเริ่มต้น (เพิ่มไซซ์ใหม่)' });
        created.push(sku);
      }
      await audit.log(tx, { adminId, ip, action: 'variant.create', entityType: 'product_color', entityId: Number(colorId), details: { productId, skus: created, initialStock } });
      return c;
    });
    return detail(Number(color.product_id));
  }

  async function findVariant(run, variantId) {
    const v = await run.queryOne('SELECT pv.*, p.name FROM product_variants pv JOIN products p ON p.id = pv.product_id WHERE pv.id = ?', [variantId]);
    if (!v) throw AppError.notFound('ไม่พบตัวเลือกสินค้า (SKU) นี้', 'VARIANT_NOT_FOUND');
    return v;
  }

  async function variantRow(variantId) {
    const r = await db.queryOne(
      `SELECT vs.*, p.name AS product_name, p.status AS product_status FROM v_variant_stock vs JOIN products p ON p.id = vs.product_id WHERE vs.variant_id = ?`, [variantId]);
    return {
      id: Number(r.variant_id), productId: Number(r.product_id), product: r.product_name, productStatus: r.product_status, sku: r.sku,
      color: r.color_name, size: r.size_label, isActive: truthy(r.is_active),
      onHand: int(r.quantity_on_hand), reserved: int(r.quantity_reserved), available: int(r.quantity_available), threshold: int(r.low_stock_threshold),
    };
  }

  async function updateVariant(variantId, { isActive, lowStockThreshold }, { adminId, ip }) {
    await db.withTransaction(async (tx) => {
      const v = await findVariant(tx, variantId);
      await tx.query('UPDATE product_variants SET is_active = ? WHERE id = ?', [isActive ? 1 : 0, variantId]);
      await tx.query('UPDATE inventory SET low_stock_threshold = ?, updated_at = ? WHERE variant_id = ?', [lowStockThreshold, stamp(), variantId]);
      await audit.log(tx, { adminId, ip, action: 'variant.update', entityType: 'variant', entityId: Number(variantId), details: { sku: v.sku, isActive, lowStockThreshold } });
    });
    return variantRow(variantId);
  }

  // ---------------------------------------------------------------- สต็อก
  async function restock(variantId, { quantity, note = null }, { adminId, ip }) {
    await db.withTransaction(async (tx) => {
      const v = await findVariant(tx, variantId);
      await inventory.restock(tx, variantId, quantity, { by: adminId, note });
      await audit.log(tx, { adminId, ip, action: 'inventory.restock', entityType: 'variant', entityId: Number(variantId), details: { sku: v.sku, quantity, note } });
    });
    return variantRow(variantId);
  }

  async function adjust(variantId, { quantityOnHand, note }, { adminId, ip }) {
    if (!note || String(note).trim().length < 3) throw AppError.validation([{ field: 'note', message: 'กรุณาระบุเหตุผลที่ปรับยอดอย่างน้อย 3 ตัวอักษร' }]);
    await db.withTransaction(async (tx) => {
      const v = await findVariant(tx, variantId);
      const out = await inventory.adjust(tx, variantId, quantityOnHand, { by: adminId, note });
      await audit.log(tx, { adminId, ip, action: 'inventory.adjust', entityType: 'variant', entityId: Number(variantId), details: { sku: v.sku, ...out, note } });
    });
    return variantRow(variantId);
  }

  async function stockList({ q, stock = 'low', page = 1, limit = 50 } = {}) {
    const where = ["p.status <> 'archived'"];
    const params = [];
    if (stock === 'low') where.push('vs.is_active = 1 AND vs.quantity_available <= vs.low_stock_threshold');
    if (stock === 'out') where.push('vs.is_active = 1 AND vs.quantity_available <= 0');
    if (q) {
      const like = likeContains(q);
      where.push(`(p.name LIKE ? ESCAPE '!' OR vs.sku LIKE ? ESCAPE '!' OR vs.color_name LIKE ? ESCAPE '!')`);
      params.push(like, like, like);
    }
    const sqlWhere = `WHERE ${where.join(' AND ')}`;
    const from = 'FROM v_variant_stock vs JOIN products p ON p.id = vs.product_id';
    const [{ n }] = await db.query(`SELECT COUNT(*) AS n ${from} ${sqlWhere}`, params);
    const rows = await db.query(
      `SELECT vs.*, p.name AS product_name, p.status AS product_status ${from} ${sqlWhere}
        ORDER BY vs.quantity_available, p.name, vs.color_id, vs.size_sort LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit],
    );
    return {
      items: rows.map((r) => ({
        id: Number(r.variant_id), productId: Number(r.product_id), product: r.product_name, productStatus: r.product_status, sku: r.sku,
        color: r.color_name, size: r.size_label, isActive: truthy(r.is_active),
        onHand: int(r.quantity_on_hand), reserved: int(r.quantity_reserved), available: int(r.quantity_available), threshold: int(r.low_stock_threshold),
      })),
      meta: { page, limit, total: int(n) },
    };
  }

  async function movements(variantId, { page = 1, limit = 20 } = {}) {
    const v = await findVariant(db, variantId);
    const [{ n }] = await db.query('SELECT COUNT(*) AS n FROM inventory_movements WHERE variant_id = ?', [variantId]);
    const rows = await db.query(
      `SELECT m.*, u.first_name, u.last_name, u.role FROM inventory_movements m LEFT JOIN users u ON u.id = m.created_by
        WHERE m.variant_id = ? ORDER BY m.created_at DESC, m.id DESC LIMIT ? OFFSET ?`,
      [variantId, limit, (page - 1) * limit],
    );
    return {
      variant: { id: Number(variantId), sku: v.sku, product: v.name },
      items: rows.map((m) => ({
        id: Number(m.id), type: m.movement_type, change: Number(m.quantity_change), onHandAfter: int(m.on_hand_after), reservedAfter: int(m.reserved_after),
        refType: m.reference_type, refId: m.reference_id === null ? null : Number(m.reference_id), note: m.note, at: time.iso(m.created_at, timezone),
        by: m.role === 'admin' ? `${m.first_name} ${m.last_name}`.trim() : m.role ? 'ลูกค้า' : 'ระบบ',
      })),
      meta: { page, limit, total: int(n) },
    };
  }

  // ---------------------------------------------------------------- รูปภาพ
  async function findImage(run, imageId) {
    const r = await run.queryOne('SELECT pi.*, mf.file_path FROM product_images pi JOIN media_files mf ON mf.id = pi.media_id WHERE pi.id = ?', [imageId]);
    if (!r) throw AppError.notFound('ไม่พบรูปภาพนี้', 'IMAGE_NOT_FOUND');
    return r;
  }

  /** files = req.uploadedFiles (บันทึกไฟล์แล้ว) — ถ้า throw ให้ controller ลบไฟล์ทิ้ง */
  async function addImages(productId, { colorId = null, altText = null }, files, { adminId, ip }) {
    if (!files || !files.length) throw AppError.badRequest('กรุณาเลือกไฟล์รูปภาพ', undefined, 'FILE_REQUIRED');
    await db.withTransaction(async (tx) => {
      await findProduct(tx, productId);
      if (colorId) {
        const c = await findColor(tx, colorId);
        if (Number(c.product_id) !== Number(productId)) throw AppError.validation([{ field: 'colorId', message: 'สีนี้ไม่ใช่ของสินค้านี้' }]);
      }
      const [{ m }] = await tx.query('SELECT COALESCE(MAX(sort_order), 0) AS m FROM product_images WHERE product_id = ?', [productId]);
      const hasPrimary = await tx.queryOne('SELECT id FROM product_images WHERE product_id = ? AND is_primary = 1', [productId]);
      const at = stamp();
      let order = int(m);
      const ids = [];
      for (const [i, f] of files.entries()) {
        const media = await tx.query(
          `INSERT INTO media_files (context, visibility, file_path, original_name, mime_type, size_bytes, width, height, checksum_sha256, uploaded_by, created_at)
           VALUES ('product', 'public', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [f.filePath, String(f.originalName || 'image').slice(0, 255), f.mimeType, f.sizeBytes, f.width || null, f.height || null, f.checksum || null, adminId, at],
        );
        order += 1;
        const r = await tx.query(
          'INSERT INTO product_images (product_id, color_id, media_id, alt_text, is_primary, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [productId, colorId || null, Number(media.insertId), altText || null, !hasPrimary && i === 0 ? 1 : 0, order, at],
        );
        ids.push(Number(r.insertId));
      }
      await audit.log(tx, { adminId, ip, action: 'image.upload', entityType: 'product', entityId: Number(productId), details: { colorId, count: files.length, imageIds: ids } });
    });
    return detail(productId);
  }

  async function setPrimary(imageId, { adminId, ip }) {
    const img = await db.withTransaction(async (tx) => {
      const r = await findImage(tx, imageId);
      await tx.query('UPDATE product_images SET is_primary = 0 WHERE product_id = ?', [r.product_id]);
      await tx.query('UPDATE product_images SET is_primary = 1 WHERE id = ?', [imageId]);
      await audit.log(tx, { adminId, ip, action: 'image.primary', entityType: 'product', entityId: Number(r.product_id), details: { imageId: Number(imageId) } });
      return r;
    });
    return detail(Number(img.product_id));
  }

  async function updateImage(imageId, { altText = null }, { adminId, ip }) {
    const img = await db.withTransaction(async (tx) => {
      const r = await findImage(tx, imageId);
      await tx.query('UPDATE product_images SET alt_text = ? WHERE id = ?', [altText || null, imageId]);
      await audit.log(tx, { adminId, ip, action: 'image.update', entityType: 'product', entityId: Number(r.product_id), details: { imageId: Number(imageId), altText } });
      return r;
    });
    return detail(Number(img.product_id));
  }

  async function reorder(productId, { imageIds }, { adminId, ip }) {
    await db.withTransaction(async (tx) => {
      await findProduct(tx, productId);
      const rows = await tx.query('SELECT id FROM product_images WHERE product_id = ?', [productId]);
      const own = new Set(rows.map((r) => Number(r.id)));
      if (imageIds.some((id) => !own.has(Number(id)))) throw AppError.validation([{ field: 'imageIds', message: 'มีรูปที่ไม่ใช่ของสินค้านี้' }]);
      for (const [i, id] of imageIds.entries()) await tx.query('UPDATE product_images SET sort_order = ? WHERE id = ?', [i + 1, id]);
      await audit.log(tx, { adminId, ip, action: 'image.reorder', entityType: 'product', entityId: Number(productId), details: { imageIds } });
    });
    return detail(productId);
  }

  async function removeImage(imageId, { adminId, ip }) {
    const img = await db.withTransaction(async (tx) => {
      const r = await findImage(tx, imageId);
      await tx.query('DELETE FROM product_images WHERE id = ?', [imageId]);
      const used = await tx.queryOne('SELECT id FROM product_images WHERE media_id = ? LIMIT 1', [r.media_id]);
      if (!used) await tx.query('DELETE FROM media_files WHERE id = ?', [r.media_id]);
      if (truthy(r.is_primary)) {
        const next = await tx.queryOne('SELECT id FROM product_images WHERE product_id = ? ORDER BY sort_order, id LIMIT 1', [r.product_id]);
        if (next) await tx.query('UPDATE product_images SET is_primary = 1 WHERE id = ?', [next.id]);
      }
      await audit.log(tx, { adminId, ip, action: 'image.delete', entityType: 'product', entityId: Number(r.product_id), details: { imageId: Number(imageId), file: r.file_path } });
      return { ...r, orphan: !used };
    });
    if (img.orphan) await removeFile(img.file_path, 'public').catch(() => {});
    return detail(Number(img.product_id));
  }

  // ---------------------------------------------------------------- 8.7 ลบสินค้า / เก็บเข้าคลัง
  // order_items และ bookings อ้างสินค้า/SKU แบบไม่มี CASCADE · ประวัติสต็อกจากการขาย/จองต้องอยู่คู่คำสั่งซื้อ
  // → เคยขาย/จอง = "เก็บเข้าคลัง" (status archived — หน้าร้านกรอง status = 'active' ทุกจุด) ประวัติคำสั่งซื้อคงเดิม
  // → ไม่เคย = ลบถาวรได้ (CASCADE: สี SKU inventory รูป ตะกร้า รายการโปรด · promotion_targets ไม่มี CASCADE ลบเอง)
  const SALE_MOVES = "('reserve', 'release', 'sale', 'return')";
  const OPEN_BOOKINGS = "('pending', 'confirmed', 'ready')";

  async function impactOf(run, id) {
    const p = await findProduct(run, id);
    const count = async (sql) => Number((await run.queryOne(sql, [id])).n) || 0;
    const viaVariant = 'JOIN product_variants pv ON pv.id = x.variant_id WHERE pv.product_id = ?';
    const impact = {
      orders: await count('SELECT COUNT(DISTINCT order_id) AS n FROM order_items WHERE product_id = ?'),
      bookings: await count(`SELECT COUNT(*) AS n FROM bookings x ${viaVariant}`),
      openBookings: await count(`SELECT COUNT(*) AS n FROM bookings x ${viaVariant} AND x.status IN ${OPEN_BOOKINGS}`),
      salesMovements: await count(`SELECT COUNT(*) AS n FROM inventory_movements x ${viaVariant} AND x.movement_type IN ${SALE_MOVES}`),
      carts: await count(`SELECT COUNT(DISTINCT x.user_id) AS n FROM cart_items x ${viaVariant}`),
      wishlists: await count('SELECT COUNT(*) AS n FROM wishlists WHERE product_id = ?'),
      promotions: await count('SELECT COUNT(DISTINCT promotion_id) AS n FROM promotion_targets WHERE product_id = ?'),
      stockOnHand: await count(`SELECT COALESCE(SUM(x.quantity_on_hand), 0) AS n FROM inventory x ${viaVariant}`),
      variants: await count('SELECT COUNT(*) AS n FROM product_variants WHERE product_id = ?'),
      images: await count('SELECT COUNT(*) AS n FROM product_images WHERE product_id = ?'),
    };
    const hasHistory = impact.orders > 0 || impact.bookings > 0 || impact.salesMovements > 0;
    return { product: { id: Number(p.id), name: p.name, slug: p.slug, status: p.status }, impact, action: hasHistory ? 'archive' : 'delete' };
  }

  /** ผลกระทบก่อนลบ — หน้า admin แสดงในกล่องยืนยัน (server ตัดสินใหม่อีกครั้งตอนลบจริง) */
  async function deletionImpact(id) { return impactOf(db, id); }

  async function remove(id, { confirmName = null } = {}, { adminId, ip }) {
    let result;
    try {
      result = await db.withTransaction(async (tx) => {
        const info = await impactOf(tx, id);
        if (info.action === 'archive') {
          if (info.product.status !== 'archived') {
            await tx.query("UPDATE products SET status = 'archived', updated_at = ? WHERE id = ?", [stamp(), id]);
          }
          await audit.log(tx, { adminId, ip, action: 'product.archive', entityType: 'product', entityId: Number(id), details: { name: info.product.name, from: info.product.status, ...info.impact } });
          return { result: 'archived', product: { ...info.product, status: 'archived' }, impact: info.impact, files: [] };
        }
        // ลบถาวร: ต้องพิมพ์ชื่อสินค้าให้ตรง (กันกดพลาด)
        if (String(confirmName || '').trim() !== info.product.name) {
          throw AppError.validation([{ field: 'confirmName', message: 'พิมพ์ชื่อสินค้าให้ตรงทุกตัวอักษรเพื่อยืนยันการลบถาวร' }]);
        }
        const media = await tx.query('SELECT DISTINCT pi.media_id, mf.file_path FROM product_images pi JOIN media_files mf ON mf.id = pi.media_id WHERE pi.product_id = ?', [id]);
        await tx.query('DELETE FROM promotion_targets WHERE product_id = ?', [id]);
        await tx.query('DELETE FROM products WHERE id = ?', [id]);
        const files = [];
        for (const m of media) {
          const used = await tx.queryOne('SELECT id FROM product_images WHERE media_id = ? LIMIT 1', [m.media_id]);
          if (!used) { await tx.query('DELETE FROM media_files WHERE id = ?', [m.media_id]); files.push(m.file_path); }
        }
        await audit.log(tx, { adminId, ip, action: 'product.delete', entityType: 'product', entityId: Number(id), details: { name: info.product.name, slug: info.product.slug, ...info.impact, files } });
        return { result: 'deleted', product: info.product, impact: info.impact, files };
      });
    } catch (error) {
      // มีคำสั่งซื้อ/การจองเข้ามาระหว่างลบ → FK ปฏิเสธ (ไม่มีข้อมูลหาย) · ให้ลองใหม่ ระบบจะเปลี่ยนเป็นเก็บเข้าคลัง
      if (error && (error.code === 'ER_ROW_IS_REFERENCED_2' || error.code === 'ER_ROW_IS_REFERENCED' || /FOREIGN KEY constraint failed/.test(error.message || ''))) {
        throw AppError.conflict('สินค้านี้เพิ่งมีคำสั่งซื้อหรือการจอง กรุณากดลบอีกครั้ง ระบบจะเก็บเข้าคลังแทน', 'PRODUCT_IN_USE');
      }
      throw error;
    }
    for (const f of result.files) await removeFile(f, 'public').catch(() => {});
    const { files, ...rest } = result;
    return rest;
  }

  /** เก็บเข้าคลัง → ฉบับร่าง (ยังไม่แสดงหน้าร้านจนกว่าจะเปิดขาย) */
  async function restore(id, { adminId, ip }) {
    await db.withTransaction(async (tx) => {
      const p = await findProduct(tx, id);
      if (p.status !== 'archived') throw AppError.conflict('สินค้านี้ไม่ได้อยู่ในคลัง', 'PRODUCT_NOT_ARCHIVED');
      await tx.query("UPDATE products SET status = 'draft', updated_at = ? WHERE id = ?", [stamp(), id]);
      await audit.log(tx, { adminId, ip, action: 'product.restore', entityType: 'product', entityId: Number(id), details: { name: p.name } });
    });
    return detail(id);
  }

  return {
    list, detail, options, create, update, addColor, updateColor, addVariants, updateVariant,
    restock, adjust, stockList, movements, addImages, setPrimary, updateImage, reorder, removeImage,
    deletionImpact, remove, restore,
  };
}

module.exports = { createAdminProductsService, skuOf };
