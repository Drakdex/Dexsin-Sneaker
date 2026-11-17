'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const password = require('../../server/utils/password');
const { detectImageType, readImageSize } = require('../../server/utils/fileType');
const { escapeHtml, escapeCsvCell, escapeLike, slugify } = require('../../server/utils/sanitize');

test('scrypt hash verifies correct password only, with unique salts', async () => {
  const a = await password.hashPassword('Sneaker2026');
  const b = await password.hashPassword('Sneaker2026');
  assert.match(a, /^scrypt\$32768\$8\$1\$/);
  assert.notEqual(a, b);
  assert.equal(await password.verifyPassword('Sneaker2026', a), true);
  assert.equal(await password.verifyPassword('sneaker2026', a), false);
  assert.equal(await password.verifyPassword('Sneaker2026', 'garbage'), false);
  assert.equal(password.needsRehash(a), false);
  assert.equal(password.needsRehash('scrypt$1024$8$1$AAAA$BBBB'), true);
});

test('seed account hashes verify against documented passwords', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const seed = fs.readFileSync(path.join(__dirname, '../../database/seed.sql'), 'utf8');
  const hashes = [...seed.matchAll(/'(scrypt\$[^']+)'/g)].map((m) => m[1]);
  assert.equal(hashes.length, 3);
  assert.equal(await password.verifyPassword('Admin@2026', hashes[0]), true);
  assert.equal(await password.verifyPassword('Member@2026', hashes[1]), true);
  assert.equal(await password.verifyPassword('Member@2026', hashes[2]), true);
});

test('password policy', () => {
  assert.ok(password.validatePasswordStrength('short1'));
  assert.ok(password.validatePasswordStrength('onlyletters'));
  assert.equal(password.validatePasswordStrength('Letters123'), null);
});

test('image type is detected from magic bytes, not extension', () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000280000001e0', 'hex');
  assert.deepEqual(detectImageType(png), { mime: 'image/png', ext: 'png' });
  assert.deepEqual(readImageSize(png), { width: 640, height: 480 });
  assert.equal(detectImageType(Buffer.from('<?php echo 1; ?>')), null);
  assert.equal(detectImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
  assert.deepEqual(detectImageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'binary')), { mime: 'image/webp', ext: 'webp' });
});

test('escaping helpers', () => {
  assert.equal(escapeHtml('<img src=x onerror="a">'), '&lt;img src=x onerror=&quot;a&quot;&gt;');
  assert.equal(escapeCsvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(escapeCsvCell('a,b'), '"a,b"');
  assert.equal(escapeLike('50%_off\\'), '50\\%\\_off\\\\');
  assert.equal(slugify("Nike Air Force 1 '07"), 'nike-air-force-1-07');
});
