'use strict';

/**
 * tests/unit/intro-music.test.js — เพลง Intro (18 พ.ย. 2026)
 *   ตรวจชนิดไฟล์เสียงจากเนื้อไฟล์ · ผู้ดูแลอัปโหลด/เปลี่ยน/ลบ · ค่าตั้งใหม่ (ไม่มีแถวเดิม) บันทึกเป็นชนิดถูกต้อง
 *   ค่าที่หน้า Intro อ่านได้ (is_public) · logic ฝั่งหน้าเว็บ (path ปลอดภัย, ความดัง, เส้นเฟด)
 * พฤติกรรมเสียงจริง (autoplay ถูกบล็อก, ปุ่มเปิด/ปิด, เฟดตอนออก) ทดสอบในเบราว์เซอร์ — ผลใน docs/ROADMAP.md
 */

require('../helpers');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createSqliteDb } = require('../helpers-sqlite');
const { detectAudioType, detectImageType } = require('../../server/utils/fileType');

const PUBLIC = path.resolve(__dirname, '../../public');
const logic = () => import(pathToFileURL(path.join(PUBLIC, 'assets/js/pages/intro-logic.js')).href);
const ADMIN = { adminId: 1, ip: '127.0.0.1' };
const rejects = (p, status, code) => assert.rejects(p, (e) => { assert.equal(e.statusCode, status, e.message); if (code) assert.equal(e.code, code); return true; });

describe('ตรวจชนิดไฟล์เสียงจากเนื้อไฟล์', () => {
  const pad = (head) => Buffer.concat([Buffer.from(head), Buffer.alloc(32)]);
  test('MP3 (ID3 / frame sync) · M4A · OGG · WAV', () => {
    assert.deepEqual(detectAudioType(pad('ID3\x04\x00')), { mime: 'audio/mpeg', ext: 'mp3' });
    assert.deepEqual(detectAudioType(Buffer.from([0xff, 0xfb, 0x90, 0x64, 0, 0, 0, 0])), { mime: 'audio/mpeg', ext: 'mp3' });
    const m4a = Buffer.alloc(32); m4a.write('ftypM4A ', 4, 'ascii');
    assert.deepEqual(detectAudioType(m4a), { mime: 'audio/mp4', ext: 'm4a' });
    assert.deepEqual(detectAudioType(pad('OggS\x00')), { mime: 'audio/ogg', ext: 'ogg' });
    const wav = Buffer.alloc(32); wav.write('RIFF', 0, 'ascii'); wav.write('WAVE', 8, 'ascii');
    assert.deepEqual(detectAudioType(wav), { mime: 'audio/wav', ext: 'wav' });
  });
  test('ไม่รับไฟล์อื่นที่ปลอมนามสกุล: รูป, HTML, สคริปต์, AAC ดิบ, ไฟล์ว่าง', () => {
    const webp = Buffer.alloc(32); webp.write('RIFF', 0, 'ascii'); webp.write('WEBP', 8, 'ascii');
    assert.equal(detectAudioType(webp), null, 'RIFF แต่ไม่ใช่ WAVE');
    assert.ok(detectImageType(webp), 'ยังเป็นรูปได้ตามเดิม');
    assert.equal(detectAudioType(pad('<html><script>')), null);
    assert.equal(detectAudioType(pad('#!/bin/sh')), null);
    assert.equal(detectAudioType(Buffer.from([0xff, 0xf1, 0x50, 0x80, 0, 0])), null, 'ADTS (layer 00)');
    const mp4video = Buffer.alloc(32); mp4video.write('ftypqt  ', 4, 'ascii');
    assert.equal(detectAudioType(mp4video), null, 'QuickTime');
    assert.equal(detectAudioType(Buffer.alloc(2)), null);
    assert.equal(detectAudioType('ID3'), null);
  });
});

