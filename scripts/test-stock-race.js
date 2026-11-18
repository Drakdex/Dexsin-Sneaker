'use strict';

/**
 * scripts/test-stock-race.js
 * ---------------------------------------------------------------------------
 * ทดสอบ Race Condition ของการกัน/ตัดสต็อกบน MySQL จริง (หลาย connection พร้อมกัน)
 *
 *   npm run test:stock-race
 *
 * สร้างสินค้าทดสอบชั่วคราว (status = draft, ไม่แสดงหน้าร้าน) ที่มีสต็อก 3 คู่
 * แล้วให้ลูกค้าจำลอง 25 คนแย่งกันพร้อมกัน — ต้องได้สินค้าเพียง 3 คนเท่านั้น
 * ลบข้อมูลทดสอบทั้งหมดเมื่อจบ (แม้ทดสอบล้มเหลว)
 *
 * Pattern ที่ Service Layer (Phase 7) ต้องใช้:
 *   [A] Conditional UPDATE (แนะนำ — คำสั่งเดียว, InnoDB ล็อกแถวอัตโนมัติ)
 *       UPDATE inventory SET quantity_reserved = quantity_reserved + ?
 *        WHERE variant_id = ? AND quantity_on_hand - quantity_reserved >= ?
 *       → affectedRows = 0 แปลว่าสต็อกไม่พอ → ROLLBACK ทั้งคำสั่งซื้อ
 *   [B] SELECT ... FOR UPDATE ภายใน Transaction (เมื่อต้องอ่านค่ามาคำนวณก่อน)
 *   [C] ชั้นสุดท้าย: CHECK (quantity_reserved <= quantity_on_hand) + UNSIGNED
 *       แม้โค้ดเขียนผิด (ไม่ล็อก) ฐานข้อมูลก็ไม่ยอมให้ขายเกิน
 */

const mysql = require('mysql2/promise');
const { connect, config } = require('./lib/db-connect');
const { DB_SQL_MODE } = require('../server/config/constants');
const { connectionOptions, sessionStatements } = require('../server/config/db-options');
const { hasFlag, c, banner } = require('./lib/cli');

const STOCK = 3;
const BUYERS = 25;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = () => sleep(Math.floor(Math.random() * 25));

let failed = 0;
function verdict(ok, msg) {
  if (!ok) failed += 1;
  console.log(`  ${ok ? c.ok('✔') : c.fail('✘')} ${msg}`);
}

