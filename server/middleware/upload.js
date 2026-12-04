'use strict';

/**
 * server/middleware/upload.js
 * ---------------------------------------------------------------------------
 * อัปโหลดรูปภาพด้วย Multer (ฟังก์ชัน 16: Image Management + สลิปการโอนเงิน)
 *
 * ขั้นตอนความปลอดภัย:
 *   1. จำกัดขนาดไฟล์ (UPLOAD_MAX_MB) และจำนวนไฟล์
 *   2. กรอง MIME เบื้องต้นจาก browser (jpeg/png/webp/gif) — ไม่รับ SVG
 *   3. ตรวจ "magic bytes" ของไฟล์จริง ต้องตรงกับชนิดที่อนุญาต
 *   4. ตั้งชื่อไฟล์ใหม่แบบสุ่ม (ไม่ใช้ชื่อไฟล์จากผู้ใช้ → ป้องกัน path traversal)
 *   5. แยกที่เก็บ: public (uploads/) กับ private (storage/private/ เช่น สลิปโอนเงิน)
 *
 * ใช้งาน:
 *   router.post('/admin/products/:id/images', requireAdmin,
 *     ...uploadImages({ context: 'product', field: 'images', maxFiles: 8 }),
 *     controller.addImages);
 *   → req.uploadedFiles = [{ filePath, mimeType, sizeBytes, width, height, checksum, originalName, ... }]
 *   service ต้องบันทึกลงตาราง media_files และเรียก removeStoredFile() ถ้าบันทึก DB ไม่สำเร็จ
 */

const path = require('node:path');
const crypto = require('node:crypto');
const multer = require('multer');

const config = require('../config/env');
const AppError = require('../utils/AppError');
const { detectImageType, readImageSize, detectAudioType } = require('../utils/fileType');
const { UPLOAD_IMAGE_TYPES, MEDIA_CONTEXTS } = require('../config/constants');
const { getFileStore } = require('../services/file-store'); // ดิสก์ (XAMPP) หรือ Vercel Blob — ตาม STORAGE_DRIVER

/** โฟลเดอร์ย่อยตามชนิด/ปี/เดือน เช่น product/2026/11 (ใช้ / เสมอ — เป็น path ใน DB และ key ของ Blob) */
function subDirFor(context, now = new Date()) {
  return [context, String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, '0')].join('/');
}

const PRIVATE_CONTEXTS = new Set(['payment_slip']);

function baseDirFor(visibility) {
  return visibility === 'private' ? config.upload.privateDir : config.upload.publicDir;
}

/**
 * แปลง path สัมพัทธ์ที่เก็บใน DB เป็น absolute path อย่างปลอดภัย
 * ป้องกัน path traversal (../../etc/passwd)
 */
function resolveStoredPath(filePath, visibility = 'public') {
  const base = baseDirFor(visibility);
  const absolute = path.resolve(base, filePath);
  if (absolute !== base && !absolute.startsWith(base + path.sep)) {
    throw AppError.badRequest('ตำแหน่งไฟล์ไม่ถูกต้อง', undefined, 'INVALID_FILE_PATH');
  }
  return absolute;
}

/** ลบไฟล์ที่อัปโหลด (ดิสก์หรือ Blob) — ไม่มีไฟล์ = false · path ผิดรูป = INVALID_FILE_PATH */
async function removeStoredFile(filePath, visibility = 'public') {
  if (getFileStore().driver === 'local') resolveStoredPath(filePath, visibility); // ตรวจ traversal แบบเดิม (AppError 400)
  try {
    return await getFileStore().remove(filePath, visibility);
  } catch (error) {
    if (error.code === 'INVALID_FILE_PATH') throw AppError.badRequest('ตำแหน่งไฟล์ไม่ถูกต้อง', undefined, 'INVALID_FILE_PATH');
    throw error;
  }
}

