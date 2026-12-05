'use strict';
/*
 * tests/schema/verify-schema.js — ชุดทดสอบ Schema + Migration แบบไม่ต้องมี MySQL
 *   npm run test:schema            (เพิ่ม --verbose เพื่อดูรายละเอียด)
 *
 * วิธีทำงาน
 *  - แปลง DDL ของ MySQL เป็น model แล้วจำลอง ALTER / RENAME / DROP ตามกฎ InnoDB
 *    (index อัตโนมัติของ FK, error 1553/1828/3730/3823, ชนิดคอลัมน์ FK ต้องตรงกัน)
 *  - รันข้อมูลจริงบน SQLite (node:sqlite) โดย rebuild ตารางทุกครั้งที่ ALTER พร้อมบังคับ FK + CHECK
 *  - ตรวจ: โครงสร้างหลัง migrate == schema.sql, ข้อมูลไม่หาย, rollback กลับเป็น v1 ทุกแถว,
 *          กฎความถูกต้องของข้อมูล, negative tests, guard ของ rollback
 *  - fixtures/v1 = โครงสร้างและข้อมูลชุดก่อน PROJECT CONTEXT UPDATE (ใช้ทดสอบ migration)
 *
 * ข้อจำกัด: SQLite ไม่บังคับ UNSIGNED และไม่จำลอง lock ของ InnoDB
 *           → ใช้ npm run db:check และ npm run test:stock-race บน MySQL จริงเสริมเสมอ
 *  - Parses MySQL DDL into a model and simulates ALTER/RENAME/DROP with InnoDB rules
 *  - Executes schema/seed/demo/migrations against SQLite (table-rebuild for ALTER) with FK + CHECK enforcement
 *  - Runs structural diff, data-preservation diff, integrity, negative and guard tests
 */
const path = require('node:path');
const fs = require('node:fs');

const PROJECT = path.resolve(__dirname, '../../database');
const V1 = path.resolve(__dirname, 'fixtures/v1');
const read = (p) => fs.readFileSync(p, 'utf8');

const results = [];
let failures = 0;
function record(group, name, ok, detail = '') {
  results.push({ group, name, ok, detail });
  if (!ok) failures += 1;
}

// ---------------------------------------------------------------- helpers
const { Engine } = require('./lib/engine');

// ---------------------------------------------------------------- model comparison
function structure(engine, exclude = /^(_bak|_mig|__|schema_migrations)/) {
  const out = {};
  for (const [n, t] of Object.entries(engine.tables)) {
    if (exclude.test(n)) continue;
    out[n] = {
      cols: t.cols.map((c) => `${c.name} ${c.norm}`),
      indexes: Object.fromEntries(Object.entries(t.indexes).map(([k, v]) => [k, `${v.unique ? 'UNIQUE ' : ''}(${v.cols.join(',')})`]).sort()),
      fks: Object.fromEntries(Object.entries(t.fks).map(([k, v]) => [k, `(${v.cols}) -> ${v.refTable}(${v.refCols}) ${v.onDelete}`]).sort()),
      checks: Object.fromEntries(Object.entries(t.checks).sort()),
    };
  }
  return { tables: out, views: Object.fromEntries(Object.entries(engine.views).sort()) };
}
function diff(a, b, pathStr = '') {
  const out = [];
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const k of [...keys].sort()) {
    const p = pathStr ? `${pathStr}.${k}` : k;
    const x = a ? a[k] : undefined; const y = b ? b[k] : undefined;
    if (x === undefined) out.push(`+ ${p} = ${JSON.stringify(y)}`);
    else if (y === undefined) out.push(`- ${p} = ${JSON.stringify(x)}`);
    else if (Array.isArray(x) || Array.isArray(y)) { if (JSON.stringify(x) !== JSON.stringify(y)) out.push(`~ ${p}\n     got:    ${JSON.stringify(x)}\n     expect: ${JSON.stringify(y)}`); }
    else if (typeof x === 'object') out.push(...diff(x, y, p));
    else if (x !== y) out.push(`~ ${p}: ${x} != ${y}`);
  }
  return out;
}