describe('ผู้ดูแล: เพลง Intro', () => {
  const { createAudit } = require('../../server/services/admin/audit');
  const { createAdminStoreSettingsService } = require('../../server/services/admin/store-settings.service');
  const { createCatalogService } = require('../../server/services/catalog.service');
  const file = (name) => ({ filePath: `page/2026/11/${name}`, originalName: `เพลง ${name}`, mimeType: 'audio/mpeg', sizeBytes: 3_200_000, checksum: 'x' });

  test('อัปโหลด → เปิดเล่นให้อัตโนมัติ · เปลี่ยน (ลบไฟล์เก่า) → ลบ · บันทึกการทำงาน · หน้า Intro อ่านได้', async () => {
    const { engine, db } = createSqliteDb({ demo: false });
    const removed = [];
    const svc = createAdminStoreSettingsService({ db, audit: createAudit(), removeFile: async (p) => { removed.push(p); } });
    const pub = () => createCatalogService({ query: (sql, p) => db.query(sql, p) }).publicSettings();
    assert.equal((await svc.list()).introMusic, null);
    assert.equal((await pub())['intro.music'], undefined);

    let r = await svc.setIntroMusic(file('a.mp3'), ADMIN);
    assert.deepEqual([r.introMusic.url, r.introMusic.name, r.introMusic.sizeBytes], ['/uploads/page/2026/11/a.mp3', 'เพลง a.mp3', 3_200_000]);
    assert.equal(r.items.find((i) => i.key === 'intro.music_enabled').value, true, 'อัปโหลดครั้งแรก = เปิดเล่น');
    let s = await pub();
    assert.deepEqual([s['intro.music'], s['intro.music_enabled']], ['page/2026/11/a.mp3', true]);

    r = await svc.setIntroMusic(file('b.mp3'), ADMIN);
    assert.equal(r.introMusic.url, '/uploads/page/2026/11/b.mp3');
    assert.deepEqual(removed, ['page/2026/11/a.mp3']);
    assert.equal(r.introMusic.name, 'เพลง b.mp3');
    assert.equal(engine.one("SELECT is_public FROM store_settings WHERE setting_key = 'intro.music_file'").is_public, 0, 'ข้อมูลไฟล์ไม่เปิดเผย');
    assert.equal((await pub())['intro.music_file'], undefined);

    r = await svc.removeIntroMusic(ADMIN);
    assert.equal(r.introMusic, null);
    assert.deepEqual(removed, ['page/2026/11/a.mp3', 'page/2026/11/b.mp3']);
    s = await pub();
    assert.equal(s['intro.music'], null);
    await rejects(svc.removeIntroMusic(ADMIN), 404, 'INTRO_MUSIC_NOT_SET');
    await rejects(svc.setIntroMusic(null, ADMIN), 422);
    const logs = engine.db.prepare("SELECT details FROM admin_activity_logs WHERE action = 'setting.intro_music' ORDER BY id").all().map((x) => JSON.parse(x.details).action);
    assert.deepEqual(logs, ['upload', 'replace', 'remove']);
  });

  test('ค่าตั้งใหม่ที่ยังไม่มีแถว: บันทึกครั้งแรกเป็นชนิด boolean/number จริง (ไม่ใช่ข้อความ) · ช่วงความดัง 5–100', async () => {
    const { db } = createSqliteDb({ demo: false });
    const svc = createAdminStoreSettingsService({ db, audit: createAudit() });
    const before = await svc.list();
    assert.deepEqual(before.items.filter((i) => i.key.startsWith('intro.music')).map((i) => [i.key, i.type, i.value]),
      [['intro.music_enabled', 'boolean', null], ['intro.music_volume', 'number', null]]);
    const r = await svc.update({ values: { 'intro.enabled': true, 'intro.music_enabled': false, 'intro.music_volume': 45 } }, ADMIN);
    const v = Object.fromEntries(r.items.map((i) => [i.key, i.value]));
    assert.deepEqual([v['intro.music_enabled'], v['intro.music_volume']], [false, 45]);
    const s = await createCatalogService({ query: (sql, p) => db.query(sql, p) }).publicSettings();
    assert.deepEqual([s['intro.music_enabled'], s['intro.music_volume']], [false, 45], 'หน้า Intro อ่านได้ (is_public)');
    await rejects(svc.update({ values: { 'intro.music_volume': 0 } }, ADMIN), 422);
    await rejects(svc.update({ values: { 'intro.music_volume': 101 } }, ADMIN), 422);
    await rejects(svc.update({ values: { 'intro.music': 'page/x.mp3' } }, ADMIN), 422); // path ตั้งผ่านการอัปโหลดเท่านั้น
  });
});

