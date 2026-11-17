'use strict';

/**
 * tests/unit/constants-schema.test.js
 * ตรวจว่า ENUM ใน database/schema.sql ตรงกับค่าคงที่ใน server/config/constants.js
 * (ป้องกันกรณีแก้ฝั่งใดฝั่งหนึ่งแล้วลืมอีกฝั่ง)
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../../server/config/constants');

const schema = fs.readFileSync(path.join(__dirname, '../../database/schema.sql'), 'utf8');

function enumOf(table, column) {
  const body = schema.match(new RegExp(`CREATE TABLE ${table} \\(([\\s\\S]*?)\\n\\) ENGINE`))[1];
  const m = body.match(new RegExp(`\\n\\s*${column}\\s+ENUM\\(([^)]*)\\)`));
  assert.ok(m, `ENUM ${table}.${column} not found`);
  return m[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''));
}

const cases = [
  ['users', 'role', Object.values(C.ROLES)],
  ['users', 'status', Object.values(C.USER_STATUS)],
  ['products', 'status', Object.values(C.PRODUCT_STATUS)],
  ['products', 'gender', C.PRODUCT_GENDER],
  ['product_colors', 'color_family', C.COLOR_FAMILIES],
  ['orders', 'status', Object.values(C.ORDER_STATUS)],
  ['orders', 'payment_status', Object.values(C.PAYMENT_STATUS)],
  ['payments', 'method', C.PAYMENT_METHODS],
  ['payments', 'status', C.PAYMENT_RECORD_STATUS],
  ['bookings', 'status', Object.values(C.BOOKING_STATUS)],
  ['inventory_movements', 'movement_type', C.INVENTORY_MOVEMENT_TYPES],
  ['point_transactions', 'type', C.POINT_TRANSACTION_TYPES],
  ['reward_redemptions', 'status', C.REDEMPTION_STATUS],
  ['contacts', 'status', C.CONTACT_STATUS],
  ['contacts', 'topic', C.CONTACT_TOPICS],
  ['promotions', 'discount_type', C.DISCOUNT_TYPES],
  ['media_files', 'context', C.MEDIA_CONTEXTS],
];

for (const [table, column, expected] of cases) {
  test(`ENUM ${table}.${column} matches constants`, () => {
    assert.deepEqual([...enumOf(table, column)].sort(), [...expected].sort());
  });
}

test('every ORDER_TRANSITIONS state is a valid order status', () => {
  const statuses = Object.values(C.ORDER_STATUS);
  for (const [from, tos] of Object.entries(C.ORDER_TRANSITIONS)) {
    assert.ok(statuses.includes(from), from);
    for (const to of tos) assert.ok(statuses.includes(to), `${from} -> ${to}`);
  }
  assert.deepEqual(Object.keys(C.ORDER_TRANSITIONS).sort(), [...statuses].sort());
});

test('every BOOKING_TRANSITIONS state is a valid booking status', () => {
  const statuses = Object.values(C.BOOKING_STATUS);
  assert.deepEqual(Object.keys(C.BOOKING_TRANSITIONS).sort(), [...statuses].sort());
  for (const s of C.BOOKING_ACTIVE_STATUSES) assert.ok(statuses.includes(s));
});

test('EXPECTED_TABLES lists exactly the tables created in schema.sql', () => {
  const created = [...schema.matchAll(/^CREATE TABLE (\w+)/gm)].map((m) => m[1]);
  assert.deepEqual([...C.EXPECTED_TABLES].sort(), created.sort());
});

test('EXPECTED_VIEWS lists exactly the views created in schema.sql', () => {
  const created = [...schema.matchAll(/^CREATE VIEW (\w+)/gm)].map((m) => m[1]);
  assert.deepEqual([...C.EXPECTED_VIEWS].sort(), created.sort());
});

test('REQUIRED_SCHEMA_VERSION has a migration file', () => {
  const files = fs.readdirSync(path.join(__dirname, '../../database/migrations'));
  assert.ok(files.some((f) => f.startsWith(`${C.REQUIRED_SCHEMA_VERSION}_`) && f.endsWith('.up.sql')));
});

test('every migration has a matching .down.sql (rollback)', () => {
  const files = fs.readdirSync(path.join(__dirname, '../../database/migrations'));
  for (const up of files.filter((f) => f.endsWith('.up.sql'))) {
    assert.ok(files.includes(up.replace('.up.sql', '.down.sql')), `missing rollback for ${up}`);
  }
});
