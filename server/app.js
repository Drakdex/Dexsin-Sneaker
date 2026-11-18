'use strict';

/**
 * server/app.js
 * ---------------------------------------------------------------------------
 * สร้างและตั้งค่า Express application (แยกจาก server.js เพื่อให้ทดสอบได้)
 *
 * ลำดับ middleware:
 *   security headers → request id/log → body/cookie parser
 *   → /api: origin guard (CSRF) → rate limit → routes → API 404
 *   → static: /uploads (รูปภาพ public), public/ (frontend)
 *   → page 404 → error handler
 */

const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');

const config = require('./config/env');
const apiRoutes = require('./routes');
const requestContext = require('./middleware/requestContext');
const createOriginGuard = require('./middleware/originGuard');
const { apiLimiter } = require('./middleware/rateLimit');
const { errorHandler, apiNotFound, pageNotFound } = require('./middleware/errorHandler');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', config.app.trustProxy ? 1 : false);
app.set('json spaces', config.isProduction ? 0 : 2);

// ---- Security headers (Helmet + Content Security Policy) -------------------
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],                      // ไม่อนุญาต inline script / eval
      styleSrc: ["'self'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'"],
      frameSrc: ['https://www.google.com'],       // Google Maps embed (หน้า Contact)
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: config.isProduction ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
  hsts: config.isProduction ? { maxAge: 15552000, includeSubDomains: true } : false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}));

app.use(requestContext({ logRequests: config.app.logRequests }));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(cookieParser());

// ---- REST API -----------------------------------------------------------------
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use('/api', createOriginGuard(config.app.allowedOrigins, { sameHost: config.app.onVercel }));
app.use('/api', apiLimiter);
app.use('/api/v1', apiRoutes);
app.use('/api', apiNotFound);

// ---- Static files ---------------------------------------------------------------
// รูป/เพลงที่อัปโหลด (เฉพาะ public) — สลิปโอนเงินอยู่ชั้น private ไม่ถูกเปิดผ่านเส้นทางนี้
const UPLOAD_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
};
if (config.upload.storage === 'local') {
  app.use('/uploads', express.static(config.upload.publicDir, {
    dotfiles: 'deny',
    index: false,
    maxAge: config.isProduction ? '7d' : 0,
    setHeaders(res) { res.set(UPLOAD_HEADERS); },
  }));
} else {
  app.use('/uploads', require('./middleware/serve-uploads')({ headers: UPLOAD_HEADERS, maxAgeSeconds: config.isProduction ? 7 * 86400 : 0 }));
}

// Frontend (HTML/CSS/JS) — /about → public/about.html
app.use(express.static(config.paths.publicDir, {
  extensions: ['html'],
  dotfiles: 'ignore',
  maxAge: config.isProduction ? '1h' : 0,
}));

app.use(pageNotFound);
app.use(errorHandler);

module.exports = app;
