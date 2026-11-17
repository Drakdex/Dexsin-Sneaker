'use strict';

/**
 * server/utils/fileType.js
 * ---------------------------------------------------------------------------
 * ตรวจชนิดไฟล์รูปภาพจาก "เนื้อไฟล์จริง" (magic bytes) ไม่เชื่อนามสกุลหรือ MIME ที่ browser ส่งมา
 * ป้องกันการอัปโหลดไฟล์อันตรายที่ปลอมนามสกุลเป็น .jpg
 */

const SIGNATURES = [
  { mime: 'image/jpeg', ext: 'jpg', test: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    mime: 'image/png',
    ext: 'png',
    test: (b) => b.length >= 8
      && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
      && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a,
  },
  {
    mime: 'image/gif',
    ext: 'gif',
    test: (b) => b.length >= 6
      && b.toString('ascii', 0, 4) === 'GIF8'
      && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61,
  },
  {
    mime: 'image/webp',
    ext: 'webp',
    test: (b) => b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
  },
];

/**
 * @param {Buffer} buffer
 * @returns {{mime: string, ext: string} | null}
 */
function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 3) return null;
  const match = SIGNATURES.find((sig) => sig.test(buffer));
  return match ? { mime: match.mime, ext: match.ext } : null;
}

/**
 * อ่านขนาดภาพ (กว้าง x สูง) สำหรับ PNG / JPEG / GIF / WebP โดยไม่ใช้ library
 * @param {Buffer} buffer
 * @returns {{width:number, height:number} | null}
 */
function readImageSize(buffer) {
  const type = detectImageType(buffer);
  if (!type) return null;
  try {
    if (type.mime === 'image/png') {
      return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
    }
    if (type.mime === 'image/gif') {
      return { width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) };
    }
    if (type.mime === 'image/webp') {
      const chunk = buffer.toString('ascii', 12, 16);
      if (chunk === 'VP8X') {
        return { width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3) };
      }
      if (chunk === 'VP8L') {
        const bits = buffer.readUInt32LE(21);
        return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
      }
      if (chunk === 'VP8 ') {
        return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
      }
      return null;
    }
    // JPEG: หา SOF marker
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) { offset += 1; continue; }
      const marker = buffer[offset + 1];
      const length = buffer.readUInt16BE(offset + 2);
      const isSOF = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
      if (isSOF) {
        return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
      }
      offset += 2 + length;
    }
  } catch {
    return null;
  }
  return null;
}

module.exports = { detectImageType, readImageSize };