// ---------------------------------------------------------------- shared checks
const { INTEGRITY_CHECKS } = require('../../scripts/lib/integrity-checks');
function integrity(e, label) {
  for (const { name, sql } of INTEGRITY_CHECKS) {
    let rows; try { rows = e.q(sql); } catch (err) { record(label, `integrity: ${name}`, false, err.message); continue; }
    record(label, `integrity: ${name}`, rows.length === 0, rows.length ? JSON.stringify(rows.slice(0, 3)) : '');
  }
  try { e.fkCheck(); record(label, 'PRAGMA foreign_key_check (all rows)', true); } catch (err) { record(label, 'PRAGMA foreign_key_check (all rows)', false, err.message); }
}

function negativeTests(e, label) {
  const v = e.one('SELECT id, product_id, color_id, size_id, sku FROM product_variants ORDER BY id LIMIT 1');
  const otherColor = e.one('SELECT id FROM product_colors WHERE product_id <> ? ORDER BY id LIMIT 1', v.product_id);
  const freeSize = e.one('SELECT id FROM sizes WHERE id NOT IN (SELECT size_id FROM product_variants WHERE color_id = ?) ORDER BY id LIMIT 1', v.color_id);
  const color = e.one('SELECT product_id, color_code FROM product_colors WHERE id = ?', v.color_id);
  const usedColor = e.one('SELECT pv.color_id id FROM order_items oi JOIN product_variants pv ON pv.id = oi.variant_id LIMIT 1');
  const mustFail = {
    'variant uses color of another product (composite FK)': `INSERT INTO product_variants (product_id,color_id,size_id,sku) VALUES (${v.product_id},${otherColor.id},${freeSize.id},'NEG-1')`,
    'duplicate SKU': `INSERT INTO product_variants (product_id,color_id,size_id,sku) VALUES (${v.product_id},${v.color_id},${freeSize.id},'${v.sku}')`,
    'duplicate color + size': `INSERT INTO product_variants (product_id,color_id,size_id,sku) VALUES (${v.product_id},${v.color_id},${v.size_id},'NEG-2')`,
    'duplicate color_code in same product': `INSERT INTO product_colors (product_id,color_name,color_code,color_family) VALUES (${color.product_id},'x','${color.color_code}','black')`,
    'invalid color_family enum': `INSERT INTO product_colors (product_id,color_name,color_code,color_family) VALUES (${color.product_id},'x','NEGX','gold')`,
    'variant with unknown size': `INSERT INTO product_variants (product_id,color_id,size_id,sku) VALUES (${v.product_id},${v.color_id},999,'NEG-3')`,
    'inventory for unknown variant': 'INSERT INTO inventory (variant_id,quantity_on_hand) VALUES (999999,1)',
    'duplicate inventory row for variant': `INSERT INTO inventory (variant_id,quantity_on_hand) VALUES (${v.id},1)`,
    'reserved > on_hand': `UPDATE inventory SET quantity_reserved = quantity_on_hand + 1 WHERE variant_id = ${v.id}`,
    'cart item with unknown variant': 'INSERT INTO cart_items (user_id,variant_id,quantity) VALUES (2,999999,1)',
    'cart qty > 10': `INSERT INTO cart_items (user_id,variant_id,quantity) VALUES (2,${v.id},11)`,
    'duplicate cart line (user + variant)': `INSERT INTO cart_items (user_id,variant_id,quantity) VALUES (2,${v.id},1); INSERT INTO cart_items (user_id,variant_id,quantity) VALUES (2,${v.id},1)`,
    'order item with unknown variant': "INSERT INTO order_items (order_id,variant_id,product_id,product_name,brand_name,color_name,size_label,sku,unit_price,quantity,line_total) VALUES (2,999999,1,'a','b','c','d','e',100,1,100)",
    'booking with unknown variant': "INSERT INTO bookings (booking_number,user_id,variant_id,unit_price,pickup_date,pickup_time) VALUES ('NEG',2,999999,100,'2026-12-01','15:00:00')",
    'product image with unknown color': "INSERT INTO media_files (id,context,file_path,original_name,mime_type,size_bytes) VALUES (9001,'product','neg.jpg','n.jpg','image/jpeg',1); INSERT INTO product_images (product_id,color_id,media_id) VALUES (1,999999,9001)",
    'delete color that has sold variants (RESTRICT via order_items)': `DELETE FROM product_colors WHERE id = ${usedColor.id}`,
    'delete variant referenced by order (RESTRICT)': 'DELETE FROM product_variants WHERE id = (SELECT variant_id FROM order_items LIMIT 1)',
    'delete product with orders (RESTRICT)': 'DELETE FROM products WHERE id = (SELECT product_id FROM order_items LIMIT 1)',
    'order total mismatch': "INSERT INTO orders (order_number,user_id,subtotal,total_amount) VALUES ('NEG-O',2,100,90)",
    'line_total ≠ unit_price × qty': `INSERT INTO order_items (order_id,variant_id,product_id,product_name,brand_name,color_name,size_label,sku,unit_price,quantity,line_total) VALUES (2,${v.id},${v.product_id},'a','b','c','d','e',100,2,150)`,
    'promo target with 2 fields': 'INSERT INTO promotion_targets (promotion_id,category_id,brand_id) VALUES (1,1,1)',
    'promo target with 0 fields': 'INSERT INTO promotion_targets (promotion_id) VALUES (1)',
    'promo percent > 100': "INSERT INTO promotions (name,discount_type,discount_value,starts_at,ends_at) VALUES ('x','percent',150,'2026-01-01','2026-02-01')",
    'promo ends before start': "INSERT INTO promotions (name,discount_type,discount_value,starts_at,ends_at) VALUES ('x','fixed',50,'2026-02-01','2026-01-01')",
    'promo used_count > limit': 'UPDATE promotions SET used_count = usage_limit_total + 1 WHERE usage_limit_total IS NOT NULL',
    'duplicate promo code': "INSERT INTO promotions (name,code,discount_type,discount_value,starts_at,ends_at) VALUES ('x',(SELECT code FROM promotions WHERE code IS NOT NULL LIMIT 1),'fixed',50,'2026-01-01','2026-02-01')",
    'sale_price ≥ base_price': 'UPDATE products SET sale_price = base_price WHERE id = 1',
    'duplicate email': "INSERT INTO users (first_name,last_name,email,password_hash) VALUES ('a','b','member@dexsin.local','x')",
    'invalid role enum': "INSERT INTO users (role,first_name,last_name,email,password_hash) VALUES ('root','a','b','neg@x.y','x')",
    'duplicate wishlist': 'INSERT INTO wishlists (user_id,product_id) VALUES (2,1); INSERT INTO wishlists (user_id,product_id) VALUES (2,1)',
    'birthday claim twice / year': "INSERT INTO birthday_claims (user_id,privilege_id,claim_year,benefit_type) VALUES (3,1,2026,'bonus_points'); INSERT INTO birthday_claims (user_id,privilege_id,claim_year,benefit_type) VALUES (3,1,2026,'bonus_points')",
    'zero-point ledger entry': "INSERT INTO point_transactions (user_id,type,points,balance_after,reference_type,description) VALUES (2,'adjust',0,0,'admin','x')",
    'order for unknown user': "INSERT INTO orders (order_number,user_id,subtotal,total_amount) VALUES ('NEG-U',999,0,0)",
    'coupon reward without value': "INSERT INTO rewards (name,reward_type,points_required) VALUES ('x','coupon',100)",
    'disallowed upload mime': "INSERT INTO media_files (context,file_path,original_name,mime_type,size_bytes) VALUES ('product','a.exe','a.exe','application/x-msdownload',10)",
  };
  let pass = 0;
  for (const [name, sql] of Object.entries(mustFail)) {
    e.db.exec('SAVEPOINT neg');
    let rejected = false; let msg = '';
    try { e.db.exec(sql); } catch (err) { rejected = true; msg = err.message; }
    e.db.exec('ROLLBACK TO neg'); e.db.exec('RELEASE neg');
    if (rejected) pass += 1;
    record(label, `negative: ${name}`, rejected, rejected ? msg.split('\n')[0] : 'ACCEPTED — constraint missing');
  }
  // positive: deleting an unused color cascades to its variants + inventory
  e.db.exec('SAVEPOINT pos');
  const unused = e.one('SELECT pc.id, (SELECT COUNT(*) FROM product_variants WHERE color_id = pc.id) n FROM product_colors pc WHERE NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.color_id = pc.id AND (EXISTS (SELECT 1 FROM order_items oi WHERE oi.variant_id = pv.id) OR EXISTS (SELECT 1 FROM bookings b WHERE b.variant_id = pv.id))) ORDER BY pc.id DESC LIMIT 1');
  let ok = false; let detail = '';
  if (unused) {
    const invBefore = e.one('SELECT COUNT(*) c FROM inventory').c;
    e.db.exec(`DELETE FROM product_colors WHERE id = ${unused.id}`);
    const left = e.one('SELECT COUNT(*) c FROM product_variants WHERE color_id = ?', unused.id).c;
    const invAfter = e.one('SELECT COUNT(*) c FROM inventory').c;
    ok = left === 0 && invBefore - invAfter === unused.n;
    detail = `color ${unused.id}: ${unused.n} variants + inventory rows removed by CASCADE`;
  }
  e.db.exec('ROLLBACK TO pos'); e.db.exec('RELEASE pos');
  record(label, 'positive: delete unused color cascades variants → inventory', ok, detail);
  return { pass, total: Object.keys(mustFail).length };
}

