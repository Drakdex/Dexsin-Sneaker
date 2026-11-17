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

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const multer = require('multer');

const config = require('../config/env');
const AppError = require('../utils/AppError');
const { detectImageType, readImageSize } = require('../utils/fileType');
const { UPLOAD_IMAGE_TYPES, MEDIA_CONTEXTS } = require('../config/constants');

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

async function removeStoredFile(filePath, visibility = 'public') {
  try {
    await fs.unlink(resolveStoredPath(filePath, visibility));
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

/**
 * @param {object} options
 * @param {string} options.context    หนึ่งใน MEDIA_CONTEXTS
 * @param {string} [options.field]    ชื่อช่อง form-data (ค่าเริ่มต้น "image")
 * @param {number} [options.maxFiles] จำนวนไฟล์สูงสุด (1 = single)
 * @param {boolean} [options.required] ต้องมีไฟล์อย่างน้อย 1 ไฟล์
 * @returns {Function[]} middleware chain
 */
function uploadImages({ context, field = 'image', maxFiles = 1, required = true }) {
  if (!MEDIA_CONTEXTS.includes(context)) throw new Error(`Unknown media context: ${context}`);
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
      if (!Object.prototype.hasOwnProperty.call(UPLOAD_IMAGE_TYPES, file.mimetype)) {
        return cb(new AppError(415, 'UNSUPPORTED_FILE_TYPE', 'รองรับเฉพาะไฟล์ JPG, PNG, WebP หรือ GIF'));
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

    const now = new Date();
    const subDir = path.join(context, String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, '0'));
    const absoluteDir = path.join(baseDirFor(visibility), subDir);
    const saved = [];

    try {
      await fs.mkdir(absoluteDir, { recursive: true });
      for (const file of incoming) {
        const detected = detectImageType(file.buffer);
        if (!detected || detected.mime !== file.mimetype) {
          throw new AppError(415, 'FILE_CONTENT_MISMATCH', `ไฟล์ "${path.basename(file.originalname)}" ไม่ใช่รูปภาพที่ถูกต้อง`);
        }
        const size = readImageSize(file.buffer);
        if (size && (size.width > 8000 || size.height > 8000)) {
          throw new AppError(400, 'IMAGE_TOO_LARGE', 'ขนาดภาพต้องไม่เกิน 8000 x 8000 พิกเซล');
        }
        const fileName = `${crypto.randomUUID()}.${detected.ext}`;
        const relativePath = path.join(subDir, fileName).split(path.sep).join('/');
        await fs.writeFile(path.join(absoluteDir, fileName), file.buffer, { flag: 'wx' });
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

module.exports = { uploadImages, removeStoredFile, resolveStoredPath };