/**
 * @param {object} options
 * @param {string} options.context    หนึ่งใน MEDIA_CONTEXTS
 * @param {string} [options.field]    ชื่อช่อง form-data (ค่าเริ่มต้น "image")
 * @param {number} [options.maxFiles] จำนวนไฟล์สูงสุด (1 = single)
 * @param {boolean} [options.required] ต้องมีไฟล์อย่างน้อย 1 ไฟล์
 * @param {string[]} [options.types]  จำกัดชนิดเพิ่ม (เช่น 8.8 รูปหมวดหมู่ = jpeg/png/webp ไม่รับ gif) · ไม่ระบุ = ทุกชนิดใน UPLOAD_IMAGE_TYPES
 * @returns {Function[]} middleware chain
 */
function uploadImages({ context, field = 'image', maxFiles = 1, required = true, types = null }) {
  if (!MEDIA_CONTEXTS.includes(context)) throw new Error(`Unknown media context: ${context}`);
  const allowed = types || Object.keys(UPLOAD_IMAGE_TYPES);
  if (allowed.some((t) => !Object.prototype.hasOwnProperty.call(UPLOAD_IMAGE_TYPES, t))) throw new Error(`Unknown image type in: ${allowed}`);
  const typeNames = allowed.map((t) => UPLOAD_IMAGE_TYPES[t] === 'jpg' ? 'JPG' : UPLOAD_IMAGE_TYPES[t] === 'webp' ? 'WebP' : UPLOAD_IMAGE_TYPES[t].toUpperCase());
  const typeMessage = `รองรับเฉพาะไฟล์ ${typeNames.slice(0, -1).join(', ')}${typeNames.length > 1 ? ' หรือ ' : ''}${typeNames[typeNames.length - 1]}`;
  const visibility = PRIVATE_CONTEXTS.has(context) ? 'private' : 'public';

  const receiver = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: config.upload.maxFileSizeBytes,
      files: maxFiles,
      fields: 20,
      fieldSize: 100 * 1024,
    },
    fileFilter(req, file, cb) {
      if (!allowed.includes(file.mimetype)) {
        return cb(new AppError(415, 'UNSUPPORTED_FILE_TYPE', typeMessage));
      }
      return cb(null, true);
    },
  });

  const receive = maxFiles === 1 ? receiver.single(field) : receiver.array(field, maxFiles);

  async function persist(req, res, next) {
    const incoming = req.file ? [req.file] : (req.files || []);
    if (incoming.length === 0) {
      if (required) return next(AppError.badRequest('กรุณาเลือกไฟล์รูปภาพ', undefined, 'FILE_REQUIRED'));
      req.uploadedFiles = [];
      return next();
    }

    const subDir = subDirFor(context);
    const store = getFileStore();
    const saved = [];

    try {
      for (const file of incoming) {
        const detected = detectImageType(file.buffer);
        if (!detected || detected.mime !== file.mimetype || !allowed.includes(detected.mime)) {
          throw new AppError(415, 'FILE_CONTENT_MISMATCH', `ไฟล์ "${path.basename(file.originalname)}" ไม่ใช่รูปภาพที่ถูกต้อง`);
        }
        const size = readImageSize(file.buffer);
        if (size && (size.width > 8000 || size.height > 8000)) {
          throw new AppError(400, 'IMAGE_TOO_LARGE', 'ขนาดภาพต้องไม่เกิน 8000 x 8000 พิกเซล');
        }
        const relativePath = `${subDir}/${crypto.randomUUID()}.${detected.ext}`;
        await store.write(relativePath, file.buffer, { visibility, contentType: detected.mime });
        saved.push({
          context,
          visibility,
          filePath: relativePath,
          publicUrl: visibility === 'public' ? `/uploads/${relativePath}` : null,
          originalName: path.basename(file.originalname).slice(0, 255),
          mimeType: detected.mime,
          sizeBytes: file.size,
          width: size ? size.width : null,
          height: size ? size.height : null,
          checksum: crypto.createHash('sha256').update(file.buffer).digest('hex'),
        });
      }
      req.uploadedFiles = saved;
      return next();
    } catch (error) {
      await Promise.all(saved.map((f) => removeStoredFile(f.filePath, visibility).catch(() => {})));
      return next(error);
    }
  }

  return [receive, persist];
}