describe('หน้า Intro: logic เพลง', () => {
  test('introMusic(): path ต้องเป็นไฟล์ที่ server ตั้งชื่อ · Admin ปิด → ไม่เล่น · ความดังเริ่มต้น 60%', async () => {
    const { introMusic } = await logic();
    assert.deepEqual(introMusic({ 'intro.music': 'page/2026/11/0b1c-9f.mp3' }), { url: '/uploads/page/2026/11/0b1c-9f.mp3', volume: 0.6 });
    assert.deepEqual(introMusic({ 'intro.music': 'page/2026/11/a.m4a', 'intro.music_volume': 45 }), { url: '/uploads/page/2026/11/a.m4a', volume: 0.45 });
    assert.equal(introMusic({ 'intro.music': 'page/a.mp3', 'intro.music_volume': 500 }).volume, 1);
    assert.equal(introMusic({ 'intro.music': 'page/a.mp3', 'intro.music_volume': null }).volume, 0.6);
    assert.equal(introMusic({ 'intro.music': 'page/a.mp3', 'intro.music_enabled': false }), null);
    for (const bad of [null, '', '../etc/passwd.mp3', 'page/../../x.mp3', 'https://evil.example/a.mp3', '//evil/a.mp3', 'page/a.mp3?x', 'page/a.html', 'page/a b.mp3', 42]) {
      assert.equal(introMusic({ 'intro.music': bad }), null, String(bad));
    }
    assert.equal(introMusic(null), null);
  });

  test('เส้นเฟด: เริ่มดังเต็ม → เงียบสนิทที่ปลาย · ค่อย ๆ ลด (ไม่วูบ) · เฟดเข้ากลับด้าน', async () => {
    const { fadeOutLevel, fadeInLevel, LEAVE_MS } = await logic();
    assert.equal(fadeOutLevel(0), 1);
    assert.equal(fadeOutLevel(1), 0);
    assert.equal(fadeOutLevel(2), 0);
    assert.equal(fadeOutLevel(-1), 1);
    const steps = [0, 0.25, 0.5, 0.75, 1].map(fadeOutLevel);
    for (let i = 1; i < steps.length; i += 1) assert.ok(steps[i] < steps[i - 1], 'ลดลงตลอด');
    assert.deepEqual([fadeInLevel(0), fadeInLevel(1)], [0, 1]);
    assert.ok(LEAVE_MS >= 800, 'เวลาเฟดตอนกด ENTER พอให้ได้ยินว่าเบาลง');
  });

  test('index.html: ปุ่มเสียงเป็น <button> จริง ซ่อนไว้จนมีเพลง · intro.js เฟดตอนออก · ไม่มีเสียงในหน้าอื่น', () => {
    const html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
    assert.match(html, /<button class="intro-sound" type="button" data-sound hidden>/);
    assert.match(html, /data-sound-label>เปิดเสียง</);
    const js = fs.readFileSync(path.join(PUBLIC, 'assets/js/pages/intro.js'), 'utf8');
    assert.match(js, /if \(music\) music\.leave\(wait\);[\s\S]*setTimeout\(\(\) => window\.location\.assign\(url\), wait\)/, 'เฟดเท่ากับเวลาม่านก่อนเปลี่ยนหน้า');
    const mod = fs.readFileSync(path.join(PUBLIC, 'assets/js/pages/intro-music.js'), 'utf8');
    assert.match(mod, /NotAllowedError/, 'รองรับ autoplay ถูกบล็อก');
    assert.match(mod, /localStorage', MUTED_KEY/, 'จำการปิดเสียงของผู้ชม');
    for (const f of fs.readdirSync(PUBLIC).filter((x) => x.endsWith('.html') && x !== 'index.html')) {
      assert.doesNotMatch(fs.readFileSync(path.join(PUBLIC, f), 'utf8'), /intro-music|<audio/, `${f}: เพลงเฉพาะหน้า Intro`);
    }
  });
});