function stockAtomicityTest(e, label) {
  // the reservation pattern used by the service layer (Phase 7): conditional single-statement UPDATE
  const v = e.one('SELECT variant_id FROM inventory WHERE quantity_on_hand - quantity_reserved = 1 LIMIT 1');
  e.db.exec('SAVEPOINT race');
  const sql = 'UPDATE inventory SET quantity_reserved = quantity_reserved + ? WHERE variant_id = ? AND quantity_on_hand - quantity_reserved >= ?';
  const first = e.changes(sql, 1, v.variant_id, 1);
  const second = e.changes(sql, 1, v.variant_id, 1);
  const overReserve = e.changes(sql, 5, v.variant_id, 5);
  const after = e.one('SELECT quantity_on_hand - quantity_reserved a FROM inventory WHERE variant_id = ?', v.variant_id).a;
  e.db.exec('ROLLBACK TO race'); e.db.exec('RELEASE race');
  record(label, 'atomic reserve: last unit reserved once, 2nd attempt affects 0 rows', first === 1 && second === 0 && overReserve === 0 && after === 0,
    `1st=${first} 2nd=${second} over=${overReserve} available_after=${after}`);
}

function counts(e) {
  const tables = Object.values(e.tables).filter((t) => !/^(_bak|_mig|__)/.test(t.name));
  const fks = tables.reduce((n, t) => n + Object.keys(t.fks).length, 0);
  const composite = tables.reduce((n, t) => n + Object.values(t.fks).filter((f) => f.cols.length > 1).length, 0);
  const uniques = tables.reduce((n, t) => n + Object.entries(t.indexes).filter(([k, v]) => v.unique && k !== 'PRIMARY').length, 0);
  const pks = tables.filter((t) => t.pk.length).length;
  const checks = tables.reduce((n, t) => n + Object.keys(t.checks).length, 0);
  const indexes = tables.reduce((n, t) => n + Object.keys(t.indexes).length, 0);
  const implicit = tables.reduce((n, t) => n + Object.values(t.indexes).filter((i) => i.implicit).length, 0);
  const enums = tables.reduce((n, t) => n + t.cols.filter((c) => /^ENUM/i.test(c.raw)).length, 0);
  const notNull = tables.reduce((n, t) => n + t.cols.filter((c) => !c.nullable).length, 0);
  return { tables: tables.length, views: Object.keys(e.views).length, pks, fks, composite, uniques, checks, indexes, implicit, enums, notNull };
}