/**
 * อัปโหลดไฟล์เสียง 1 ไฟล์ (เพลง Intro) — ขั้นตอนเดียวกับรูป: จำกัดขนาด (AUDIO_MAX_MB) → ตรวจ magic bytes
 * → ตั้งชื่อสุ่ม → เก็บใน uploads/<context>/ปี/เดือน (สาธารณะ เพราะหน้า Intro ต้องเล่นได้)
 * ไม่เชื่อ MIME จาก browser (Windows ส่ง audio/x-m4a, audio/mp3 ฯลฯ ต่างกันไป) — ใช้ชนิดที่ตรวจจากเนื้อไฟล์
 */
function uploadAudio({ context = 'page', field = 'audio' } = {}) {
  if (!MEDIA_CONTEXTS.includes(context)) throw new Error(`Unknown media context: ${context}`);
  const maxMb = Math.round(config.upload.maxAudioBytes / 1024 / 1024);
  const receiver = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.upload.maxAudioBytes, files: 1, fields: 10, fieldSize: 10 * 1024 },
    fileFilter(req, file, cb) {
      if (!/^audio\//.test(file.mimetype) && file.mimetype !== 'application/octet-stream' && file.mimetype !== 'video/mp4') {
        return cb(new AppError(415, 'UNSUPPORTED_FILE_TYPE', 'รองรับเฉพาะไฟล์เพลง MP3, M4A, OGG หรือ WAV'));
      }
      return cb(null, true);
    },
  }).single(field);

  function receive(req, res, next) {
    receiver(req, res, (err) => {
      if (err && err.name === 'MulterError' && err.code === 'LIMIT_FILE_SIZE') {
        return next(new AppError(413, 'FILE_TOO_LARGE', `ไฟล์เพลงต้องมีขนาดไม่เกิน ${maxMb} MB`));
      }
      return next(err);
    });
  }

  async function persist(req, res, next) {
    const file = req.file;
    if (!file) return next(AppError.badRequest('กรุณาเลือกไฟล์เพลง', undefined, 'FILE_REQUIRED'));
    const detected = detectAudioType(file.buffer);
    if (!detected) return next(new AppError(415, 'FILE_CONTENT_MISMATCH', `ไฟล์ "${path.basename(file.originalname)}" ไม่ใช่ไฟล์เพลง MP3, M4A, OGG หรือ WAV ที่ถูกต้อง`));
    const relativePath = `${subDirFor(context)}/${crypto.randomUUID()}.${detected.ext}`;
    try {
      await getFileStore().write(relativePath, file.buffer, { visibility: 'public', contentType: detected.mime });
    } catch (error) {
      return next(error);
    }
    req.uploadedFiles = [{
      context, visibility: 'public', filePath: relativePath, publicUrl: `/uploads/${relativePath}`,
      originalName: path.basename(file.originalname).slice(0, 255), mimeType: detected.mime, sizeBytes: file.size,
      width: null, height: null, checksum: crypto.createHash('sha256').update(file.buffer).digest('hex'),
    }];
    return next();
  }

  return [receive, persist];
}

/** เปิดไฟล์ที่อัปโหลดเพื่อส่งต่อให้เบราว์เซอร์ (ดิสก์หรือ Blob) → null ถ้าไม่มี */
async function openStoredFile(filePath, visibility = 'public', opts) {
  try {
    return await getFileStore().open(filePath, visibility, opts);
  } catch (error) {
    if (error.code === 'INVALID_FILE_PATH') throw AppError.badRequest('ตำแหน่งไฟล์ไม่ถูกต้อง', undefined, 'INVALID_FILE_PATH');
    throw error;
  }
}

module.exports = { uploadImages, uploadAudio, removeStoredFile, resolveStoredPath, openStoredFile };
