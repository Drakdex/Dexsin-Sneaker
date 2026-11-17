'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { v, validateObject } = require('../../server/utils/validator');

test('strips fields not declared in schema (mass-assignment protection)', () => {
  const { value, errors } = validateObject({ email: v.email().required() }, { email: 'A@B.CO', role: 'admin' });
  assert.equal(errors, null);
  assert.deepEqual(value, { email: 'a@b.co' });
});

test('required + Thai error messages with labels', () => {
  const { errors } = validateObject({ email: v.email().label('อีเมล').required() }, {});
  assert.deepEqual(errors, [{ field: 'email', message: 'กรุณากรอกอีเมล' }]);
});

test('rejects arrays/objects passed as strings (type confusion)', () => {
  const { errors } = validateObject({ q: v.string() }, { q: ['x', 'y'] });
  assert.equal(errors[0].field, 'q');
});

test('coerces ints, numbers, booleans from query strings', () => {
  const schema = { page: v.int().min(1).default(1), price: v.money(), inStock: v.boolean() };
  assert.deepEqual(validateObject(schema, { page: '3', price: '1999.50', inStock: 'true' }).value, { page: 3, price: 1999.5, inStock: true });
  assert.deepEqual(validateObject(schema, {}).value, { page: 1 });
  assert.ok(validateObject(schema, { price: '10.555' }).errors);
  assert.ok(validateObject(schema, { page: '0' }).errors);
  assert.ok(validateObject(schema, { page: '1.5' }).errors);
});

test('string length counts Thai code points and strips control chars', () => {
  // "สวัสดี" = 6 code points (สระ ั และ ี นับแยก) — ตรงกับการนับ VARCHAR(n) ของ MySQL utf8mb4
  const r = validateObject({ name: v.string().max(6) }, { name: ' สวัสดี\u0000 ' });
  assert.equal(r.errors, null);
  assert.equal(r.value.name, 'สวัสดี');
  assert.ok(validateObject({ name: v.string().max(5) }, { name: 'สวัสดี' }).errors);
});

test('dates must be real calendar dates; times are normalised', () => {
  const s = { d: v.date(), t: v.time(), dt: v.datetime() };
  assert.ok(validateObject(s, { d: '2026-02-30' }).errors);
  assert.deepEqual(validateObject(s, { d: '2028-02-29', t: '9:00'.padStart(5, '0'), dt: '2026-11-15T14:30' }).value,
    { d: '2028-02-29', t: '09:00:00', dt: '2026-11-15 14:30:00' });
});

test('enum, phone, slug, hexColor, internalPath', () => {
  const s = {
    status: v.enum(['a', 'b']), phone: v.string().phoneTH(), slug: v.string().slug(),
    color: v.string().hexColor(), link: v.string().internalPath(),
  };
  assert.deepEqual(validateObject(s, { status: 'a', phone: '081-234-5678', slug: 'Air-Max', color: '#a855f7', link: '/shop?brand=nike' }).value,
    { status: 'a', phone: '0812345678', slug: 'air-max', color: '#A855F7', link: '/shop?brand=nike' });
  for (const bad of [{ status: 'c' }, { phone: '12345' }, { slug: 'a b' }, { color: 'purple' }, { link: '//evil.com' }, { link: 'javascript:alert(1)' }]) {
    assert.ok(validateObject(s, bad).errors, JSON.stringify(bad));
  }
});

test('arrays with csv parsing and item validation', () => {
  const s = { sizes: v.array(v.id(), { csv: true }).max(5) };
  assert.deepEqual(validateObject(s, { sizes: '1,2, 3' }).value, { sizes: [1, 2, 3] });
  assert.ok(validateObject(s, { sizes: '1,x' }).errors);
  assert.ok(validateObject(s, { sizes: '1,2,3,4,5,6' }).errors);
});
