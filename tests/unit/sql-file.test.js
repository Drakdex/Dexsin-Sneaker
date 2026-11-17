'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { splitStatements, parseDirectives, readSqlFile } = require('../../scripts/lib/sql-file');

test('splits on semicolons outside strings only', () => {
  const sql = "INSERT INTO t VALUES ('a;b'); SELECT 1;\nSELECT 'it''s; fine';";
  assert.deepEqual(splitStatements(sql), ["INSERT INTO t VALUES ('a;b')", 'SELECT 1', "SELECT 'it''s; fine'"]);
});

test('removes -- and # comments but keeps them inside strings', () => {
  const sql = "-- header;\nSELECT '#FFFFFF', '-- not a comment'; # trailing;\n";
  assert.deepEqual(splitStatements(sql), ["SELECT '#FFFFFF', '-- not a comment'"]);
});

test('parses @require-table / @forbid-table directives', () => {
  const d = parseDirectives('-- @require-table a\n-- @forbid-table  b\n-- @require-table c\n');
  assert.deepEqual(d, { requireTables: ['a', 'c'], forbidTables: ['b'] });
});

test('every project .sql file splits cleanly', () => {
  const dir = path.join(__dirname, '../../database');
  const files = [
    ...['schema.sql', 'seed.sql', 'demo.sql'].map((f) => path.join(dir, f)),
    ...fs.readdirSync(path.join(dir, 'migrations')).map((f) => path.join(dir, 'migrations', f)),
  ];
  for (const file of files) {
    const { statements, checksum } = readSqlFile(file);
    assert.ok(statements.length > 0, file);
    assert.match(checksum, /^[0-9a-f]{64}$/);
    for (const st of statements) {
      assert.ok(!st.startsWith('--'), `${path.basename(file)}: comment left in statement`);
      assert.match(st, /^(SET|DROP|CREATE|ALTER|RENAME|INSERT|UPDATE|DELETE|SELECT)\b/i, `${path.basename(file)}: ${st.slice(0, 40)}`);
    }
  }
});
