'use strict';

/**
 * server/services/catalog.service.js
 * ---------------------------------------------------------------------------
 * ระบบสินค้าฝั่งหน้าร้าน (Phase 5) — อ่านอย่างเดียว
 *   home()            ข้อมูลหน้าแรก: แบนเนอร์, โปรโมชั่น, รองเท้าแนะนำ, สินค้าใหม่, ขายดี, หมวดหมู่, แบรนด์
 *   listProducts()    รายการสินค้า + ค้นหา + ตัวกรอง (แบรนด์ หมวด รุ่น ราคา ไซซ์ สี มีของ ขายดี ใหม่ ลดราคา) + เรียง + แบ่งหน้า
 *   getProduct()      รายละเอียดสินค้า: สี → รูป + ไซซ์ (สต็อกแยกตามสีและไซซ์), ตารางไซซ์, สินค้าที่เกี่ยวข้อง
 *   filters()         ค่าที่ใช้สร้างตัวกรอง
 *   brands(), categories(), publicSettings()
 *
 * กฎ
 *   - ทุกค่าที่มาจากผู้ใช้เป็น placeholder (?) เท่านั้น · ชื่อคอลัมน์/ทิศทางเรียงมาจาก whitelist (SORT_SQL)
 *   - แสดงเฉพาะสินค้า status = 'active' ที่แบรนด์และหมวดหมู่เปิดใช้งาน
 *   - ไม่เปิดเผยจำนวนสต็อกจริง — บอกเป็นสถานะ และบอกจำนวนเฉพาะตอนใกล้หมด
 *   - SQL เขียนให้รันได้ทั้ง MySQL/MariaDB และ SQLite (ใช้ทดสอบใน tests/schema/catalog-queries.test.js)
 *     จึงไม่ใช้ NOW()/DATE_SUB — คำนวณวันเวลาของร้านใน JS แล้วส่งเป็นพารามิเตอร์
 *
 * สร้างด้วย createCatalogService({ query }) — query(sql, params) → rows
 */

const { CATALOG_SORTS, COLOR_FAMILIES } = require('../config/constants');

const DEFAULT_LIMIT = 12;
const HOME_RAIL_LIMIT = 8;
const RELATED_LIMIT = 4;
const LOW_STOCK_PRODUCT = 5; // ตรงกับ v_product_catalog.stock_status

/** การเรียงที่อนุญาต (key ต้องตรงกับ CATALOG_SORTS) */
const SORT_SQL = Object.freeze({
  featured: '(c.total_available = 0) ASC, c.is_featured DESC, c.sold_count DESC, c.released_at IS NULL, c.released_at DESC, c.id DESC',
  newest: 'c.released_at IS NULL, c.released_at DESC, c.id DESC',
  best_selling: 'c.sold_count DESC, c.is_best_seller DESC, c.id ASC',
  price_asc: 'c.effective_price ASC, c.id ASC',
  price_desc: 'c.effective_price DESC, c.id ASC',
});
for (const key of CATALOG_SORTS) {
  if (!SORT_SQL[key]) throw new Error(`catalog.service: ไม่มี SQL สำหรับการเรียง ${key}`);
}

const CATALOG_FROM = `
  FROM v_product_catalog c
  JOIN brands b       ON b.id = c.brand_id AND b.is_active = 1
  JOIN categories cat ON cat.id = c.category_id AND cat.is_active = 1`;

const CARD_COLUMNS = `
  c.id, c.slug, c.name, c.model, c.gender, c.short_description,
  c.base_price, c.sale_price, c.effective_price,
  c.is_featured, c.is_best_seller, c.released_at, c.sold_count,
  c.brand_name, c.brand_slug, c.category_name, c.category_slug,
  c.total_available, c.stock_status, c.color_count, c.primary_image`;

// ------------------------------------------------------------------ helpers
const placeholders = (n) => new Array(n).fill('?').join(', ');
const bool = (v) => v === 1 || v === true || v === '1';
const num = (v) => (v === null || v === undefined ? null : Number(v));