// ================================================================= RUN
const fresh = new Engine('fresh-v2');
function step(group, name, fn) {
  try { const d = fn(); record(group, name, true, d || ''); return true; } catch (err) { record(group, name, false, err.message); return false; }
}

// --- A. Fresh install v2
step('A fresh v2', 'schema.sql executes (InnoDB rules simulated)', () => fresh.runFile(path.join(PROJECT, 'schema.sql')));
step('A fresh v2', 'seed.sql executes', () => fresh.runFile(path.join(PROJECT, 'seed.sql')));
step('A fresh v2', 'demo.sql executes', () => fresh.runFile(path.join(PROJECT, 'demo.sql')));
const freshCounts = counts(fresh);
integrity(fresh, 'A fresh v2');
const negFresh = negativeTests(fresh, 'A fresh v2');
stockAtomicityTest(fresh, 'A fresh v2');
const freshRows = Object.fromEntries(['brands', 'categories', 'products', 'product_colors', 'product_variants', 'inventory', 'orders', 'order_items', 'bookings'].map((t) => [t, fresh.one(`SELECT COUNT(*) c FROM ${t}`).c]));
const variantSample = fresh.q('SELECT sku, color_name, size_label, quantity_available FROM v_variant_stock ORDER BY variant_id LIMIT 4');
const perProduct = fresh.q('SELECT p.id, p.model, b.name brand, c.slug cat, (SELECT COUNT(*) FROM product_colors WHERE product_id=p.id) colors, (SELECT COUNT(*) FROM product_variants WHERE product_id=p.id) variants, s.total_available avail FROM products p JOIN brands b ON b.id=p.brand_id JOIN categories c ON c.id=p.category_id JOIN v_product_stock s ON s.product_id=p.id ORDER BY p.id');

