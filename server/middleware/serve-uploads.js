'use strict';

/**
 * server/middleware/serve-uploads.js — ส่งไฟล์ /uploads/* จากที่เก็บไฟล์ (ใช้เมื่อ STORAGE_DRIVER=blob)
 * ---------------------------------------------------------------------------
 * - เปิดได้เฉพาะชั้น public (สลิปอยู่ชั้น private → ไม่มีทางเปิดผ่าน URL นี้)
 * - path ที่ผิดรูป / traversal → 404 (ไม่บอกรายละเอียด)
 * - ส่งต่อ Range (เพลง Intro — Safari ต้องการ 206 Partial Content) · ETag/Cache-Control ให้ CDN ของ Vercel เก็บไว้ได้
 * บนเครื่อง (STORAGE_DRIVER=local) ใช้ express.static ตามเดิม
 */

const { getFileStore, checkRel } = require('../services/file-store');

function createServeUploads({ headers = {}, maxAgeSeconds = 0, store = null } = {}) {
  return async function serveUploads(req, res, next) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let rel;
    try {
      rel = checkRel(decodeURIComponent(req.path.replace(/^\/+/, '')), 'public');
    } catch {
      return next(); // → 404 page
    }
    try {
      const range = typeof req.headers.range === 'string' && /^bytes=\d*-\d*$/.test(req.headers.range) ? req.headers.range : undefined;
      const file = await (store || getFileStore()).open(rel, 'public', { range });
      if (!file) return next();
      res.status(file.status === 206 ? 206 : 200);
      res.set({
        ...headers,
        'Content-Type': file.contentType,
        'Cache-Control': maxAgeSeconds ? `public, max-age=${maxAgeSeconds}, s-maxage=${maxAgeSeconds}` : 'no-cache',
        'Accept-Ranges': 'bytes',
      });
      for (const [k, v] of Object.entries(file.headers || {})) if (v !== undefined) res.set(k, String(v));
      if (!res.get('Content-Length') && file.status !== 206 && Number.isFinite(file.size)) res.set('Content-Length', String(file.size));
      if (req.method === 'HEAD') { file.stream.destroy(); return res.end(); }
      file.stream.on('error', (error) => (res.headersSent ? res.destroy(error) : next(error)));
      return file.stream.pipe(res);
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = createServeUploads;
