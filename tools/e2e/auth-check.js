const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const B = 'http://127.0.0.1:4173';
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const out = {}; const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/TUNNEL|401|404|422|409/.test(m.text())) errs.push(m.text()); });
  // register: validation first
  await p.goto(B + '/register', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
  await p.click('button[type=submit]'); await p.waitForTimeout(200);
  out.regErrors = await p.locator('.ed-error').evaluateAll(els => els.map(e => e.textContent).filter(Boolean));
  await p.screenshot({ path: (process.env.SHOT_DIR || require('os').tmpdir()) + '/a-register-errors.png' });
  await p.fill('#reg-first', 'นภัส'); await p.fill('#reg-last', 'ศรีสุข'); await p.fill('#reg-email', 'MEMBER@dexsin.local');
  await p.fill('#reg-password', 'Sneaker2026'); await p.fill('#reg-confirm', 'Sneaker2026'); await p.check('#reg-terms');
  await p.click('button[type=submit]'); await p.waitForTimeout(800);
  out.dupAlert = await p.textContent('[data-form-alert]');
  await p.fill('#reg-email', 'napat@example.com'); await p.click('button[type=submit]'); await p.waitForURL('**/account*'); await p.waitForTimeout(1000);
  out.afterRegister = p.url(); out.flash = await p.textContent('[data-acct-flash]'); out.hello = await p.textContent('[data-acct-name]');
  out.headerInitial = await p.textContent('[data-account-initial]');
  // address
  await p.click('[data-address-add]'); await p.fill('#ad-name', 'นภัส ศรีสุข'); await p.fill('#ad-phone', '081-234-5678'); await p.fill('#ad-line1', '99/1 ถนนพระราม 9');
  await p.fill('#ad-sub', 'ห้วยขวาง'); await p.fill('#ad-dist', 'ห้วยขวาง'); await p.fill('#ad-prov', 'กรุงเทพมหานคร'); await p.fill('#ad-zip', '1031');
  await p.click('[data-address-submit]'); await p.waitForTimeout(300);
  out.zipErr = await p.textContent('#ad-zip-error');
  await p.fill('#ad-zip', '10310'); await p.click('[data-address-submit]'); await p.waitForTimeout(800);
  out.addresses = await p.locator('.acct__address').count(); out.addrDefault = await p.locator('.acct__address.is-default').count();
  // birth date with confirm modal
  await p.fill('#pf-birth', '1998-07-21'); await p.click('[data-profile-form] button[type=submit]'); await p.waitForTimeout(400);
  out.modal = await p.locator('dialog.dx-modal[open]').count();
  await p.screenshot({ path: (process.env.SHOT_DIR || require('os').tmpdir()) + '/a-confirm.png' });
  await p.click('dialog.dx-modal[open] [data-act=ok]'); await p.waitForTimeout(800);
  out.birthLocked = await p.locator('#pf-birth').isDisabled();
  // change password: wrong current
  await p.fill('#pw-current', 'wrong1234'); await p.fill('#pw-new', 'Fresh2026x'); await p.fill('#pw-confirm', 'Fresh2026x');
  await p.click('[data-password-form] button[type=submit]'); await p.waitForTimeout(800);
  out.pwErr = await p.textContent('#pw-current-error');
  await p.fill('#pw-current', 'Sneaker2026'); await p.click('[data-password-form] button[type=submit]'); await p.waitForTimeout(900);
  out.stillIn = (await p.evaluate(() => fetch('/api/v1/auth/me').then(r => r.json()))).data.user !== null;
  await p.screenshot({ path: (process.env.SHOT_DIR || require('os').tmpdir()) + '/a-account.png', fullPage: false });
  // logout
  await p.click('[data-logout]'); await p.waitForURL('**/home'); await p.waitForTimeout(800);
  out.afterLogoutHref = await p.getAttribute('[data-account-link]', 'href');
  // login with next
  await p.goto(B + '/login?next=/shop%3Fbrand%3Dnike', { waitUntil: 'networkidle' });
  await p.fill('#login-email', 'napat@example.com'); await p.fill('#login-password', 'Sneaker2026');
  await p.click('button[type=submit]'); await p.waitForTimeout(800);
  out.oldPwRejected = await p.textContent('[data-form-alert]');
  await p.fill('#login-password', 'Fresh2026x'); await p.click('button[type=submit]'); await p.waitForURL('**/shop*'); out.loginNext = p.url();
  // open redirect attempt
  await p.goto(B + '/login?next=//evil.com', { waitUntil: 'networkidle' }); await p.waitForTimeout(800); out.alreadyIn = p.url();
  await p.evaluate(() => fetch('/api/v1/auth/logout', { method: 'POST' }));
  // forgot + reset
  fs.writeFileSync((process.env.SHOT_DIR || require('os').tmpdir()) + '/srv.log', '');
  await p.goto(B + '/forgot-password', { waitUntil: 'networkidle' });
  await p.fill('#forgot-email', 'napat@example.com'); await p.click('button[type=submit]'); await p.waitForTimeout(800);
  out.forgotDone = await p.isVisible('[data-auth-done]'); out.devNotice = await p.textContent('[data-dev-notice]');
  await p.waitForTimeout(300);
  const link = (fs.readFileSync((process.env.SHOT_DIR || require('os').tmpdir()) + '/srv.log', 'utf8').match(/http:\/\/\S+reset-password\?token=\S+/) || [])[0];
  out.linkFound = !!link;
  await p.goto(link, { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  out.tokenStripped = p.url();
  await p.fill('#reset-password', 'Again2026x'); await p.fill('#reset-confirm', 'Again2026x'); await p.click('button[type=submit]');
  await p.waitForURL('**/account*'); await p.waitForTimeout(800); out.afterReset = await p.textContent('[data-acct-flash]');
  await p.goto(link, { waitUntil: 'networkidle' }); await p.fill('#reset-password', 'Again2026y'); await p.fill('#reset-confirm', 'Again2026y'); await p.click('button[type=submit]'); await p.waitForTimeout(800);
  out.reuse = await p.textContent('[data-form-alert]');
  // account without login
  const c2 = await b.newContext(); const q = await c2.newPage(); await q.goto(B + '/account'); await q.waitForTimeout(1200); out.guestAccount = q.url();
  const m = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await m.goto(B + '/login', { waitUntil: 'networkidle' }); await m.waitForTimeout(600); await m.screenshot({ path: (process.env.SHOT_DIR || require('os').tmpdir()) + '/a-login-m.png' });
  out.mOverflow = await m.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await p.goto(B + '/login', { waitUntil: 'networkidle' });
  const g = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); await g.goto(B + '/login', { waitUntil: 'networkidle' }); await g.waitForTimeout(800); await g.screenshot({ path: (process.env.SHOT_DIR || require('os').tmpdir()) + '/a-login.png' });
  out.errs = errs;
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
