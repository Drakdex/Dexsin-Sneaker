'use strict';

/**
 * tests/helpers-sqlite.js — ฐานข้อมูลจริงของโปรเจกต์ (schema + seed [+ demo]) บน node:sqlite
 * ให้ service ที่รับ db = { query, queryOne, withTransaction } ทดสอบได้โดยไม่ต้องมี MySQL
 * พฤติกรรมเลียนแบบ mysql2: INSERT/UPDATE/DELETE คืน { insertId, affectedRows }, ซ้ำ UNIQUE → code ER_DUP_ENTRY
 */

const path = require('node:path');
const { Engine } = require('./schema/lib/engine');

const DB_DIR = path.resolve(__dirname, '../database');

function createSqliteDb({ demo = true } = {}) {
  const engine = new Engine('test');
  for (const f of ['schema.sql', 'seed.sql', ...(demo ? ['demo.sql'] : [])]) engine.runFile(path.join(DB_DIR, f));
  const norm = (params) => params.map((p) => (p === undefined ? null : p === true ? 1 : p === false ? 0 : p));
  const query = async (sql, params = []) => {
    try {
      const stmt = engine.db.prepare(sql);
      if (/^\s*(SELECT|WITH)\b/i.test(sql)) return stmt.all(...norm(params));
      const r = stmt.run(...norm(params));
      return { insertId: Number(r.lastInsertRowid), affectedRows: Number(r.changes) };
    } catch (error) {
      if (/UNIQUE constraint failed/.test(error.message)) error.code = 'ER_DUP_ENTRY';
      if (/CHECK constraint failed/.test(error.message)) error.code = 'ER_CHECK_CONSTRAINT_VIOLATED';
      throw error;
    }
  };
  const queryOne = async (sql, params = []) => {
    const rows = await query(sql, params);
    return Array.isArray(rows) && rows.length ? rows[0] : null;
  };
  let depth = 0;
  const withTransaction = async (work) => {
    if (depth > 0) return work({ query, queryOne });
    depth += 1;
    engine.db.exec('BEGIN');
    try {
      const out = await work({ query, queryOne });
      engine.db.exec('COMMIT');
      return out;
    } catch (error) {
      engine.db.exec('ROLLBACK');
      throw error;
    } finally {
      depth -= 1;
    }
  };
  return { engine, db: { query, queryOne, withTransaction } };
}

module.exports = { createSqliteDb };
