// tools/preview/preview-server.js — หน้าร้าน + API จริงบน SQLite (ไม่ต้องมี MySQL) สำหรับทดสอบหน้าเว็บ
//   node tools/preview/preview-server.js        → http://127.0.0.1:4173
//   PORT=4180 API_DELAY=800 node tools/preview/preview-server.js
// ใช้ schema.sql + seed.sql + demo.sql ใน database/ (ฐานข้อมูลอยู่ในหน่วยความจำ รีสตาร์ตแล้วเริ่มใหม่)
// ใช้ service/controller/validator จริงของโปรเจกต์ ยกเว้น: token แบบ HMAC แทน jsonwebtoken และอ่าน multipart เองแทน multer
// ⚠ ใช้ทดสอบในเครื่องเท่านั้น ห้ามใช้เป็น server จริง
process.env.NODE_ENV='test'; process.env.JWT_SECRET='x'.repeat(40);
// อ่านพอร์ตก่อน require อื่น — server/config/env.js โหลด .env (PORT=3000) เข้า process.env
const PREVIEW_PORT = Number(process.env.PORT || 4173);
const http = require('http'), fs = require('fs'), path = require('path');
const P = path.resolve(__dirname, '../..');
const ROOT = path.join(P, 'public'); // path.join → ใช้ตัวคั่นของ OS (Windows = \) ให้ตรงกับการเช็ก startsWith ด้านล่าง
const { Engine } = require(P+'/tests/schema/lib/engine');
const { createCatalogService } = require(P+'/server/services/catalog.service');
const { createCatalogController } = require(P+'/server/controllers/catalog.controller');
const validate = require(P+'/server/middleware/validate');
const V = require(P+'/server/validators/catalog');
const e = new Engine('preview'); for (const f of ['schema.sql','seed.sql','demo.sql']) e.runFile(path.join(P,'database',f));
if (process.env.MUTATE) for (const s of process.env.MUTATE.split(';;')) e.changes(s);
global.__db = e;
const svc = createCatalogService({ query:(sql,p)=>e.q(sql,...p) });
const c = createCatalogController(svc);
// ---- Phase 6 (preview): ใช้ service/controller จริง + token แบบ HMAC แทน jsonwebtoken ที่ติดตั้งไม่ได้ในเครื่องนี้
const crypto = require('crypto');
const password = require(P+'/server/utils/password');
const { createSqliteDbFromEngine } = (() => ({ createSqliteDbFromEngine: (engine) => {
  const norm = (ps) => ps.map((x) => (x === undefined ? null : x === true ? 1 : x === false ? 0 : x));
  const query = async (sql, ps = []) => { try { const st = engine.db.prepare(sql); if (/^\s*(SELECT|WITH)\b/i.test(sql)) return st.all(...norm(ps)); const r = st.run(...norm(ps)); return { insertId: Number(r.lastInsertRowid), affectedRows: Number(r.changes) }; } catch (e) { if (/UNIQUE/.test(e.message)) e.code = 'ER_DUP_ENTRY'; throw e; } };
  const queryOne = async (sql, ps) => { const r = await query(sql, ps); return r[0] || null; };
  let depth = 0;
  const withTransaction = async (work) => { if (depth) return work({ query, queryOne }); depth++; engine.db.exec('BEGIN'); try { const o = await work({ query, queryOne }); engine.db.exec('COMMIT'); return o; } catch (e) { engine.db.exec('ROLLBACK'); throw e; } finally { depth--; } };
  return { query, queryOne, withTransaction };
} }))();
const sdb = createSqliteDbFromEngine(e);
const SECRET = 'preview-secret';
const sign = (u) => { const body = `${u.id}.${u.token_version}`; return `${body}.${crypto.createHmac('sha256', SECRET).update(body).digest('hex')}`; };
const tokenUtil = { generateRandomToken: (n = 32) => crypto.randomBytes(n).toString('base64url'), sha256: (v) => crypto.createHash('sha256').update(String(v)).digest('hex') };
const tokens = {
  signAccessToken: sign,
  setAuthCookie: (res, t) => res.cookies.push(`dx_token=${t}; Path=/; HttpOnly; SameSite=Lax`),
  clearAuthCookie: (res) => res.cookies.push('dx_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'),
};
const { createAuthService } = require(P+'/server/services/auth.service');
const { createAccountService } = require(P+'/server/services/account.service');
const { createAuthController } = require(P+'/server/controllers/auth.controller');
const { createMailer } = require(P+'/server/services/mailer');
const VA = require(P+'/server/validators/auth');
const ac = createAuthController({ auth: createAuthService({ db: sdb, password, token: tokenUtil }), account: createAccountService({ db: sdb }), mailer: createMailer({ isProduction: false }), tokens, appUrl: 'http://127.0.0.1:' + PREVIEW_PORT, resetTtlMinutes: 30, isProduction: false });
async function whoami(req) {
  const m = /(?:^|;\s*)dx_token=([^;]+)/.exec(req.headers.cookie || ''); if (!m) return null;
  const [id, tv, sig] = m[1].split('.'); const body = `${id}.${tv}`;
  if (!sig || crypto.createHmac('sha256', SECRET).update(body).digest('hex') !== sig) return null;
  const u = e.one('SELECT id, role, first_name, last_name, email, status, token_version FROM users WHERE id = ?', Number(id));
  if (!u || u.status !== 'active' || u.token_version !== Number(tv)) return null;
  return { id: u.id, role: u.role, firstName: u.first_name, lastName: u.last_name, email: u.email };
}
const optional = (rq) => rq.__user;
const requireUser = (rq, rs, next) => { if (!rq.__user) { const err = new Error('กรุณาเข้าสู่ระบบ'); err.statusCode = 401; err.code = 'AUTH_REQUIRED'; throw err; } rq.user = rq.__user; next(); };
const withUser = (rq, rs, next) => { rq.user = rq.__user; next(); };
const authRoutes = [
  ['POST', /^\/api\/v1\/auth\/register$/, [validate({ body: VA.registerBody }), ac.register]],
  ['POST', /^\/api\/v1\/auth\/login$/, [validate({ body: VA.loginBody }), ac.login]],
  ['POST', /^\/api\/v1\/auth\/logout$/, [ac.logout]],
  ['GET', /^\/api\/v1\/auth\/me$/, [withUser, ac.me]],
  ['POST', /^\/api\/v1\/auth\/forgot-password$/, [validate({ body: VA.forgotBody }), ac.forgotPassword]],
  ['POST', /^\/api\/v1\/auth\/reset-password$/, [validate({ body: VA.resetBody }), ac.resetPassword]],
  ['GET', /^\/api\/v1\/account$/, [requireUser, ac.getAccount]],
  ['PATCH', /^\/api\/v1\/account\/profile$/, [requireUser, validate({ body: VA.profileBody }), ac.updateProfile]],
  ['PUT', /^\/api\/v1\/account\/password$/, [requireUser, validate({ body: VA.changePasswordBody }), ac.changePassword]],
  ['GET', /^\/api\/v1\/account\/addresses$/, [requireUser, ac.listAddresses]],
  ['POST', /^\/api\/v1\/account\/addresses$/, [requireUser, validate({ body: VA.addressBody }), ac.createAddress]],
  ['PUT', /^\/api\/v1\/account\/addresses\/([^/]+)$/, [requireUser, validate({ params: VA.idParams, body: VA.addressBody }), ac.updateAddress], ['id']],
  ['PATCH', /^\/api\/v1\/account\/addresses\/([^/]+)\/default$/, [requireUser, validate({ params: VA.idParams }), ac.setDefaultAddress], ['id']],
  ['DELETE', /^\/api\/v1\/account\/addresses\/([^/]+)$/, [requireUser, validate({ params: VA.idParams }), ac.deleteAddress], ['id']],
  ['GET', /^\/api\/v1\/account\/loyalty$/, [requireUser, ac.loyalty]],
];
// ---- Phase 7 (preview): ตะกร้า/สั่งซื้อ/จอง/รางวัล — service/controller/validator จริงบน SQLite
const { createSettings } = require(P+'/server/services/settings.service');
const { createCartService } = require(P+'/server/services/cart.service');
const { createCheckoutService } = require(P+'/server/services/checkout.service');
const { createBookingService } = require(P+'/server/services/booking.service');
const { createRewardsService } = require(P+'/server/services/rewards.service');
const { createCommerceController } = require(P+'/server/controllers/commerce.controller');
const { detectImageType } = require(P+'/server/utils/fileType');
const VC = require(P+'/server/validators/commerce');
const PRIVATE_DIR = path.join(require('os').tmpdir(), 'dx-private');
const settingsFn = createSettings(sdb);
const cartSvc = createCartService({ db: sdb, settings: settingsFn });
const checkoutSvc = createCheckoutService({ db: sdb, settings: settingsFn, cart: cartSvc });
global.__checkout = checkoutSvc;
const bookingSvc = createBookingService({ db: sdb, settings: settingsFn });
const cc = createCommerceController({ cart: cartSvc, checkout: checkoutSvc, bookings: bookingSvc, rewards: createRewardsService({ db: sdb }),
  removeFile: async (fp) => fs.promises.unlink(path.join(PRIVATE_DIR, fp)).catch(() => {}) });
