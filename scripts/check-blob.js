'use strict';

/**
 * scripts/check-blob.js — ทดสอบ Vercel Blob store จริงด้วย BLOB_READ_WRITE_TOKEN (ไม่แตะฐานข้อมูล)
 * ---------------------------------------------------------------------------
 *   (cmd)  set DX_ENV_FILE=.env.tidb  &&  npm run check:blob
 *
 * ขั้นตอน: เขียนไฟล์ทดสอบชั้น public + private → อ่านกลับ (ตรงทุก byte) → อ่านช่วง (Range) → ลบ → ยืนยันว่าหายแล้ว
 * ผ่าน = store เป็นแบบ Private, token ใช้ได้ และ SDK ทำงานตามที่ file-store.js คาด (รวม Range สำหรับเพลงบน Safari)
 */

const crypto = require('node:crypto');
const config = require('../server/config/env');
const { createBlobStore } = require('../server/services/file-store');
const { c, banner } = require('./lib/cli');

const read = async (stream) => { const chunks = []; for await (const ch of stream) chunks.push(Buffer.from(ch)); return Buffer.concat(chunks); };

async function main() {
  banner('Vercel Blob Check');
  console.log(`ไฟล์ค่าตั้ง : ${config.envFile || '(ไม่มีไฟล์)'} · token: ${config.upload.blobToken ? `${config.upload.blobToken.slice(0, 18)}…` : '(ไม่มี)'}`);
  const store = createBlobStore({ token: config.upload.blobToken });
  const id = crypto.randomUUID();
  const rel = `check/${id}.wav`;
  const body = crypto.randomBytes(2048);
  let failed = 0;
  const step = (ok, msg, extra = '') => { if (!ok) failed += 1; console.log(`  ${ok ? c.ok('✔') : c.fail('✘')} ${msg}${extra ? c.dim(` — ${extra}`) : ''}`); };
  try {
    await store.write(rel, body, { visibility: 'public', contentType: 'audio/wav' });
    await store.write(rel, body, { visibility: 'private', contentType: 'audio/wav' });
    step(true, 'เขียนไฟล์ทดสอบ public/ และ private/');
    for (const v of ['public', 'private']) {
      const f = await store.open(rel, v);
      const got = f ? await read(f.stream) : Buffer.alloc(0);
      step(Boolean(f) && got.equals(body), `อ่านกลับชั้น ${v} ตรงทุก byte`, f ? `${f.contentType}, ${got.length} bytes` : 'ไม่พบไฟล์');
    }
    const part = await store.open(rel, 'public', { range: 'bytes=100-199' });
    const pb = part ? await read(part.stream) : Buffer.alloc(0);
    step(Boolean(part) && part.status === 206 && pb.equals(body.subarray(100, 200)), 'อ่านช่วง (Range 100-199) → 206',
      part ? `status ${part.status}, ${pb.length} bytes, ${part.headers['content-range'] || 'ไม่มี content-range'}` : 'ไม่พบไฟล์');
    let overwrite = false;
    try { await store.write(rel, body, { visibility: 'public' }); } catch { overwrite = true; }
    step(overwrite, 'เขียนทับชื่อเดิมไม่ได้ (allowOverwrite: false)');
  } catch (error) {
    step(false, 'Blob ทำงานไม่สำเร็จ', `${error.name || ''} ${error.message}`);
    if (/private/i.test(error.message)) console.log(c.warn('  store อาจสร้างเป็นแบบ Public — ต้องสร้าง Blob store ใหม่โดยเลือก Private'));
  } finally {
    await store.remove(rel, 'public').catch(() => {});
    await store.remove(rel, 'private').catch(() => {});
    const gone = await store.open(rel, 'public').then((f) => f === null).catch(() => false);
    step(gone, 'ลบไฟล์ทดสอบแล้ว');
  }
  console.log(failed ? c.fail(`\n✘ ไม่ผ่าน ${failed} ข้อ`) : c.ok('\n✅ Vercel Blob พร้อมใช้'));
  process.exitCode = failed ? 1 : 0;
}

main().catch((error) => { console.error(c.fail(`\n✘ ${error.message}`)); process.exitCode = 1; });