{
  const { content } = { content: read(path.join(PROJECT, 'schema.sql')) };
  const fkNames = [...content.matchAll(/CONSTRAINT\s+(\w+)\s+FOREIGN KEY/g)].length;
  const ckNames = [...content.matchAll(/CONSTRAINT\s+(\w+)\s+CHECK/g)].length;
  const uqNames = [...content.matchAll(/UNIQUE KEY\s+(\w+)/g)].length;
  record('A fresh v2', `db-check.js name parser matches model (FK ${fkNames}, CHECK ${ckNames}, UNIQUE ${uqNames})`,
    fkNames === freshCounts.fks && ckNames === freshCounts.checks && uqNames === freshCounts.uniques);
}
// --- B. Migration v1 -> v2 on existing data
const mig = new Engine('migrate');
let migOk = step('B migrate', 'load v1 schema + seed + demo (existing data)', () => {
  mig.runFile(path.join(V1, 'schema.sql')); mig.runFile(path.join(V1, 'seed.sql')); mig.runFile(path.join(V1, 'demo.sql'));
});
const v1Structure = structure(mig);
const v1Data = mig.dump();
const pre = {
  products: mig.q('SELECT id, color_name, color_hex FROM products ORDER BY id'),
  sizes: mig.q('SELECT id, product_id, size_id, sku FROM product_sizes ORDER BY id'),
  inventory: mig.q('SELECT product_size_id v, quantity_on_hand h, quantity_reserved r FROM inventory ORDER BY 1'),
  orderItems: mig.q('SELECT id, product_size_id v FROM order_items ORDER BY id'),
  bookings: mig.q('SELECT id, product_size_id v FROM bookings ORDER BY id'),
  movements: mig.one('SELECT COUNT(*) c FROM inventory_movements').c,
};
const MIG = process.env.MIG_DIR || path.join(PROJECT, 'migrations');
if (migOk) migOk = step('B migrate', '001_color_variants.up.sql', () => mig.runFile(path.join(MIG, '001_color_variants.up.sql')));
if (migOk) migOk = step('B migrate', '002_catalog_taxonomy.up.sql', () => mig.runFile(path.join(MIG, '002_catalog_taxonomy.up.sql')));
if (migOk) migOk = step('B migrate', '003_live_chat.up.sql', () => mig.runFile(path.join(MIG, '003_live_chat.up.sql')));
if (migOk) {
  const d = diff(structure(mig), structure(fresh));
  record('B migrate', 'migrated structure == fresh schema.sql v2 (columns, PK, indexes, FKs, CHECKs, views)', d.length === 0, d.slice(0, 12).join('\n'));
  const pc = mig.q('SELECT product_id, color_name, color_hex, sort_order FROM product_colors ORDER BY product_id');
  record('B migrate', 'data: every product → exactly 1 color with original color_name/hex',
    pc.length === pre.products.length && pre.products.every((p, i) => pc[i].product_id === p.id && pc[i].color_name === p.color_name && pc[i].color_hex === p.color_hex));
  const pv = mig.q('SELECT pv.id, pv.product_id, pv.size_id, pv.sku, pc.product_id cp FROM product_variants pv JOIN product_colors pc ON pc.id = pv.color_id ORDER BY pv.id');
  record('B migrate', `data: ${pre.sizes.length} variants keep id / product / size / SKU`, pv.length === pre.sizes.length && pre.sizes.every((s, i) => pv[i].id === s.id && pv[i].product_id === s.product_id && pv[i].size_id === s.size_id && pv[i].sku === s.sku && pv[i].cp === s.product_id));
  const inv = mig.q('SELECT variant_id v, quantity_on_hand h, quantity_reserved r FROM inventory ORDER BY 1');
  record('B migrate', 'data: inventory per variant unchanged (on_hand, reserved)', JSON.stringify(inv) === JSON.stringify(pre.inventory));
  record('B migrate', 'data: order_items → same variant ids', JSON.stringify(mig.q('SELECT id, variant_id v FROM order_items ORDER BY id')) === JSON.stringify(pre.orderItems));
  record('B migrate', 'data: bookings → same variant ids', JSON.stringify(mig.q('SELECT id, variant_id v FROM bookings ORDER BY id')) === JSON.stringify(pre.bookings));
  record('B migrate', 'data: inventory_movements preserved', mig.one('SELECT COUNT(*) c FROM inventory_movements').c === pre.movements);
  const others = diff(
    Object.fromEntries(Object.entries(mig.dump()).filter(([k]) => !k.startsWith('chat_') && !['products', 'product_variants', 'product_colors', 'inventory', 'inventory_movements', 'cart_items', 'order_items', 'bookings', 'product_images', 'brands', 'categories'].includes(k)).map(([k, v]) => [k, JSON.stringify(v)])),
    Object.fromEntries(Object.entries(v1Data).filter(([k]) => !['products', 'product_sizes', 'inventory', 'inventory_movements', 'cart_items', 'order_items', 'bookings', 'product_images', 'brands', 'categories'].includes(k)).map(([k, v]) => [k, JSON.stringify(v)])),
  );
  record('B migrate', 'data: all other 24 tables byte-identical after migration', others.length === 0, others.slice(0, 3).join('\n'));
  const tax = mig.q("SELECT 'b:'||slug s FROM brands WHERE slug='timberland' UNION ALL SELECT 'c:'||slug FROM categories WHERE slug IN ('sportstyle','streetwear','boots-outdoor')");
  record('B migrate', '002: Timberland + 3 new categories added, old categories kept', tax.length === 4 && mig.one('SELECT COUNT(*) c FROM categories').c === 8);
  record('B migrate', 'backup tables _bak001_* created', !!mig.tables._bak001_products && !!mig.tables._bak001_product_sizes);
  integrity(mig, 'B migrate');
  negativeTests(mig, 'B migrate');
  stockAtomicityTest(mig, 'B migrate');

  // --- C. Rollback
  record('B migrate', '003: chat tables created empty', ['chat_conversations', 'chat_messages', 'chat_admin_presence'].every((t) => mig.tables[t] && mig.one(`SELECT COUNT(*) c FROM ${t}`).c === 0));
  let downOk = step('C rollback', '003_live_chat.down.sql', () => mig.runFile(path.join(MIG, '003_live_chat.down.sql')));
  if (downOk) downOk = step('C rollback', '002_catalog_taxonomy.down.sql', () => mig.runFile(path.join(MIG, '002_catalog_taxonomy.down.sql')));
  if (downOk) downOk = step('C rollback', '001_color_variants.down.sql', () => mig.runFile(path.join(MIG, '001_color_variants.down.sql')));
  if (downOk) {
    const sd = diff(structure(mig), v1Structure);
    record('C rollback', 'structure after rollback == original v1', sd.length === 0, sd.slice(0, 12).join('\n'));
    const dd = diff(Object.fromEntries(Object.entries(mig.dump()).map(([k, v]) => [k, JSON.stringify(v)])), Object.fromEntries(Object.entries(v1Data).map(([k, v]) => [k, JSON.stringify(v)])));
    record('C rollback', 'data after rollback == original v1 (all 35 tables, every row; updated_at ignored)', dd.length === 0, dd.slice(0, 5).join('\n'));
    try { mig.fkCheck(); record('C rollback', 'FK check after rollback', true); } catch (err) { record('C rollback', 'FK check after rollback', false, err.message); }
  }
}