// แทน multer: แยก multipart ด้วย Response.formData() แล้วเก็บไฟล์ใน /tmp (private)
const slipUpload = async (rq, rs, next) => {
  const fd = await new Response(rq.__raw, { headers: { 'content-type': rq.headers['content-type'] || '' } }).formData();
  const file = fd.get('slip');
  if (!file || typeof file === 'string') { const e = new Error('กรุณาเลือกไฟล์รูปภาพ'); e.statusCode = 400; e.code = 'FILE_REQUIRED'; throw e; }
  const buf = Buffer.from(await file.arrayBuffer());
  const t = detectImageType(buf);
  if (!t) { const e = new Error('ไฟล์ไม่ใช่รูปภาพที่ถูกต้อง'); e.statusCode = 415; e.code = 'FILE_CONTENT_MISMATCH'; throw e; }
  const rel = `payment_slip/${crypto.randomUUID()}.${t.ext}`;
  fs.mkdirSync(path.join(PRIVATE_DIR, 'payment_slip'), { recursive: true });
  fs.writeFileSync(path.join(PRIVATE_DIR, rel), buf);
  rq.body = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === 'string'));
  rq.uploadedFiles = [{ filePath: rel, originalName: file.name, mimeType: t.mime, sizeBytes: buf.length, width: null, height: null, checksum: crypto.createHash('sha256').update(buf).digest('hex') }];
  next();
};
const ON = '([^/]+)';
authRoutes.push(
  ['GET', /^\/api\/v1\/cart\/count$/, [withUser, cc.cartCount]],
  ['GET', /^\/api\/v1\/cart$/, [requireUser, cc.getCart]],
  ['POST', /^\/api\/v1\/cart\/items$/, [requireUser, validate({ body: VC.cartAddBody }), cc.addToCart]],
  ['PATCH', /^\/api\/v1\/cart\/items\/([^/]+)$/, [requireUser, validate({ params: VC.itemParams, body: VC.cartQtyBody }), cc.setCartQuantity], ['id']],
  ['DELETE', /^\/api\/v1\/cart\/items\/([^/]+)$/, [requireUser, validate({ params: VC.itemParams }), cc.removeCartItem], ['id']],
  ['GET', /^\/api\/v1\/account\/wishlist$/, [requireUser, cc.wishlist]],
  ['POST', /^\/api\/v1\/account\/wishlist$/, [requireUser, validate({ body: VC.wishlistBody }), cc.addWishlist]],
  ['DELETE', /^\/api\/v1\/account\/wishlist\/([^/]+)$/, [requireUser, validate({ params: VC.productParams }), cc.removeWishlist], ['productId']],
  ['POST', /^\/api\/v1\/checkout\/quote$/, [requireUser, validate({ body: VC.quoteBody }), cc.quote]],
  ['POST', /^\/api\/v1\/checkout\/orders$/, [requireUser, validate({ body: VC.placeOrderBody }), cc.placeOrder]],
  ['GET', /^\/api\/v1\/orders$/, [requireUser, cc.listOrders]],
  ['GET', /^\/api\/v1\/orders\/([^/]+)$/, [requireUser, validate({ params: VC.orderParams }), cc.getOrder], ['orderNumber']],
  ['POST', /^\/api\/v1\/orders\/([^/]+)\/cancel$/, [requireUser, validate({ params: VC.orderParams }), cc.cancelOrder], ['orderNumber']],
  ['POST', /^\/api\/v1\/orders\/([^/]+)\/pay-demo$/, [requireUser, validate({ params: VC.orderParams }), cc.payDemo], ['orderNumber']],
  ['GET', /^\/api\/v1\/orders\/([^/]+)\/promptpay-qr$/, [requireUser, validate({ params: VC.orderParams }), cc.promptpayQr], ['orderNumber']],
  ['POST', /^\/api\/v1\/orders\/([^/]+)\/slip$/, [requireUser, validate({ params: VC.orderParams }), slipUpload, cc.submitSlip], ['orderNumber']],
  ['GET', /^\/api\/v1\/bookings\/slots$/, [requireUser, cc.bookingSlots]],
  ['GET', /^\/api\/v1\/bookings$/, [requireUser, cc.listBookings]],
  ['POST', /^\/api\/v1\/bookings$/, [requireUser, validate({ body: VC.bookingBody }), cc.createBooking]],
  ['GET', /^\/api\/v1\/bookings\/([^/]+)$/, [requireUser, validate({ params: VC.bookingParams }), cc.getBooking], ['bookingNumber']],
  ['POST', /^\/api\/v1\/bookings\/([^/]+)\/cancel$/, [requireUser, validate({ params: VC.bookingParams }), cc.cancelBooking], ['bookingNumber']],
  ['GET', /^\/api\/v1\/rewards$/, [requireUser, cc.rewards]],
  ['POST', /^\/api\/v1\/rewards\/([^/]+)\/redeem$/, [requireUser, validate({ params: VC.rewardParams }), cc.redeem], ['id']],
  ['GET', /^\/api\/v1\/account\/coupons$/, [requireUser, cc.coupons]],
  ['GET', /^\/api\/v1\/account\/redemptions$/, [requireUser, cc.redemptions]],
  ['GET', /^\/api\/v1\/account\/birthday$/, [requireUser, cc.birthday]],
);
// ---- Contact / About (preview): service/controller/validator จริง (ไม่มี rate limit เหมือน route อื่นใน preview)
const { createContactService } = require(P+'/server/services/contact.service');
const { createPagesService } = require(P+'/server/services/pages.service');
const { createContentController } = require(P+'/server/controllers/content.controller');
const VT = require(P+'/server/validators/content');
const tc = createContentController({ contacts: createContactService({ db: sdb }), pages: createPagesService({ db: sdb }) });
authRoutes.push(
  ['POST', /^\/api\/v1\/contacts$/, [withUser, validate({ body: VT.contactBody }), tc.submitContact]],
  ['GET', /^\/api\/v1\/pages\/about$/, [tc.about]],
);
// ---- Admin (Phase 8, preview): mount router จริง (createAdminRouter) ผ่าน Express บน SQLite — auth ตรวจ role จาก cookie แบบ preview
const express = require('express');
const AppErrorP = require(P+'/server/utils/AppError');
const { createAdminRouter } = require(P+'/server/routes/admin');
const { errorHandler: expressErrors, apiNotFound } = require(P+'/server/middleware/errorHandler');
const previewAdminAuth = async (rq, rs, next) => {
  try {
    const u = await whoami(rq);
    if (!u) return next(AppErrorP.unauthorized());
    if (u.role !== 'admin') return next(AppErrorP.forbidden());
    rq.user = u; return next();
  } catch (err) { return next(err); }
};
const adminApp = express();
adminApp.use(express.json({ limit: '100kb' }));
const previewPrivatePath = (rel) => {
  const abs = path.resolve(PRIVATE_DIR, rel);
  if (!abs.startsWith(PRIVATE_DIR + path.sep)) throw AppErrorP.badRequest('ตำแหน่งไฟล์ไม่ถูกต้อง');
  return abs;
};
adminApp.use('/api/v1/admin', createAdminRouter({
  db: sdb, auth: previewAdminAuth, checkout: checkoutSvc, bookings: bookingSvc, settings: settingsFn, privateFilePath: previewPrivatePath,
}));
adminApp.use('/api', apiNotFound);
adminApp.use(expressErrors);
// ---- Live Chat (Phase 13, preview): router จริงบน SQLite — ผู้ใช้จาก cookie แบบ preview
const chatApp = express();
chatApp.use(express.json({ limit: '16kb' }));
chatApp.use(require('cookie-parser')());
chatApp.use('/api/v1', require(P+'/server/routes/chat.routes').createChatRouter({
  chat: require(P+'/server/services/chat.service').createChatService({ db: sdb }),
  cookieSecure: false,
  auth: async (rq, rs, next) => { try { rq.user = await whoami(rq); next(); } catch (err) { next(err); } },
}));
chatApp.use('/api', apiNotFound);
chatApp.use(expressErrors);
const routes = [
 [/^\/api\/v1\/catalog\/home$/, [c.home]],
 [/^\/api\/v1\/catalog\/filters$/, [c.filters]],
 [/^\/api\/v1\/products$/, [validate({query:V.productListQuery}), c.listProducts]],
 [/^\/api\/v1\/products\/([^/]+)$/, [validate({params:V.productSlugParams}), c.getProduct], ['slug']],
 [/^\/api\/v1\/brands$/, [c.brands]], [/^\/api\/v1\/categories$/, [c.categories]],
 [/^\/api\/v1\/settings\/public$/, [c.publicSettings]],
];
const CSP = "default-src 'self';base-uri 'self';font-src 'self' https://fonts.gstatic.com data:;form-action 'self';frame-ancestors 'none';img-src 'self' data: blob:;object-src 'none';script-src 'self';script-src-attr 'none';style-src 'self' https://fonts.googleapis.com;connect-src 'self';frame-src https://www.google.com";
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.svg':'image/svg+xml' };
const DELAY = Number(process.env.API_DELAY||0);
const previewServer = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  res.setHeader('Content-Security-Policy', CSP);
  if (url.pathname.startsWith('/api/')) {
    if (DELAY) await new Promise(r=>setTimeout(r,DELAY));
    const send=(code,body)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
    if (process.env.API_FAIL && new RegExp(process.env.API_FAIL).test(url.pathname)) return send(500,{success:false,error:{code:'INTERNAL',message:'ระบบขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง'}});
    if (url.pathname==='/api/v1/health') return send(200,{success:true,data:{status:'ok',database:{connected:true,schema:{current:'002'}}}});
    if (url.pathname.startsWith('/api/v1/admin')) { res.setHeader('Cache-Control', 'no-store'); return adminApp(req, res); }
    if (url.pathname.startsWith('/api/v1/chat/')) { res.setHeader('Cache-Control', 'no-store'); return chatApp(req, res); }
    const all = [...routes.map(([re, chain, names]) => ['GET', re, chain, names]), ...authRoutes];
    const chunks = []; for await (const chunk of req) chunks.push(chunk); const rawBuf = Buffer.concat(chunks); const raw = /multipart/.test(req.headers['content-type']||'') ? '' : rawBuf.toString('utf8');
    for (const [method, re, chain, names] of all) {
      if (method !== req.method) continue;
      const m = url.pathname.match(re); if (!m) continue;
      const query={}; for (const [k,v] of url.searchParams) query[k] = k in query ? [].concat(query[k], v) : v;
      const params={}; (names||[]).forEach((n,i)=>params[n]=decodeURIComponent(m[i+1]));
      let parsed = {}; try { parsed = raw ? JSON.parse(raw) : {}; } catch { parsed = {}; }
      const rq={__raw:rawBuf,query,params,body:parsed,method:req.method,ip:'127.0.0.1',headers:req.headers,get:(h)=>req.headers[h.toLowerCase()]}; rq.__user = await whoami(req);
      const rs={statusCode:200,cookies:[],status(c){this.statusCode=c;return this;},json(b){if(this.cookies.length)res.setHeader('Set-Cookie',this.cookies);send(this.statusCode,b);return this;},
        // ตอบแบบไม่ใช่ JSON (รูป QR พร้อมเพย์) — set() ตั้ง header แบบ Express, send() ส่ง string/Buffer ตรง
        set(h){for(const [k,v] of Object.entries(h)) res.setHeader(k,v);return this;},send(b){res.statusCode=this.statusCode;res.end(b);return this;}};
      try {
        for (const fn of chain) {
          const err = await new Promise((resolve,reject)=>{ try{ const out=fn(rq,rs,(er)=>resolve(er||'next')); if(out&&out.then) out.then(()=>resolve(null),reject);}catch(x){reject(x)} });
          if (err && err!=='next') throw err; if (err===null) break;
        }
      } catch (err) { send(err.statusCode||500,{success:false,error:{code:err.code||'INTERNAL',message:err.statusCode?err.message:'ระบบขัดข้อง',details:err.details}}); if(!err.statusCode) console.error(err); }
      return;
    }
    return send(404,{success:false,error:{code:'NOT_FOUND',message:'ไม่พบ API'}});
  }
  // รูปที่อัปโหลดผ่านแผงผู้ดูแล (Phase 8.4) — เขียนที่ uploads/ ของโปรเจกต์ด้วย middleware จริง
  if (url.pathname.startsWith('/uploads/')) {
    const UP = path.join(P, 'uploads');
    const f = path.join(UP, decodeURIComponent(url.pathname.slice('/uploads/'.length)));
    if (!f.startsWith(UP + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || ({ '.jpg': 'image/jpeg', '.gif': 'image/gif', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav' })[path.extname(f)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    return fs.createReadStream(f).pipe(res);
  }
  let p = path.join(ROOT, decodeURIComponent(url.pathname));
  if (!p.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!fs.existsSync(p) && fs.existsSync(p + '.html')) p += '.html';
  if (!fs.existsSync(p)) { res.writeHead(404, { 'Content-Type': TYPES['.html'] }); return fs.createReadStream(path.join(ROOT, '404.html')).pipe(res); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(PREVIEW_PORT, () => console.log('preview on', PREVIEW_PORT));
// Live Chat real-time (Phase 13.4) — socket จริงบน SQLite · NO_SOCKET=1 จำลอง Vercel (polling อย่างเดียว)
if (!process.env.NO_SOCKET) {
  require(P+'/server/realtime/chat-socket').attachChatSocket(previewServer, {
    chat: require(P+'/server/services/chat.service').createChatService({ db: sdb }),
    resolveUser: async (rq) => ({ user: await whoami(rq) }),
  });
}
