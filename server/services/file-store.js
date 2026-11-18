'use strict';

/**
 * server/services/file-store.js — ที่เก็บไฟล์อัปโหลด (รูป · สลิป · เพลง Intro)
 * ---------------------------------------------------------------------------
 * STORAGE_DRIVER
 *   local (ค่าเริ่มต้นบนเครื่อง/XAMPP) — uploads/ (สาธารณะ) + storage/private/ (สลิป) เหมือนเดิม
 *   blob  (ค่าเริ่มต้นเมื่อรันบน Vercel) — Vercel Blob store แบบ private ร้านเดียว ใช้ BLOB_READ_WRITE_TOKEN
 *          ไฟล์ถูกเก็บเป็น <visibility>/<path> เช่น public/product/2026/11/x.webp · private/payment_slip/…
 *          เว็บเป็นคนส่งไฟล์ต่อให้เบราว์เซอร์เอง (/uploads/* = เฉพาะ public/, สลิปผ่าน route ผู้ดูแลเท่านั้น)
 *          → URL ในฐานข้อมูล/หน้าเว็บเหมือนเดิมทุกอย่าง (/uploads/<path>) และสลิปยังเป็นส่วนตัว
 *
 * API (ทุก driver)
 *   write(rel, buffer, { visibility, contentType })   เขียนไฟล์ใหม่ (ชื่อซ้ำ = error — ชื่อไฟล์สุ่มจาก upload.js)
 *   remove(rel, visibility) → boolean                 ลบ (ไม่มีไฟล์ = false ไม่ error)
 *   open(rel, visibility, { range }) → null | { stream, contentType, size, status, headers }
 * rel ต้องเป็น path สัมพัทธ์ที่ปลอดภัย (ห้าม .. / ขึ้นต้นด้วย / / backslash) — ตรวจในทุก driver
 */

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { Readable } = require('node:stream');

const VISIBILITIES = new Set(['public', 'private']);
const SAFE_REL = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_.-]+)*$/;

class FileStoreError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

/** ตรวจ path สัมพัทธ์ + visibility — กัน path traversal และการเข้าถึงข้ามชั้น public/private */
function checkRel(rel, visibility) {
  if (!VISIBILITIES.has(visibility)) throw new FileStoreError(`visibility ไม่ถูกต้อง: ${visibility}`, 'INVALID_VISIBILITY');
  const s = String(rel || '');
  if (!SAFE_REL.test(s) || s.split('/').some((p) => p === '.' || p === '..')) {
    throw new FileStoreError('ตำแหน่งไฟล์ไม่ถูกต้อง', 'INVALID_FILE_PATH');
  }
  return s;
}

const MIME_BY_EXT = Object.freeze({
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
});
const mimeOf = (rel) => MIME_BY_EXT[path.extname(rel).toLowerCase()] || 'application/octet-stream';

// ---------------------------------------------------------------- local (ดิสก์)
function createLocalStore({ publicDir, privateDir }) {
  const baseOf = (v) => (v === 'private' ? privateDir : publicDir);
  const abs = (rel, v) => {
    const base = baseOf(v);
    const p = path.resolve(base, checkRel(rel, v));
    if (!p.startsWith(base + path.sep)) throw new FileStoreError('ตำแหน่งไฟล์ไม่ถูกต้อง', 'INVALID_FILE_PATH');
    return p;
  };
  return {
    driver: 'local',
    async write(rel, buffer, { visibility = 'public' } = {}) {
      const p = abs(rel, visibility);
      await fsp.mkdir(path.dirname(p), { recursive: true });
      await fsp.writeFile(p, buffer, { flag: 'wx' });
    },
    async remove(rel, visibility = 'public') {
      try { await fsp.unlink(abs(rel, visibility)); return true; } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
      }
    },
    async open(rel, visibility = 'public') {
      const p = abs(rel, visibility);
      let st;
      try { st = await fsp.stat(p); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
      if (!st.isFile()) return null;
      return { stream: fs.createReadStream(p), contentType: mimeOf(rel), size: st.size, status: 200, headers: {} };
    },
    /** path จริงบนดิสก์ (ใช้กับ express.static / ตัวช่วยเดิม) */
    absolutePath: abs,
  };
}

// ---------------------------------------------------------------- Vercel Blob (store แบบ private)
/**
 * @param {{ token: string, sdk?: object, cacheSeconds?: number }} opts  sdk = require('@vercel/blob') (ฉีดได้ใน unit test)
 */
function createBlobStore({ token, sdk = null, cacheSeconds = 60 * 60 * 24 * 30 }) {
  if (!token) throw new FileStoreError('ใช้ STORAGE_DRIVER=blob ต้องตั้ง BLOB_READ_WRITE_TOKEN (Vercel → Storage → Blob → .env.local)', 'BLOB_TOKEN_MISSING');
  const blob = () => sdk || require('@vercel/blob');
  const key = (rel, v) => `${v}/${checkRel(rel, v)}`;
  return {
    driver: 'blob',
    async write(rel, buffer, { visibility = 'public', contentType } = {}) {
      await blob().put(key(rel, visibility), buffer, {
        access: 'private', token, contentType: contentType || mimeOf(rel),
        addRandomSuffix: false, allowOverwrite: false, cacheControlMaxAge: cacheSeconds,
      });
    },
    async remove(rel, visibility = 'public') {
      await blob().del(key(rel, visibility), { token }); // ไม่มีไฟล์ = ไม่ error (ตามเอกสาร SDK)
      return true;
    },
    async open(rel, visibility = 'public', { range } = {}) {
      const r = await blob().get(key(rel, visibility), { access: 'private', token, ...(range ? { headers: { range } } : {}) });
      if (!r || !r.stream || (r.statusCode !== 200 && r.statusCode !== 206)) return null;
      const h = r.headers && typeof r.headers.get === 'function' ? r.headers : new Map();
      const pick = (n) => (h.get(n) === null || h.get(n) === undefined ? undefined : h.get(n));
      // SDK จริง (2.9) คืน statusCode 200 แม้ได้ข้อมูลบางช่วง — ดู content-range แทน (ทดสอบกับ Blob store จริง 19 พ.ย. 2026)
      const partial = Boolean(range && pick('content-range'));
      return {
        stream: Readable.fromWeb(r.stream),
        contentType: (r.blob && r.blob.contentType) || mimeOf(rel),
        size: r.blob && r.blob.size !== null ? r.blob.size : undefined,
        status: partial ? 206 : 200,
        headers: { 'content-range': pick('content-range'), 'accept-ranges': pick('accept-ranges'), 'content-length': pick('content-length') },
      };
    },
  };
}

/** เลือก driver จาก config.upload (STORAGE_DRIVER / BLOB_READ_WRITE_TOKEN) — สร้างครั้งเดียวต่อ process */
let shared = null;
function getFileStore(config = require('../config/env')) {
  if (shared) return shared;
  const u = config.upload;
  shared = u.storage === 'blob'
    ? createBlobStore({ token: u.blobToken })
    : createLocalStore({ publicDir: u.publicDir, privateDir: u.privateDir });
  return shared;
}

module.exports = { createLocalStore, createBlobStore, getFileStore, checkRel, mimeOf, FileStoreError };