async function main() {
  banner('Stock Race-Condition Test (MySQL)');
  if (config.isProduction && !hasFlag('force')) {
    throw new Error('ห้ามรันบน production (ใช้ --force ถ้าแน่ใจ — สคริปต์สร้างและลบสินค้าทดสอบชั่วคราว)');
  }

  const admin = await connect();
  const pool = mysql.createPool({ ...connectionOptions(config.db), connectionLimit: BUYERS }); // + TLS บน TiDB Cloud
  pool.on('connection', (conn) => {
    for (const [sql, params] of sessionStatements(config.db, DB_SQL_MODE)) conn.query(sql, params, () => {});
  });

  const stamp = Date.now();
  let productId = null;
  let variantId = null;

  const state = async () => {
    const [[row]] = await admin.query('SELECT quantity_on_hand h, quantity_reserved r FROM inventory WHERE variant_id = ?', [variantId]);
    return row;
  };
  const reset = async (onHand, reserved = 0) => {
    await admin.query('DELETE FROM inventory_movements WHERE variant_id = ?', [variantId]);
    await admin.query('UPDATE inventory SET quantity_reserved = 0, quantity_on_hand = ? WHERE variant_id = ?', [onHand, variantId]);
    if (reserved) await admin.query('UPDATE inventory SET quantity_reserved = ? WHERE variant_id = ?', [reserved, variantId]);
  };

  try {
    // ---- เตรียมข้อมูลทดสอบ
    const [[brand]] = await admin.query('SELECT id FROM brands ORDER BY id LIMIT 1');
    const [[category]] = await admin.query('SELECT id FROM categories ORDER BY id LIMIT 1');
    const [[size]] = await admin.query('SELECT id FROM sizes ORDER BY id LIMIT 1');
    if (!brand || !category || !size) throw new Error('ต้องมี brands / categories / sizes อย่างน้อยอย่างละ 1 แถว (รัน npm run db:init ก่อน)');
    const [p] = await admin.query(
      `INSERT INTO products (brand_id, category_id, name, slug, model, base_price, status)
       VALUES (?, ?, '__RACE TEST__', ?, 'RACE', 1, 'draft')`,
      [brand.id, category.id, `race-test-${stamp}`],
    );
    productId = p.insertId;
    const [col] = await admin.query(
      "INSERT INTO product_colors (product_id, color_name, color_code, color_family) VALUES (?, 'Race', 'RACE', 'multi')",
      [productId],
    );
    const [v] = await admin.query(
      'INSERT INTO product_variants (product_id, color_id, size_id, sku) VALUES (?, ?, ?, ?)',
      [productId, col.insertId, size.id, `RACE-${stamp}`],
    );
    variantId = v.insertId;
    await admin.query('INSERT INTO inventory (variant_id, quantity_on_hand) VALUES (?, ?)', [variantId, STOCK]);
    console.log(c.dim(`สินค้าทดสอบ #${productId}, variant #${variantId}, สต็อก ${STOCK} คู่, ผู้ซื้อพร้อมกัน ${BUYERS} คน\n`));

    // ---- [A] Conditional UPDATE
    console.log(c.bold('[A] Conditional UPDATE ใน Transaction'));
    const resultsA = await Promise.all(Array.from({ length: BUYERS }, async () => {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await jitter();
        const [r] = await conn.query(
          `UPDATE inventory SET quantity_reserved = quantity_reserved + 1
            WHERE variant_id = ? AND quantity_on_hand - quantity_reserved >= 1`,
          [variantId],
        );
        if (r.affectedRows !== 1) { await conn.rollback(); return false; }
        await conn.query(
          `INSERT INTO inventory_movements (variant_id, movement_type, quantity_change, on_hand_after, reserved_after, reference_type, note)
           SELECT variant_id, 'reserve', 1, quantity_on_hand, quantity_reserved, 'system', 'race test A' FROM inventory WHERE variant_id = ?`,
          [variantId],
        );
        await jitter();
        await conn.commit();
        return true;
      } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
    }));
    const okA = resultsA.filter(Boolean).length;
    const sA = await state();
    verdict(okA === STOCK, `ได้สินค้า ${okA}/${BUYERS} คน (ต้องเท่ากับ ${STOCK})`);
    verdict(sA.r === STOCK && sA.h === STOCK, `inventory: on_hand=${sA.h}, reserved=${sA.r}, available=${sA.h - sA.r}`);
    const [[movA]] = await admin.query('SELECT COUNT(*) n FROM inventory_movements WHERE variant_id = ?', [variantId]);
    verdict(movA.n === STOCK, `บันทึกประวัติสต็อก ${movA.n} รายการ ตรงกับจำนวนที่กันได้`);

    // ---- ตัดสต็อกตอนชำระเงิน (reserved → sold) พร้อมกัน
    console.log(c.bold('\n[A2] ตัดสต็อกตอนอนุมัติชำระเงินพร้อมกัน 10 คำขอ (reserved 3)'));
    const resultsCut = await Promise.all(Array.from({ length: 10 }, async () => {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await jitter();
        const [r] = await conn.query(
          `UPDATE inventory SET quantity_on_hand = quantity_on_hand - 1, quantity_reserved = quantity_reserved - 1
            WHERE variant_id = ? AND quantity_reserved >= 1 AND quantity_on_hand >= 1`,
          [variantId],
        );
        if (r.affectedRows !== 1) { await conn.rollback(); return false; }
        await conn.commit();
        return true;
      } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
    }));
    const cut = resultsCut.filter(Boolean).length;
    const sCut = await state();
    verdict(cut === STOCK && sCut.h === 0 && sCut.r === 0, `ตัดได้ ${cut} ครั้ง → on_hand=${sCut.h}, reserved=${sCut.r} (ไม่ติดลบ)`);

    // ---- [B] SELECT ... FOR UPDATE
    await reset(STOCK);
    console.log(c.bold('\n[B] SELECT ... FOR UPDATE ใน Transaction'));
    const resultsB = await Promise.all(Array.from({ length: BUYERS }, async () => {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [[row]] = await conn.query(
          'SELECT quantity_on_hand h, quantity_reserved r FROM inventory WHERE variant_id = ? FOR UPDATE',
          [variantId],
        );
        if (row.h - row.r < 1) { await conn.rollback(); return false; }
        await sleep(5); // จำลองการคำนวณราคา/โปรโมชั่นระหว่างถือ lock
        await conn.query('UPDATE inventory SET quantity_reserved = quantity_reserved + 1 WHERE variant_id = ?', [variantId]);
        await conn.commit();
        return true;
      } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
    }));
    const okB = resultsB.filter(Boolean).length;
    const sB = await state();
    verdict(okB === STOCK && sB.r === STOCK, `ได้สินค้า ${okB}/${BUYERS} คน, reserved=${sB.r}`);

    // ---- [C] โค้ดผิด: อ่านแบบไม่ล็อกแล้วบวกตรง ๆ — CHECK ต้องกันไว้
    await reset(STOCK);
    console.log(c.bold('\n[C] โค้ดที่เขียนผิด (ไม่ล็อก ไม่มีเงื่อนไข) — ทดสอบชั้นป้องกันสุดท้ายของฐานข้อมูล'));
    let blocked = 0;
    const resultsC = await Promise.all(Array.from({ length: BUYERS }, async () => {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [[row]] = await conn.query('SELECT quantity_on_hand h, quantity_reserved r FROM inventory WHERE variant_id = ?', [variantId]);
        if (row.h - row.r < 1) { await conn.rollback(); return false; }
        await sleep(5);
        await conn.query('UPDATE inventory SET quantity_reserved = quantity_reserved + 1 WHERE variant_id = ?', [variantId]);
        await conn.commit();
        return true;
      } catch (e) {
        await conn.rollback();
        if (['ER_CHECK_CONSTRAINT_VIOLATED', 'ER_CONSTRAINT_FAILED'].includes(e.code) || e.errno === 3819 || e.errno === 4025) { blocked += 1; return false; }
        throw e;
      } finally { conn.release(); }
    }));
    const sC = await state();
    verdict(sC.r <= sC.h, `reserved=${sC.r} ≤ on_hand=${sC.h} — CHECK constraint ปฏิเสธการขายเกิน ${blocked} ครั้ง (ผ่าน ${resultsC.filter(Boolean).length})`);
    console.log(c.dim('      หมายเหตุ: [C] แสดงว่าแม้โค้ดผิด DB ก็ไม่ยอมให้สต็อกติดลบ — แต่ service จริงต้องใช้ [A] หรือ [B] เท่านั้น'));
  } finally {
    if (productId) {
      await admin.query('DELETE FROM products WHERE id = ?', [productId]); // CASCADE → colors → variants → inventory → movements
      const [[left]] = await admin.query('SELECT COUNT(*) n FROM product_variants WHERE id = ?', [variantId]);
      console.log(c.dim(`\nลบข้อมูลทดสอบแล้ว (variant คงเหลือ ${left.n})`));
    }
    await pool.end();
    await admin.end();
  }

  if (failed === 0) console.log(c.ok('\n✅ ป้องกัน Race Condition ได้ทุกกรณี'));
  else { console.log(c.fail(`\n✘ ไม่ผ่าน ${failed} รายการ`)); process.exitCode = 1; }
}

main().catch((error) => {
  console.error(c.fail(`\n✘ ${error.message}`));
  process.exitCode = 1;
});
