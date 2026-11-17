'use strict';

/**
 * scripts/lib/sql-file.js
 * ---------------------------------------------------------------------------
 * อ่านไฟล์ .sql แล้วแยกเป็นคำสั่งทีละคำสั่ง (รองรับ string ที่มี ; และ '' escape)
 * ใช้ร่วมกันโดย db-init.js, migrate.js และชุดทดสอบ schema
 *
 * เหตุผลที่ไม่ใช้ multipleStatements: true
 *   - รู้ได้ทันทีว่าคำสั่งที่เท่าไรล้มเหลว
 *   - connection ของแอปปิด multipleStatements ไว้เสมอ (ป้องกัน stacked SQL injection)
 *
 * Directive ในคอมเมนต์ (ใช้ใน migration):
 *   -- @require-table <name>   ต้องมีตารางนี้ก่อนรัน
 *   -- @forbid-table  <name>   ต้องไม่มีตารางนี้ก่อนรัน
 */

const fs = require('node:fs');
const crypto = require('node:crypto');

/** ลบคอมเมนต์ -- ... และ # ... ที่อยู่นอก string */
function stripComments(sql) {
  let out = '';
  let inString = false;
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (inString) {
      out += ch;
      if (ch === "'") {
        if (sql[i + 1] === "'") { out += "'"; i += 1; } else inString = false;
      } else if (ch === '\\' && i + 1 < sql.length) {
        out += sql[i + 1]; i += 1;
      }
      continue;
    }
    if (ch === "'") { inString = true; out += ch; continue; }
    if ((ch === '-' && sql[i + 1] === '-' && /\s/.test(sql[i + 2] || ' ')) || ch === '#') {
      while (i < sql.length && sql[i] !== '\n') i += 1;
      out += '\n';
      continue;
    }
    out += ch;
  }
  return out;
}

/** แยกคำสั่งด้วย ; ที่อยู่นอก string */
function splitStatements(sql) {
  const clean = stripComments(sql);
  const statements = [];
  let current = '';
  let inString = false;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inString) {
      current += ch;
      if (ch === "'") {
        if (clean[i + 1] === "'") { current += "'"; i += 1; } else inString = false;
      } else if (ch === '\\' && i + 1 < clean.length) {
        current += clean[i + 1]; i += 1;
      }
      continue;
    }
    if (ch === "'") { inString = true; current += ch; continue; }
    if (ch === ';') {
      if (current.trim()) statements.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) statements.push(current.trim());
  return statements;
}

function parseDirectives(sql) {
  const directives = { requireTables: [], forbidTables: [] };
  for (const match of sql.matchAll(/^--\s*@(require|forbid)-table\s+([A-Za-z0-9_]+)\s*$/gm)) {
    (match[1] === 'require' ? directives.requireTables : directives.forbidTables).push(match[2]);
  }
  return directives;
}

function readSqlFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  return {
    content,
    statements: splitStatements(content),
    directives: parseDirectives(content),
    checksum: crypto.createHash('sha256').update(content).digest('hex'),
  };
}

module.exports = { stripComments, splitStatements, parseDirectives, readSqlFile };
