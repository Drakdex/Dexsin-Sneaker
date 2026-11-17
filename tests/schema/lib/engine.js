'use strict';
/*
 * tests/schema/lib/engine.js
 * ---------------------------------------------------------------------------
 * ตัวจำลอง MySQL/InnoDB DDL บน SQLite (node:sqlite) — แยกออกจาก verify-schema.js
 * เพื่อให้ชุดทดสอบอื่น (เช่น tests/schema/catalog-queries.test.js) โหลดฐานข้อมูลจริง
 * จาก database/schema.sql + seed.sql + demo.sql แล้วรัน SQL ของ service ได้โดยไม่ต้องมี MySQL
 */
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { splitStatements, parseDirectives } = require('../../../scripts/lib/sql-file');

const read = (p) => fs.readFileSync(p, 'utf8');

function splitTop(body) {
  const items = []; let depth = 0; let cur = ''; let q = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === "'") { if (q && body[i + 1] === "'") { cur += "''"; i++; continue; } q = !q; }
    if (!q) { if (c === '(') depth++; if (c === ')') depth--; if (c === ',' && depth === 0) { items.push(cur.trim()); cur = ''; continue; } }
    cur += c;
  }
  if (cur.trim()) items.push(cur.trim());
  return items;
}
const cols = (s) => s.split(',').map((x) => x.trim().replace(/`/g, ''));
function stripComment(def) { return def.replace(/\s+COMMENT\s+'(?:[^']|'')*'/gi, ''); }
function normDef(def) {
  const lits = [];
  let s = stripComment(def).replace(/'(?:[^']|'')*'/g, (m) => { lits.push(m); return `\u0000${lits.length - 1}\u0000`; });
  s = s.replace(/\s+(AFTER\s+\w+|FIRST)\s*$/i, '').replace(/\s+/g, ' ').trim().toUpperCase();
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => lits[i]);
}
function baseType(def) {
  const m = def.match(/^(ENUM\([^)]*\)|[A-Za-z]+(?:\(\d+(?:,\d+)?\))?(?:\s+UNSIGNED)?)/i);
  return m[1].replace(/\(\d+\)/, '').replace(/\s+/g, ' ').toUpperCase();
}
function parseAction(rest) {
  const m = rest.match(/ON DELETE (CASCADE|SET NULL|RESTRICT|NO ACTION)/i);
  return m ? m[1].toUpperCase() : 'RESTRICT';
}
function clone(o) { return JSON.parse(JSON.stringify(o)); }

// ---------------------------------------------------------------- model
function newTable(name) { return { name, cols: [], pk: [], indexes: {}, fks: {}, checks: {}, opaque: false }; }
function colIdx(t, n) { return t.cols.findIndex((c) => c.name === n); }
function covered(t, fkCols) {
  return Object.values(t.indexes).some((ix) => fkCols.every((c, i) => ix.cols[i] === c));
}
function makeCol(name, raw) {
  return { name, raw: raw.trim(), norm: normDef(raw), type: baseType(raw.trim()), nullable: !/NOT NULL/i.test(raw), autoInc: /AUTO_INCREMENT/i.test(raw) };
}

class Engine {
  constructor(label) {
    this.label = label;
    this.db = new DatabaseSync(':memory:');
    this.db.exec('PRAGMA foreign_keys = ON');
    this.db.function('lpad', (s, n, p) => String(s).padStart(Number(n), String(p)));
    this.db.function('mysql_left', (s, n) => (s === null ? null : [...String(s)].slice(0, Number(n)).join('')));
    this.db.function('char_length', (s) => (s === null ? null : [...String(s)].length));
    this.db.function('regexp_replace', (s, re, rep) => (s === null ? null : String(s).replace(new RegExp(re, 'g'), rep)));
    this.tables = {};
    this.views = {};
    this.temp = {};
    this.stmtCount = 0;
  }

  error(msg) { throw new Error(`[${this.label}] ${msg}`); }

  // ---- DDL parse
  parseCreate(stmt) {
    const head = stmt.match(/^CREATE\s+(TEMPORARY\s+)?TABLE\s+(IF\s+NOT\s+EXISTS\s+)?(\w+)\s*/i);
    const name = head[3];
    const t = newTable(name);
    if (/^\s*AS\s+SELECT/i.test(stmt.slice(head[0].length))) { t.opaque = true; return { t, temp: !!head[1], ifNotExists: !!head[2], asSelect: stmt.slice(head[0].length).replace(/^\s*AS\s+/i, '') }; }
    const open = stmt.indexOf('(', head[0].length - 1);
    const close = stmt.lastIndexOf(')');
    for (const it of splitTop(stmt.slice(open + 1, close))) this.applyItem(t, it, true);
    this.addImplicitIndexes(t);
    return { t, temp: !!head[1], ifNotExists: !!head[2] };
  }

  applyItem(t, it, inCreate) {
    let m;
    if ((m = it.match(/^PRIMARY KEY\s*\(([^)]+)\)/i))) { t.pk = cols(m[1]); t.indexes.PRIMARY = { cols: t.pk, unique: true }; return; }
    if ((m = it.match(/^(UNIQUE\s+)?(?:KEY|INDEX)\s+(\w+)\s*\(([^)]+)\)/i))) {
      if (t.indexes[m[2]]) this.error(`duplicate index ${t.name}.${m[2]}`);
      t.indexes[m[2]] = { cols: cols(m[3]), unique: !!m[1] }; return;
    }
    if ((m = it.match(/^CONSTRAINT\s+(\w+)\s+FOREIGN KEY\s*\(([^)]+)\)\s*REFERENCES\s+(\w+)\s*\(([^)]+)\)(.*)$/is))) {
      t.fks[m[1]] = { cols: cols(m[2]), refTable: m[3], refCols: cols(m[4]), onDelete: parseAction(m[5]) }; return;
    }
    if ((m = it.match(/^CONSTRAINT\s+(\w+)\s+CHECK\s*\(([\s\S]*)\)$/i))) { t.checks[m[1]] = m[2].replace(/\s+/g, ' ').trim(); return; }
    if ((m = it.match(/^(\w+)\s+([\s\S]+)$/)) && !/^(CONSTRAINT|UNIQUE|KEY|PRIMARY|INDEX)$/i.test(m[1])) {
      if (!inCreate) this.error('applyItem column outside create');
      if (colIdx(t, m[1]) >= 0) this.error(`duplicate column ${t.name}.${m[1]}`);
      t.cols.push(makeCol(m[1], m[2])); return;
    }
    this.error(`cannot parse item: ${it.slice(0, 80)}`);
  }

  addImplicitIndexes(t) {
    for (const [name, fk] of Object.entries(t.fks)) {
      if (!covered(t, fk.cols)) t.indexes[name] = { cols: [...fk.cols], unique: false, implicit: true };
    }
  }

  validateFks(t) {
    for (const [name, fk] of Object.entries(t.fks)) {
      const rt = fk.refTable === t.name ? t : this.tables[fk.refTable];
      if (!rt) this.error(`FK ${name}: missing table ${fk.refTable}`);
      fk.cols.forEach((c, i) => {
        const col = t.cols[colIdx(t, c)];
        const rc = rt.cols[colIdx(rt, fk.refCols[i])];
        if (!col) this.error(`FK ${name}: missing column ${t.name}.${c}`);
        if (!rc) this.error(`FK ${name}: missing ref column ${rt.name}.${fk.refCols[i]}`);
        if (col.type.replace(/^INTEGER/, 'INT') !== rc.type.replace(/^INTEGER/, 'INT')) this.error(`FK ${name}: type mismatch ${t.name}.${c} ${col.type} vs ${rt.name}.${rc.name} ${rc.type}`);
        if (fk.onDelete === 'SET NULL' && !col.nullable) this.error(`FK ${name}: SET NULL on NOT NULL ${c}`);
      });
      if (!covered(rt, fk.refCols)) this.error(`FK ${name}: referenced columns ${rt.name}(${fk.refCols}) not indexed`);
      if (!covered(t, fk.cols)) this.error(`FK ${name}: no index on ${t.name}(${fk.cols})`);
      if (/CASCADE|SET NULL/.test(fk.onDelete)) {
        for (const [ck, expr] of Object.entries(t.checks)) for (const c of fk.cols) if (new RegExp(`\\b${c}\\b`).test(expr)) this.error(`MySQL 3823: CHECK ${ck} uses FK-action column ${c}`);
      }
    }
  }

  // ---- SQLite DDL
  sqliteCreate(t, name, temp = false) {
    const parts = [];
    const auto = t.cols.find((c) => c.autoInc);
    for (const c of t.cols) {
      if (auto && c === auto && t.pk.length === 1 && t.pk[0] === c.name) { parts.push(`"${c.name}" INTEGER PRIMARY KEY AUTOINCREMENT`); continue; }
      let d = stripComment(c.raw).replace(/ON UPDATE CURRENT_TIMESTAMP/gi, '').replace(/\s+(AFTER\s+\w+|FIRST)\s*$/i, '').replace(/AUTO_INCREMENT/i, '');
      d = d.replace(/ENUM\(([^)]*)\)/i, (_, v) => `TEXT CHECK ("${c.name}" IN (${v}))`);
      parts.push(`"${c.name}" ${d}`);
    }
    if (!(auto && t.pk.length === 1) && t.pk.length) parts.push(`PRIMARY KEY (${t.pk.join(', ')})`);
    for (const [n, ix] of Object.entries(t.indexes)) if (ix.unique && n !== 'PRIMARY') parts.push(`CONSTRAINT ${n} UNIQUE (${ix.cols.join(', ')})`);
    for (const [n, fk] of Object.entries(t.fks)) parts.push(`CONSTRAINT ${n} FOREIGN KEY (${fk.cols.join(', ')}) REFERENCES ${fk.refTable} (${fk.refCols.join(', ')})${fk.onDelete === 'RESTRICT' ? '' : ` ON DELETE ${fk.onDelete}`}`);
    for (const [n, e] of Object.entries(t.checks)) parts.push(`CONSTRAINT ${n} CHECK (${e})`);
    return `CREATE ${temp ? 'TEMP ' : ''}TABLE ${name} (\n  ${parts.join(',\n  ')}\n)`;
  }

  rebuild(t, mapping) {
    const tmp = `__rb_${t.name}`;
    this.db.exec('PRAGMA foreign_keys = OFF');
    try {
      this.db.exec(this.sqliteCreate(t, tmp));
      const pairs = Object.entries(mapping).filter(([, o]) => o);
      if (pairs.length) this.db.exec(`INSERT INTO ${tmp} (${pairs.map(([n]) => `"${n}"`).join(', ')}) SELECT ${pairs.map(([, o]) => `"${o}"`).join(', ')} FROM ${t.name}`);
      this.db.exec(`DROP TABLE ${t.name}`);
      this.db.exec(`ALTER TABLE ${tmp} RENAME TO ${t.name}`);
    } finally {
      this.db.exec('PRAGMA foreign_keys = ON');
    }
  }

  fkCheck(table) {
    const v = this.db.prepare(table ? `PRAGMA foreign_key_check(${table})` : 'PRAGMA foreign_key_check').all();
    if (v.length) this.error(`FK violation: ${JSON.stringify(v.slice(0, 3))}`);
  }

  // ---- DML translate
  translate(s) {
    s = s.replace(/\bNOW\(\)/g, "datetime('now')").replace(/\bCURDATE\(\)/g, "date('now')");
    const re = /DATE_(ADD|SUB)\(((?:datetime|date)\('now'(?:,'[^']*')*\)), INTERVAL (\d+) (DAY|HOUR|YEAR)\)/;
    let m;
    while ((m = s.match(re))) {
      const unit = { DAY: 'days', HOUR: 'hours', YEAR: 'years' }[m[4]];
      s = s.replace(m[0], m[2].replace(/\)$/, `,'${m[1] === 'ADD' ? '+' : '-'}${m[3]} ${unit}')`));
    }
    if (/DATE_(ADD|SUB)/.test(s)) this.error('untranslated date fn');
    s = s.replace(/CAST\(([^()]*) AS UNSIGNED\)/gi, 'CAST($1 AS INTEGER)');
    s = s.replace(/\bLEFT\s*\(/gi, 'mysql_left(');
    s = s.replace(/\s+FROM DUAL\b/gi, '');
    return s;
  }

  // ---- statement dispatcher
  run(stmt) {
    this.stmtCount += 1;
    let m;
    if (/^SET\s/i.test(stmt)) return;
    if ((m = stmt.match(/^DROP\s+VIEW\s+(IF\s+EXISTS\s+)?(\w+)$/i))) { this.db.exec(stmt); delete this.views[m[2]]; return; }
    if ((m = stmt.match(/^CREATE\s+VIEW\s+(\w+)\s+AS\s+([\s\S]+)$/i))) { this.db.exec(stmt); this.views[m[1]] = m[2].replace(/\s+/g, ' ').trim(); return; }
    if ((m = stmt.match(/^DROP\s+TEMPORARY\s+TABLE\s+(IF\s+EXISTS\s+)?(\w+)$/i))) { this.db.exec(`DROP TABLE IF EXISTS temp.${m[2]}`); delete this.temp[m[2]]; return; }
    if ((m = stmt.match(/^DROP\s+TABLE\s+(IF\s+EXISTS\s+)?(\w+)$/i))) {
      const name = m[2];
      if (!this.tables[name]) { if (m[1]) return; this.error(`DROP TABLE missing ${name}`); }
      for (const t of Object.values(this.tables)) {
        if (t.name === name) continue;
        for (const [fn, fk] of Object.entries(t.fks)) if (fk.refTable === name) this.error(`MySQL 3730: cannot drop ${name}, referenced by ${t.name}.${fn}`);
      }
      this.db.exec('PRAGMA foreign_keys = OFF'); this.db.exec(`DROP TABLE ${name}`); this.db.exec('PRAGMA foreign_keys = ON');
      delete this.tables[name]; return;
    }
    if (/^CREATE\s+(TEMPORARY\s+)?TABLE/i.test(stmt)) {
      const { t, temp, ifNotExists, asSelect } = this.parseCreate(stmt);
      if (temp) { this.db.exec(this.sqliteCreate(t, t.name, true)); this.temp[t.name] = t; return; }
      if (this.tables[t.name]) { if (ifNotExists) return; this.error(`table exists ${t.name}`); }
      if (asSelect) { this.db.exec(`CREATE TABLE ${t.name} AS ${this.translate(asSelect)}`); this.tables[t.name] = t; return; }
      for (const fk of Object.values(t.fks)) if (fk.refTable !== t.name && !this.tables[fk.refTable]) this.error(`FK to not-yet-created table ${fk.refTable}`);
      this.validateFks(t);
      this.db.exec(this.sqliteCreate(t, t.name));
      this.tables[t.name] = t; return;
    }
    if ((m = stmt.match(/^RENAME\s+TABLE\s+(\w+)\s+TO\s+(\w+)$/i))) {
      const [, a, b] = m;
      if (!this.tables[a] || this.tables[b]) this.error(`bad rename ${a}->${b}`);
      const t = this.tables[a]; t.name = b; delete this.tables[a]; this.tables[b] = t;
      for (const o of Object.values(this.tables)) for (const fk of Object.values(o.fks)) if (fk.refTable === a) fk.refTable = b;
      this.db.exec(`ALTER TABLE ${a} RENAME TO ${b}`); return;
    }
    if ((m = stmt.match(/^ALTER\s+TABLE\s+(\w+)\s+([\s\S]+)$/i))) return this.alter(m[1], m[2]);
    if (/^(INSERT|UPDATE|DELETE|SELECT)\b/i.test(stmt)) { this.db.exec(this.translate(stmt)); return; }
    this.error(`unhandled statement: ${stmt.slice(0, 80)}`);
  }

  alter(name, specText) {
    const t = this.tables[name];
    if (!t) this.error(`ALTER missing table ${name}`);
    const before = clone(t);
    const mapping = Object.fromEntries(t.cols.map((c) => [c.name, c.name]));
    let addedFk = false;
    const place = (col, after) => {
      if (after === undefined) t.cols.push(col);
      else if (after === null) t.cols.unshift(col);
      else { const i = colIdx(t, after); if (i < 0) this.error(`AFTER unknown ${after}`); t.cols.splice(i + 1, 0, col); }
    };
    const afterOf = (def) => { const a = def.match(/\s+AFTER\s+(\w+)\s*$/i); if (a) return a[1]; if (/\s+FIRST\s*$/i.test(def)) return null; return undefined; };
    for (const spec of splitTop(specText)) {
      let m;
      if ((m = spec.match(/^ADD\s+COLUMN\s+(\w+)\s+([\s\S]+)$/i))) {
        if (colIdx(t, m[1]) >= 0) this.error(`ADD COLUMN exists ${name}.${m[1]}`);
        const def = m[2]; place(makeCol(m[1], def.replace(/\s+(AFTER\s+\w+|FIRST)\s*$/i, '')), afterOf(def)); mapping[m[1]] = null; continue;
      }
      if ((m = spec.match(/^CHANGE\s+COLUMN\s+(\w+)\s+(\w+)\s+([\s\S]+)$/i))) {
        const i = colIdx(t, m[1]); if (i < 0) this.error(`CHANGE unknown ${name}.${m[1]}`);
        if (m[1] !== m[2] && colIdx(t, m[2]) >= 0) this.error(`CHANGE target exists ${m[2]}`);
        for (const fk of Object.values(t.fks)) if (fk.cols.includes(m[1]) && m[1] !== m[2]) this.error(`renaming FK column ${m[1]} while FK present (drop FK first for MariaDB compatibility)`);
        const def = m[3];
        const oldType = t.cols[i].type;
        t.cols[i] = makeCol(m[2], def.replace(/\s+(AFTER\s+\w+|FIRST)\s*$/i, ''));
        if (t.cols[i].type !== oldType) this.error(`CHANGE altered type of ${m[1]}`);
        for (const ix of Object.values(t.indexes)) ix.cols = ix.cols.map((c) => (c === m[1] ? m[2] : c));
        t.pk = t.pk.map((c) => (c === m[1] ? m[2] : c));
        mapping[m[2]] = mapping[m[1]]; if (m[1] !== m[2]) delete mapping[m[1]];
        continue;
      }
      if ((m = spec.match(/^MODIFY\s+COLUMN\s+(\w+)\s+([\s\S]+)$/i))) {
        const i = colIdx(t, m[1]); if (i < 0) this.error(`MODIFY unknown ${name}.${m[1]}`);
        t.cols[i] = makeCol(m[1], m[2].replace(/\s+(AFTER\s+\w+|FIRST)\s*$/i, '')); continue;
      }
      if ((m = spec.match(/^DROP\s+COLUMN\s+(\w+)$/i))) {
        const i = colIdx(t, m[1]); if (i < 0) this.error(`DROP COLUMN unknown ${name}.${m[1]}`);
        for (const [fn, fk] of Object.entries(t.fks)) if (fk.cols.includes(m[1])) this.error(`MySQL 1828: DROP COLUMN ${m[1]} used by FK ${fn}`);
        for (const o of Object.values(this.tables)) for (const [fn, fk] of Object.entries(o.fks)) if (fk.refTable === name && fk.refCols.includes(m[1])) this.error(`DROP COLUMN ${m[1]} referenced by ${o.name}.${fn}`);
        for (const [ck, e] of Object.entries(t.checks)) if (new RegExp(`\\b${m[1]}\\b`).test(e)) this.error(`DROP COLUMN ${m[1]} used by CHECK ${ck}`);
        t.cols.splice(i, 1);
        for (const [n, ix] of Object.entries(t.indexes)) { ix.cols = ix.cols.filter((c) => c !== m[1]); if (!ix.cols.length) delete t.indexes[n]; }
        delete mapping[m[1]]; continue;
      }
      if ((m = spec.match(/^ADD\s+(UNIQUE\s+)?(?:KEY|INDEX)\s+(\w+)\s*\(([^)]+)\)/i))) {
        if (t.indexes[m[2]]) this.error(`ADD KEY duplicate ${name}.${m[2]}`);
        for (const c of cols(m[3])) if (colIdx(t, c) < 0) this.error(`index on unknown column ${c}`);
        t.indexes[m[2]] = { cols: cols(m[3]), unique: !!m[1] }; continue;
      }
      if ((m = spec.match(/^DROP\s+INDEX\s+(\w+)$/i))) {
        if (!t.indexes[m[1]]) this.error(`DROP INDEX unknown ${name}.${m[1]}`);
        delete t.indexes[m[1]]; continue;
      }
      if ((m = spec.match(/^ADD\s+CONSTRAINT\s+(\w+)\s+FOREIGN KEY\s*\(([^)]+)\)\s*REFERENCES\s+(\w+)\s*\(([^)]+)\)(.*)$/is))) {
        if (t.fks[m[1]]) this.error(`FK exists ${m[1]}`);
        for (const o of Object.values(this.tables)) if (o.fks[m[1]]) this.error(`FK name ${m[1]} already used in ${o.name}`);
        t.fks[m[1]] = { cols: cols(m[2]), refTable: m[3], refCols: cols(m[4]), onDelete: parseAction(m[5]) };
        if (!covered(t, t.fks[m[1]].cols)) t.indexes[m[1]] = { cols: cols(m[2]), unique: false, implicit: true };
        addedFk = true; continue;
      }
      if ((m = spec.match(/^DROP\s+FOREIGN\s+KEY\s+(\w+)$/i))) {
        if (!t.fks[m[1]]) this.error(`DROP FK unknown ${name}.${m[1]}`);
        delete t.fks[m[1]]; continue; // InnoDB keeps the index
      }
      if ((m = spec.match(/^ADD\s+CONSTRAINT\s+(\w+)\s+CHECK\s*\(([\s\S]*)\)$/i))) { t.checks[m[1]] = m[2].replace(/\s+/g, ' ').trim(); continue; }
      this.error(`unhandled ALTER spec: ${spec.slice(0, 80)}`);
    }
    // InnoDB: after the statement every FK must still have a covering index (MySQL error 1553)
    for (const [fn, fk] of Object.entries(t.fks)) if (!covered(t, fk.cols)) this.error(`MySQL 1553: index needed by FK ${fn} was dropped`);
    for (const o of Object.values(this.tables)) for (const [fn, fk] of Object.entries(o.fks)) if (fk.refTable === name && !covered(t, fk.refCols)) this.error(`referenced index for ${o.name}.${fn} dropped`);
    try { this.validateFks(t); } catch (e) { Object.assign(t, before); throw e; }
    this.rebuild(t, mapping);
    if (addedFk) this.fkCheck(name); // MySQL validates existing rows when adding FK
  }

  runFile(file) {
    const content = read(file);
    const d = parseDirectives(content);
    for (const r of d.requireTables) if (!this.tables[r]) this.error(`precondition: missing table ${r}`);
    for (const f of d.forbidTables) if (this.tables[f]) this.error(`precondition: table ${f} must not exist`);
    for (const st of splitStatements(content)) {
      try { this.run(st); } catch (e) { e.message = `${path.basename(file)}: ${e.message}\n   >> ${st.slice(0, 160).replace(/\s+/g, ' ')}`; throw e; }
    }
  }

  q(sql, ...p) { return this.db.prepare(sql).all(...p); }
  one(sql, ...p) { return this.db.prepare(sql).get(...p); }
  changes(sql, ...p) { return this.db.prepare(sql).run(...p).changes; }

  dump(exclude = /^(_bak|_mig|__|schema_migrations)/) {
    const out = {};
    for (const name of Object.keys(this.tables).sort()) {
      if (exclude.test(name)) continue;
      const t = this.tables[name];
      const keep = t.cols.map((c) => c.name).filter((c) => c !== 'updated_at');
      out[name] = this.q(`SELECT ${keep.map((c) => `"${c}"`).join(', ')} FROM ${name} ORDER BY ${t.pk.length ? t.pk.join(', ') : 'rowid'}`);
    }
    return out;
  }
}

module.exports = { Engine, read };