// --- D. Rollback guards
function migratedCopy(label) {
  const e = new Engine(label);
  e.runFile(path.join(V1, 'schema.sql')); e.runFile(path.join(V1, 'seed.sql')); e.runFile(path.join(V1, 'demo.sql'));
  e.runFile(path.join(MIG, '001_color_variants.up.sql')); e.runFile(path.join(MIG, '002_catalog_taxonomy.up.sql'));
  return e;
}
step('D guards', 'rollback BLOCKED when a 2nd color variant was sold (and nothing changed)', () => {
  const e = migratedCopy('guard-sold');
  e.run("INSERT INTO product_colors (id, product_id, color_name, color_code, color_family, sort_order) VALUES (500, 1, 'Black', 'BLK', 'black', 2)");
  e.run("INSERT INTO product_variants (id, product_id, color_id, size_id, sku) VALUES (5000, 1, 500, 10, 'DX-0001-BLK-420')");
  e.run('INSERT INTO inventory (variant_id, quantity_on_hand) VALUES (5000, 0)');
  e.run("INSERT INTO order_items (order_id, variant_id, product_id, product_name, brand_name, color_name, size_label, sku, unit_price, quantity, line_total) VALUES (2, 5000, 1, 'x', 'Nike', 'Black', 'EU 42', 'DX-0001-BLK-420', 0, 1, 0)");
  e.run('UPDATE orders SET subtotal = subtotal + 0 WHERE id = 2');
  e.runFile(path.join(MIG, '002_catalog_taxonomy.down.sql'));
  const beforeStruct = JSON.stringify(structure(e));
  let blocked = false; let msg = '';
  try { e.runFile(path.join(MIG, '001_color_variants.down.sql')); } catch (err) { blocked = /CHECK constraint failed/.test(err.message); msg = err.message.split('\n')[0]; }
  if (!blocked) throw new Error('rollback was NOT blocked');
  if (JSON.stringify(structure(e)) !== beforeStruct) throw new Error('structure changed before guard stopped');
  return msg;
});
step('D guards', 'rollback BLOCKED when a 2nd color still has stock', () => {
  const e = migratedCopy('guard-stock');
  e.run("INSERT INTO product_colors (id, product_id, color_name, color_code, color_family, sort_order) VALUES (500, 1, 'Black', 'BLK', 'black', 2)");
  e.run("INSERT INTO product_variants (id, product_id, color_id, size_id, sku) VALUES (5000, 1, 500, 10, 'DX-0001-BLK-420')");
  e.run('INSERT INTO inventory (variant_id, quantity_on_hand) VALUES (5000, 3)');
  e.runFile(path.join(MIG, '002_catalog_taxonomy.down.sql'));
  let blocked = false;
  try { e.runFile(path.join(MIG, '001_color_variants.down.sql')); } catch (err) { blocked = /CHECK constraint failed/.test(err.message); }
  if (!blocked) throw new Error('rollback was NOT blocked');
});
step('D guards', 'rollback ALLOWED when 2nd color is unused & empty (its variants removed)', () => {
  const e = migratedCopy('guard-unused');
  e.run("INSERT INTO product_colors (id, product_id, color_name, color_code, color_family, sort_order) VALUES (500, 1, 'Black', 'BLK', 'black', 2)");
  e.run("INSERT INTO product_variants (id, product_id, color_id, size_id, sku) VALUES (5000, 1, 500, 10, 'DX-0001-BLK-420')");
  e.run('INSERT INTO inventory (variant_id, quantity_on_hand) VALUES (5000, 0)');
  e.runFile(path.join(MIG, '002_catalog_taxonomy.down.sql'));
  e.runFile(path.join(MIG, '001_color_variants.down.sql'));
  if (e.one('SELECT COUNT(*) c FROM product_sizes WHERE id = 5000').c !== 0) throw new Error('secondary variant survived');
  if (e.one("SELECT color_name FROM products WHERE id = 1").color_name !== 'White') throw new Error('primary color not restored');
  e.fkCheck();
});
step('D guards', '002 rollback BLOCKED when Timberland already has products', () => {
  const e = migratedCopy('guard-002');
  e.run("INSERT INTO products (brand_id, category_id, name, slug, model, base_price) SELECT id, 1, 'T', 't-x', 'T', 100 FROM brands WHERE slug='timberland'");
  let blocked = false;
  try { e.runFile(path.join(MIG, '002_catalog_taxonomy.down.sql')); } catch (err) { blocked = /CHECK constraint failed/.test(err.message); }
  if (!blocked) throw new Error('not blocked');
});
step('D guards', '002 is a no-op on a fresh v2 database (taxonomy already present)', () => {
  const e = new Engine('noop');
  e.runFile(path.join(PROJECT, 'schema.sql')); e.runFile(path.join(PROJECT, 'seed.sql'));
  const b = e.one('SELECT COUNT(*) c FROM brands').c; const c = e.one('SELECT COUNT(*) c FROM categories').c;
  e.runFile(path.join(MIG, '002_catalog_taxonomy.up.sql'));
  if (e.one('SELECT COUNT(*) c FROM brands').c !== b || e.one('SELECT COUNT(*) c FROM categories').c !== c) throw new Error('duplicated rows');
  e.runFile(path.join(MIG, '002_catalog_taxonomy.down.sql'));
  if (e.one('SELECT COUNT(*) c FROM brands').c !== b) throw new Error('down removed pre-existing brand');
});
step('D guards', '003 refuses to run twice (precondition @forbid-table)', () => {
  let refused = false;
  try { fresh.runFile(path.join(MIG, '003_live_chat.up.sql')); } catch (err) { refused = /precondition/.test(err.message); }
  if (!refused) throw new Error('not refused');
});
step('D guards', '001 refuses to run twice (precondition @forbid-table)', () => {
  let refused = false;
  try { fresh.runFile(path.join(MIG, '001_color_variants.up.sql')); } catch (err) { refused = /precondition/.test(err.message); }
  if (!refused) throw new Error('not refused');
});

// ---------------------------------------------------------------- report
const groups = [...new Set(results.map((r) => r.group))];
for (const g of groups) {
  const rs = results.filter((r) => r.group === g);
  console.log(`\n■ ${g}  —  ${rs.filter((r) => r.ok).length}/${rs.length} passed`);
  for (const r of rs) {
    const showDetail = !r.ok || process.argv.includes('--verbose');
    console.log(`  ${r.ok ? '✔' : '✘'} ${r.name}${showDetail && r.detail ? `\n      ${r.detail.replace(/\n/g, '\n      ')}` : ''}`);
  }
}
console.log('\nCOUNTS (fresh v2):', JSON.stringify(freshCounts));
console.log('ROWS   (fresh v2):', JSON.stringify(freshRows));
console.log('NEGATIVE (fresh):', `${negFresh.pass}/${negFresh.total}`);
if (process.argv.includes('--verbose')) { console.table(perProduct); console.table(variantSample); }
console.log(`\nTOTAL: ${results.length - failures}/${results.length} checks passed${failures ? `  —  ${failures} FAILED` : ''}`);
process.exit(failures ? 1 : 0);