/** '+07:00' → 420 (นาที) */
function offsetMinutes(timezone) {
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(String(timezone || '+00:00'));
  if (!m) return 0;
  const minutes = Number(m[2]) * 60 + Number(m[3]);
  return m[1] === '-' ? -minutes : minutes;
}

const pad = (n) => String(n).padStart(2, '0');

/** Date → { date: 'YYYY-MM-DD', datetime: 'YYYY-MM-DD HH:MM:SS' } ตามเวลาของร้าน */
function storeClock(date, timezone) {
  const shifted = new Date(date.getTime() + offsetMinutes(timezone) * 60000);
  const d = `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
  return { date: d, datetime: `${d} ${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}` };
}

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** DATE จาก mysql2 (Date) หรือ SQLite (string) → 'YYYY-MM-DD' */
function toDateOnly(value, timezone) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return storeClock(value, timezone).date;
  return String(value).slice(0, 10);
}

/** DATETIME → ISO 8601 พร้อม offset ของร้าน เช่น 2027-12-31T23:59:59+07:00 */
function toIsoDateTime(value, timezone) {
  if (value === null || value === undefined) return null;
  const local = value instanceof Date ? storeClock(value, timezone).datetime : String(value).slice(0, 19);
  return `${local.replace(' ', 'T')}${timezone}`;
}

/** escape อักขระพิเศษของ LIKE ด้วย '!' (ใช้ได้ทั้ง MySQL และ SQLite) */
function likeContains(term) {
  return `%${String(term).replace(/[!%_]/g, (ch) => `!${ch}`)}%`;
}

/** path ใน media_files → URL ภายใต้ /uploads */
function uploadUrl(filePath) {
  if (!filePath) return null;
  return `/uploads/${String(filePath).split('/').map(encodeURIComponent).join('/')}`;
}

/** ลิงก์แบนเนอร์ต้องเป็นลิงก์ภายในเว็บเท่านั้น */
function internalLink(value) {
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (!s.startsWith('/') || s.startsWith('//') || s.includes('\\')) return null;
  return s;
}

function discountPercent(base, sale) {
  if (sale === null || sale === undefined) return 0;
  const b = Number(base);
  const s = Number(sale);
  if (!(b > 0) || !(s >= 0) || s >= b) return 0;
  return Math.floor(((b - s) / b) * 100);
}

function parseSetting(value, type) {
  if (value === null || value === undefined) return null;
  switch (type) {
    case 'number': {
      const n = Number(value);
      return Number.isFinite(n) ? n : null;
    }
    case 'boolean': return value === 'true' || value === '1';
    case 'json':
      try { return JSON.parse(value); } catch { return null; }
    default: return String(value);
  }
}

function variantStock(available, threshold) {
  const a = Number(available) || 0;
  if (a <= 0) return { stock: 'out_of_stock', remaining: null };
  if (a <= Math.max(1, Number(threshold) || 0)) return { stock: 'low_stock', remaining: a };
  return { stock: 'in_stock', remaining: null };
}

// ------------------------------------------------------------------ service
/**
 * @param {object} deps
 * @param {(sql: string, params?: any[]) => Promise<any[]>|any[]} deps.query
 * @param {string} [deps.timezone]  เวลาของร้าน เช่น '+07:00'
 * @param {() => Date} [deps.now]
 */
function createCatalogService({ query, timezone = '+07:00', now = () => new Date() }) {
  if (typeof query !== 'function') throw new TypeError('createCatalogService: ต้องส่ง query');

  const run = async (sql, params = []) => query(sql, params);

  async function settingsMap({ publicOnly = true } = {}) {
    const rows = await run(
      `SELECT setting_key, setting_value, value_type FROM store_settings ${publicOnly ? 'WHERE is_public = 1' : ''} ORDER BY setting_key`,
    );
    const out = {};
    for (const r of rows) out[r.setting_key] = parseSetting(r.setting_value, r.value_type);
    return out;
  }

  /** ค่าที่ใช้คำนวณป้าย NEW / BEST SELLER */
  async function catalogContext() {
    const settings = await settingsMap();
    const topN = Math.max(0, Math.min(50, Math.trunc(settings['catalog.best_seller_top_n'] ?? 8)));
    const newDays = Math.max(1, Math.min(365, Math.trunc(settings['catalog.new_arrival_days'] ?? 60)));
    const clock = storeClock(now(), timezone);
    const topRows = topN > 0
      ? await run(
        `SELECT p.id FROM products p
          WHERE p.status = 'active' AND p.sold_count > 0
          ORDER BY p.sold_count DESC, p.id ASC
          LIMIT ?`, [topN],
      )
      : [];
    return {
      clock,
      newSince: addDays(clock.date, -newDays),
      newDays,
      topSellerIds: topRows.map((r) => Number(r.id)),
      settings,
    };
  }

  function isNew(releasedAt, ctx) {
    return !!releasedAt && releasedAt >= ctx.newSince && releasedAt <= ctx.clock.date;
  }

  async function colorsFor(productIds) {
    if (productIds.length === 0) return new Map();
    const rows = await run(
      `SELECT product_id, id, color_name, color_hex, color_family
         FROM product_colors
        WHERE is_active = 1 AND product_id IN (${placeholders(productIds.length)})
        ORDER BY product_id, sort_order, id`,
      productIds,
    );
    const map = new Map();
    for (const r of rows) {
      const list = map.get(Number(r.product_id)) || [];
      list.push({ id: Number(r.id), name: r.color_name, hex: r.color_hex, family: r.color_family });
      map.set(Number(r.product_id), list);
    }
    return map;
  }

  function toCard(row, ctx, colors) {
    const releasedAt = toDateOnly(row.released_at, timezone);
    const id = Number(row.id);
    return {
      id,
      slug: row.slug,
      name: row.name,
      model: row.model,
      gender: row.gender,
      shortDescription: row.short_description,
      brand: { name: row.brand_name, slug: row.brand_slug },
      category: { name: row.category_name, slug: row.category_slug },
      price: {
        base: num(row.base_price),
        sale: num(row.sale_price),
        effective: num(row.effective_price),
        discountPercent: discountPercent(row.base_price, row.sale_price),
      },
      badges: {
        featured: bool(row.is_featured),
        bestSeller: bool(row.is_best_seller) || ctx.topSellerIds.includes(id),
        isNew: isNew(releasedAt, ctx),
        onSale: row.sale_price !== null && row.sale_price !== undefined,
      },
      stockStatus: row.stock_status,
      colorCount: Number(row.color_count) || 0,
      colors: colors.get(id) || [],
      image: row.primary_image ? { url: uploadUrl(row.primary_image) } : null,
      releasedAt,
    };
  }

  async function cards(rows, ctx) {
    const colors = await colorsFor(rows.map((r) => Number(r.id)));
    return rows.map((r) => toCard(r, ctx, colors));
  }

  /** WHERE ของรายการสินค้า — ทุกค่าเป็น placeholder */
  function buildWhere(f, ctx) {
    const where = ["c.status = 'active'"];
    const params = [];

    if (f.q) {
      const like = likeContains(f.q);
      where.push(`(c.name LIKE ? ESCAPE '!' OR c.model LIKE ? ESCAPE '!' OR c.brand_name LIKE ? ESCAPE '!'
              OR c.model_code LIKE ? ESCAPE '!' OR c.category_name LIKE ? ESCAPE '!')`);
      params.push(like, like, like, like, like);
    }
    if (f.brand && f.brand.length) {
      where.push(`c.brand_slug IN (${placeholders(f.brand.length)})`);
      params.push(...f.brand);
    }
    if (f.category && f.category.length) {
      where.push(`c.category_slug IN (${placeholders(f.category.length)})`);
      params.push(...f.category);
    }
    if (f.model) {
      where.push('c.model = ?');
      params.push(f.model);
    }
    if (f.min_price !== undefined) {
      where.push('c.effective_price >= ?');
      params.push(f.min_price);
    }
    if (f.max_price !== undefined) {
      where.push('c.effective_price <= ?');
      params.push(f.max_price);
    }
    if (f.in_stock) where.push('c.total_available > 0');
    if (f.on_sale) where.push('c.sale_price IS NOT NULL');
    if (f.featured) where.push('c.is_featured = 1');
    if (f.best_seller) {
      if (ctx.topSellerIds.length) {
        where.push(`(c.is_best_seller = 1 OR c.id IN (${placeholders(ctx.topSellerIds.length)}))`);
        params.push(...ctx.topSellerIds);
      } else {
        where.push('c.is_best_seller = 1');
      }
    }
    if (f.new_arrival) {
      where.push('c.released_at IS NOT NULL AND c.released_at >= ? AND c.released_at <= ?');
      params.push(ctx.newSince, ctx.clock.date);
    }

    // ไซซ์ / สี ต้องอยู่ใน SKU เดียวกัน (เช่น "สีขาว ไซซ์ 42") — กรองไซซ์ = ไซซ์นั้นต้องพร้อมขาย
    const sizes = f.size && f.size.length ? f.size : null;
    const families = f.color && f.color.length ? f.color : null;
    if (sizes || families) {
      const sub = [
        'pv.product_id = c.id',
        'pv.is_active = 1',
      ];
      if (sizes) {
        sub.push(`s.eu_size IN (${placeholders(sizes.length)})`);
        params.push(...sizes);
      }
      if (families) {
        sub.push(`pc.color_family IN (${placeholders(families.length)})`);
        params.push(...families);
      }
      if (sizes || f.in_stock) sub.push('COALESCE(i.quantity_on_hand - i.quantity_reserved, 0) > 0');
      where.push(`EXISTS (
        SELECT 1 FROM product_variants pv
          JOIN product_colors pc ON pc.id = pv.color_id AND pc.is_active = 1
          JOIN sizes s ON s.id = pv.size_id
          LEFT JOIN inventory i ON i.variant_id = pv.id
         WHERE ${sub.join(' AND ')})`);
    }
    return { sql: where.join('\n    AND '), params };
  }

  /**
   * @param {object} f  ค่าที่ผ่าน validator แล้ว (server/validators/catalog.js)
   */
  async function listProducts(f = {}, ctxIn) {
    const ctx = ctxIn || await catalogContext();
    const sort = SORT_SQL[f.sort] ? f.sort : 'featured';
    const limit = Math.max(1, Math.min(48, Math.trunc(f.limit || DEFAULT_LIMIT)));
    const page = Math.max(1, Math.trunc(f.page || 1));
    const { sql: whereSql, params } = buildWhere(f, ctx);

    const [{ total }] = await run(`SELECT COUNT(*) AS total ${CATALOG_FROM} WHERE ${whereSql}`, params);
    const rows = Number(total) > 0
      ? await run(
        `SELECT ${CARD_COLUMNS} ${CATALOG_FROM}
          WHERE ${whereSql}
          ORDER BY ${SORT_SQL[sort]}
          LIMIT ? OFFSET ?`,
        [...params, limit, (page - 1) * limit],
      )
      : [];
    return {
      items: await cards(rows, ctx),
      meta: {
        page,
        limit,
        total: Number(total),
        totalPages: Math.max(1, Math.ceil(Number(total) / limit)),
        sort,
      },
    };
  }

  async function brands() {
    const rows = await run(
      `SELECT b.id, b.name, b.slug, b.description, mf.file_path AS logo_path,
              (SELECT COUNT(*) FROM products p
                 JOIN categories cat ON cat.id = p.category_id AND cat.is_active = 1
                WHERE p.brand_id = b.id AND p.status = 'active') AS product_count
         FROM brands b
         LEFT JOIN media_files mf ON mf.id = b.logo_media_id AND mf.visibility = 'public'
        WHERE b.is_active = 1
        ORDER BY b.sort_order, b.name`,
    );
    return rows.map((r) => ({
      id: Number(r.id),
      name: r.name,
      slug: r.slug,
      description: r.description,
      logo: r.logo_path ? { url: uploadUrl(r.logo_path) } : null,
      productCount: Number(r.product_count) || 0,
    }));
  }

  async function categories() {
    const rows = await run(
      `SELECT cat.id, cat.parent_id, cat.name, cat.slug, cat.description, mf.file_path AS image_path,
              (SELECT COUNT(*) FROM products p
                 JOIN brands b ON b.id = p.brand_id AND b.is_active = 1
                WHERE p.category_id = cat.id AND p.status = 'active') AS product_count
         FROM categories cat
         LEFT JOIN media_files mf ON mf.id = cat.image_media_id AND mf.visibility = 'public'
        WHERE cat.is_active = 1
        ORDER BY cat.sort_order, cat.name`,
    );
    return rows.map((r) => ({
      id: Number(r.id),
      parentId: r.parent_id === null ? null : Number(r.parent_id),
      name: r.name,
      slug: r.slug,
      description: r.description,
      image: r.image_path ? { url: uploadUrl(r.image_path) } : null,
      productCount: Number(r.product_count) || 0,
    }));
  }

  async function filters() {
    const [brandList, categoryList, models, sizes, colors, [price]] = await Promise.all([
      brands(),
      categories(),
      run(
        `SELECT c.model, c.brand_slug, c.brand_name, COUNT(*) AS product_count ${CATALOG_FROM}
          WHERE c.status = 'active'
          GROUP BY c.model, c.brand_slug, c.brand_name
          ORDER BY c.brand_name, c.model`,
      ),
      run(
        `SELECT s.eu_size, s.label, s.us_size, s.uk_size, s.cm, s.sort_order
           FROM sizes s
          WHERE EXISTS (
            SELECT 1 FROM product_variants pv
              JOIN product_colors pc ON pc.id = pv.color_id AND pc.is_active = 1
              JOIN products p ON p.id = pv.product_id AND p.status = 'active'
             WHERE pv.size_id = s.id AND pv.is_active = 1)
          ORDER BY s.sort_order, s.eu_size`,
      ),
      run(
        `SELECT pc.color_family, COUNT(DISTINCT pc.product_id) AS product_count
           FROM product_colors pc
           JOIN products p ON p.id = pc.product_id AND p.status = 'active'
          WHERE pc.is_active = 1
          GROUP BY pc.color_family`,
      ),
      run(`SELECT MIN(c.effective_price) AS min_price, MAX(c.effective_price) AS max_price ${CATALOG_FROM} WHERE c.status = 'active'`),
    ]);
    const colorCount = new Map(colors.map((r) => [r.color_family, Number(r.product_count)]));
    return {
      brands: brandList.filter((b) => b.productCount > 0),
      categories: categoryList.filter((c) => c.productCount > 0),
      models: models.map((r) => ({
        model: r.model, brand: { slug: r.brand_slug, name: r.brand_name }, productCount: Number(r.product_count),
      })),
      sizes: sizes.map((r) => ({
        eu: num(r.eu_size), label: r.label, us: num(r.us_size), uk: num(r.uk_size), cm: num(r.cm),
      })),
      colors: COLOR_FAMILIES.filter((f) => colorCount.has(f)).map((f) => ({ family: f, productCount: colorCount.get(f) })),
      price: { min: num(price && price.min_price), max: num(price && price.max_price) },
      sorts: [...CATALOG_SORTS],
    };
  }

  async function getProduct(slug) {
    const ctx = await catalogContext();
    const [row] = await run(
      `SELECT ${CARD_COLUMNS}, c.model_code, c.material, c.shipping_days_min, c.shipping_days_max,
              c.is_bookable, c.brand_id, c.category_id, p.description
         ${CATALOG_FROM}
         JOIN products p ON p.id = c.id
        WHERE c.slug = ? AND c.status = 'active'
        LIMIT 1`,
      [slug],
    );
    if (!row) return null;
    const productId = Number(row.id);

    const [colorRows, variantRows, imageRows, relatedRows] = await Promise.all([
      run(
        `SELECT id, color_name, color_code, color_hex, color_family
           FROM product_colors WHERE product_id = ? AND is_active = 1
          ORDER BY sort_order, id`, [productId],
      ),
      run(
        `SELECT variant_id, sku, color_id, size_id, size_label, eu_size, us_size, uk_size, cm,
                quantity_available, low_stock_threshold
           FROM v_variant_stock
          WHERE product_id = ? AND is_active = 1
          ORDER BY color_id, size_sort, eu_size`, [productId],
      ),
      run(
        `SELECT pi.id, pi.color_id, pi.alt_text, pi.is_primary, mf.file_path, mf.width, mf.height
           FROM product_images pi
           JOIN media_files mf ON mf.id = pi.media_id AND mf.visibility = 'public'
          WHERE pi.product_id = ?
          ORDER BY pi.is_primary DESC, pi.sort_order, pi.id`, [productId],
      ),
      run(
        `SELECT ${CARD_COLUMNS} ${CATALOG_FROM}
          WHERE c.status = 'active' AND c.id <> ? AND (c.category_id = ? OR c.brand_id = ?)
          ORDER BY (c.category_id = ?) DESC, (c.total_available = 0) ASC, c.sold_count DESC, c.id ASC
          LIMIT ?`,
        [productId, row.category_id, row.brand_id, row.category_id, RELATED_LIMIT],
      ),
    ]);

    const toImage = (r) => ({
      id: Number(r.id),
      url: uploadUrl(r.file_path),
      alt: r.alt_text || row.name,
      width: num(r.width),
      height: num(r.height),
    });
    const generic = imageRows.filter((r) => r.color_id === null).map(toImage);
    const sizeChart = new Map();

    const colors = colorRows.map((c) => {
      const colorId = Number(c.id);
      const sizes = variantRows
        .filter((v) => Number(v.color_id) === colorId)
        .map((v) => {
          const eu = num(v.eu_size);
          if (!sizeChart.has(eu)) {
            sizeChart.set(eu, { eu, label: v.size_label, us: num(v.us_size), uk: num(v.uk_size), cm: num(v.cm) });
          }
          return {
            variantId: Number(v.variant_id),
            sku: v.sku,
            sizeId: Number(v.size_id),
            label: v.size_label,
            eu,
            ...variantStock(v.quantity_available, v.low_stock_threshold),
          };
        });
      const inStock = sizes.filter((s) => s.stock !== 'out_of_stock').length;
      return {
        id: colorId,
        name: c.color_name,
        code: c.color_code,
        hex: c.color_hex,
        family: c.color_family,
        images: [...imageRows.filter((r) => Number(r.color_id) === colorId).map(toImage), ...generic],
        sizes,
        stockStatus: inStock === 0 ? 'out_of_stock' : 'in_stock',
      };
    });

    const relatedColors = await colorsFor(relatedRows.map((r) => Number(r.id)));
    const card = toCard(row, ctx, new Map([[productId, colors.map((c) => ({ id: c.id, name: c.name, hex: c.hex, family: c.family }))]]));
    return {
      ...card,
      modelCode: row.model_code,
      material: row.material,
      description: row.description,
      shipping: { minDays: Number(row.shipping_days_min), maxDays: Number(row.shipping_days_max) },
      isBookable: bool(row.is_bookable),
      remaining: row.stock_status === 'low_stock' ? Math.min(Number(row.total_available) || 0, LOW_STOCK_PRODUCT) : null,
      colors,
      images: generic,
      sizeChart: [...sizeChart.values()].sort((a, b) => a.eu - b.eu),
      related: relatedRows.map((r) => toCard(r, ctx, relatedColors)),
    };
  }

  async function homepagePromotions(ctx) {
    const rows = await run(
      `SELECT pr.id, pr.name, pr.description, pr.code, pr.discount_type, pr.discount_value,
              pr.max_discount_amount, pr.min_order_amount, pr.applies_to, pr.starts_at, pr.ends_at,
              mf.file_path AS banner_path
         FROM promotions pr
         LEFT JOIN media_files mf ON mf.id = pr.banner_media_id AND mf.visibility = 'public'
        WHERE pr.is_active = 1 AND pr.show_on_homepage = 1 AND pr.deleted_at IS NULL
          AND pr.assigned_user_id IS NULL
          AND pr.starts_at <= ? AND pr.ends_at > ?
          AND (pr.usage_limit_total IS NULL OR pr.used_count < pr.usage_limit_total)
        ORDER BY pr.ends_at ASC, pr.id ASC
        LIMIT 6`,
      [ctx.clock.datetime, ctx.clock.datetime],
    );
    const ids = rows.filter((r) => r.applies_to === 'targets').map((r) => Number(r.id));
    const targets = ids.length
      ? await run(
        `SELECT pt.promotion_id, cat.name AS category_name, b.name AS brand_name, p.name AS product_name
           FROM promotion_targets pt
           LEFT JOIN categories cat ON cat.id = pt.category_id
           LEFT JOIN brands b       ON b.id = pt.brand_id
           LEFT JOIN products p     ON p.id = pt.product_id
          WHERE pt.promotion_id IN (${placeholders(ids.length)})
          ORDER BY pt.id`, ids,
      )
      : [];
    return rows.map((r) => ({
      id: Number(r.id),
      name: r.name,
      description: r.description,
      code: r.code,
      discountType: r.discount_type,
      discountValue: num(r.discount_value),
      maxDiscount: num(r.max_discount_amount),
      minOrder: num(r.min_order_amount),
      appliesTo: r.applies_to,
      targets: targets
        .filter((t) => Number(t.promotion_id) === Number(r.id))
        .map((t) => t.category_name || t.brand_name || t.product_name)
        .filter(Boolean),
      startsAt: toIsoDateTime(r.starts_at, timezone),
      endsAt: toIsoDateTime(r.ends_at, timezone),
      banner: r.banner_path ? { url: uploadUrl(r.banner_path) } : null,
    }));
  }

  async function heroBanners(ctx) {
    const rows = await run(
      `SELECT bn.id, bn.title, bn.subtitle, bn.cta_label, bn.link_url, mf.file_path, mf.width, mf.height
         FROM banners bn
         JOIN media_files mf ON mf.id = bn.media_id AND mf.visibility = 'public'
        WHERE bn.is_active = 1 AND bn.placement = 'hero'
          AND (bn.starts_at IS NULL OR bn.starts_at <= ?)
          AND (bn.ends_at IS NULL OR bn.ends_at > ?)
        ORDER BY bn.sort_order, bn.id
        LIMIT 5`,
      [ctx.clock.datetime, ctx.clock.datetime],
    );
    return rows.map((r) => ({
      id: Number(r.id),
      title: r.title,
      subtitle: r.subtitle,
      ctaLabel: r.cta_label,
      link: internalLink(r.link_url),
      image: { url: uploadUrl(r.file_path), width: num(r.width), height: num(r.height) },
    }));
  }

  async function home() {
    const ctx = await catalogContext();
    const [featured, newest, best, categoryList, brandList, promotions, banners] = await Promise.all([
      listProducts({ featured: true, sort: 'featured', limit: HOME_RAIL_LIMIT }, ctx),
      listProducts({ sort: 'newest', limit: HOME_RAIL_LIMIT }, ctx),
      listProducts({ best_seller: true, sort: 'best_selling', limit: HOME_RAIL_LIMIT }, ctx),
      categories(),
      brands(),
      homepagePromotions(ctx),
      heroBanners(ctx),
    ]);
    return {
      banners,
      promotions,
      featured: featured.items,
      newArrivals: newest.items,
      bestSellers: best.items,
      categories: categoryList.filter((c) => c.productCount > 0),
      brands: brandList.filter((b) => b.productCount > 0),
      newArrivalDays: ctx.newDays,
    };
  }

  async function publicSettings() {
    return settingsMap({ publicOnly: true });
  }

  return { home, listProducts, getProduct, filters, brands, categories, publicSettings };
}

module.exports = {
  createCatalogService,
  // สำหรับ unit test
  _internal: { storeClock, addDays, toDateOnly, toIsoDateTime, likeContains, uploadUrl, internalLink, discountPercent, parseSetting, variantStock, offsetMinutes, SORT_SQL },
};
