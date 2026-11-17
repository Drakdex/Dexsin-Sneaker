'use strict';

/**
 * server/middleware/requestContext.js
 * ---------------------------------------------------------------------------
 * - กำหนด Request ID ให้ทุกคำขอ (ส่งกลับใน header X-Request-Id) ใช้ไล่ log เวลามีปัญหา
 * - log คำขอ API: method, path, status, เวลาที่ใช้ (ไม่ log body เพื่อไม่ให้รหัสผ่านหลุดลง log)
 */

const crypto = require('node:crypto');

function requestContext({ logRequests }) {
  return function requestContextMiddleware(req, res, next) {
    const incoming = req.get('x-request-id');
    req.id = incoming && /^[A-Za-z0-9-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
    res.set('X-Request-Id', req.id);

    if (logRequests && req.path.startsWith('/api/')) {
      const started = process.hrtime.bigint();
      res.on('finish', () => {
        const ms = Number(process.hrtime.bigint() - started) / 1e6;
        const status = res.statusCode;
        const tag = status >= 500 ? 'ERR' : status >= 400 ? 'WRN' : 'OK ';
        console.log(`[api] ${tag} ${req.method.padEnd(6)} ${req.originalUrl.split('?')[0]} → ${status} (${ms.toFixed(1)} ms)`);
      });
    }
    next();
  };
}

module.exports = requestContext;
