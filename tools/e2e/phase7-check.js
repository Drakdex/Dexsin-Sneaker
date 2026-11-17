// Phase 7 browser walkthrough on the SQLite preview (port 4173)
const { chromium } = require('playwright');
(async () => {
  const B = 'http://127.0.0.1:4173';
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const out = {}; const errs = [];
  const watch = (p) => {
    p.on('pageerror', (e) => errs.push(`pageerror ${e.message}`));
    p.on('console', (m) => { if (m.type() === 'error' && !/401|404|409|422|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  };
  const shot = (p, name, opts = {}) => p.screenshot({ path: `${process.env.SHOT_DIR || require('os').tmpdir()}/p7-${name}.png`, ...opts });
  const toastText = async (p) => (await p.locator('.dx-toast').allTextContents()).join(' | ');

  // ---- ผู้เยี่ยมชม: กดเพิ่มลงตะกร้า → ไปหน้า login พร้อม next
  const guest = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const g = await guest.newPage(); watch(g);
  await g.goto(`${B}/product?slug=nike-air-force-1-07`, { waitUntil: 'networkidle' });
  await g.locator('[data-sizes] input:not(:disabled)').first().check({ force: true });
  await g.click('[data-add-cart]');
  await g.waitForURL('**/login**');
  out.guestRedirect = decodeURIComponent(new URL(g.url()).search);
  await guest.close();

  // ---- สมาชิกวันเกิด (birthday@dexsin.local)
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage(); watch(p);
  await p.goto(`${B}/login?next=${encodeURIComponent('/product?slug=nike-air-force-1-07')}`, { waitUntil: 'networkidle' });
  await p.fill('input[name=email]', 'birthday@dexsin.local');
  await p.fill('input[name=password]', 'Member@2026');
  await p.click('button[type=submit]');
  await p.waitForURL('**/product?slug=nike-air-force-1-07**');
  await p.waitForSelector('[data-buy]:not([hidden])');
  await p.evaluate(() => fetch('/api/v1/account/addresses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recipientName: 'วันเกิด ทดสอบ', phone: '0812345678', line1: '88 ถนนสุขุมวิท', subdistrict: 'คลองเตย', district: 'คลองเตย', province: 'กรุงเทพมหานคร', postalCode: '10110', isDefault: true }) }));

  // ไม่เลือกไซซ์ → แจ้งเตือน
  await p.click('[data-add-cart]');
  out.noSize = await p.textContent('[data-size-status]');
  const sizes = p.locator('[data-sizes] input:not(:disabled)');
  await sizes.nth(1).check({ force: true });
  await p.click('[data-qty-plus]');
  out.qty = await p.textContent('[data-qty-value]');
  await p.click('[data-add-cart]');
  await p.waitForTimeout(700);
  out.addToast = await toastText(p);
  out.badge = await p.textContent('[data-cart-count]');
  await p.click('[data-wish]'); await p.waitForTimeout(500);
  out.wishPressed = await p.getAttribute('[data-wish]', 'aria-pressed');
  await shot(p, 'product-buy', { clip: { x: 720, y: 60, width: 720, height: 840 } });

  // จองลองที่ร้าน
  await p.click('[data-book-open]');
  await p.waitForSelector('dialog[open] [data-book-times] input');
  await p.click('[data-book-submit]');
  out.bookNoTime = await p.textContent('[data-book-error]');
  await p.locator('[data-book-times] input:not(:disabled)').first().check({ force: true });
  await shot(p, 'book-dialog');
  await p.click('[data-book-submit]');
  await p.waitForTimeout(800);
  out.bookToast = await toastText(p);

  // ---- ตะกร้า
  await p.goto(`${B}/cart`, { waitUntil: 'networkidle' });
  out.cartSub = await p.textContent('[data-cart-sub]');
  out.cartTotal = await p.textContent('.cx-sum .is-total dd');
  await shot(p, 'cart', { fullPage: true });
  await p.click('.cx-qty button[aria-label="เพิ่มจำนวน"]'); await p.waitForTimeout(600);
  out.cartAfterPlus = await p.textContent('[data-cart-sub]');
  await p.click('.cx-qty button[aria-label="ลดจำนวน"]'); await p.waitForTimeout(600);

  // ---- ชำระเงิน: วันเกิด + รหัสส่วนลด (ใช้ร่วมกันไม่ได้)
  await p.click('[data-checkout]');
  await p.waitForURL('**/checkout');
  await p.waitForSelector('[data-payments] input');
  out.birthdayLabel = await p.textContent('[data-birthday]');
  await p.check('input[name=useBirthday]'); await p.waitForTimeout(600);
  out.sumWithBirthday = await p.locator('.cx-sum').allTextContents();
  await p.fill('#co-promo', 'welcome10'); await p.click('[data-promo-apply]'); await p.waitForTimeout(600);
  out.stackError = await p.textContent('[data-error-for="useBirthday"]') + ' / ' + await p.textContent('[data-error-for="promoCode"]');
  await p.uncheck('input[name=useBirthday]'); await p.waitForTimeout(600);
  await p.fill('#co-promo', 'NOPE1'); await p.click('[data-promo-apply]'); await p.waitForTimeout(600);
  out.badPromo = await p.textContent('#co-promo-error');
  await p.fill('#co-promo', 'welcome10'); await p.click('[data-promo-apply]'); await p.waitForTimeout(700);
  out.applied = await p.textContent('[data-promo-applied]');
  await shot(p, 'checkout', { fullPage: true });
  await p.check('input[name=paymentMethod][value=bank_transfer]', { force: true });
  await p.click('[data-place]');
  await p.waitForURL('**/order?no=*');
  await p.waitForSelector('[data-pay]:not([hidden])');
  out.orderUrl = p.url();
  out.orderFlash = await p.textContent('[data-flash]');
  out.badgeAfterOrder = await p.isHidden('[data-cart-count]');
  await shot(p, 'order-transfer', { fullPage: true });

  // แนบสลิป: ไม่เลือกไฟล์ → error · เลือกไฟล์ → รอตรวจสอบ
  await p.click('[data-pay] button[type=submit]');
  out.slipNoFile = await p.textContent('#slip-file-error');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  await p.setInputFiles('#slip-file', { name: 'slip.png', mimeType: 'image/png', buffer: png });
  await p.click('[data-pay] button[type=submit]');
  await p.waitForTimeout(900);
  out.afterSlip = await p.textContent('[data-order-status]');
  out.cancelHidden = await p.locator('[data-order-actions] button').count();

  // ---- คำสั่งซื้อที่ 2: บัตรจำลอง + สิทธิ์วันเกิด
  await p.goto(`${B}/product?slug=adidas-samba-og`, { waitUntil: 'networkidle' });
  await p.locator('[data-sizes] input:not(:disabled)').first().check({ force: true });
  await p.click('[data-add-cart]'); await p.waitForTimeout(600);
  await p.goto(`${B}/checkout`, { waitUntil: 'networkidle' });
  await p.waitForSelector('input[name=useBirthday]');
  await p.check('input[name=useBirthday]'); await p.waitForTimeout(600);
  await p.check('input[name=paymentMethod][value=card_demo]', { force: true });
  await p.click('[data-place]');
  await p.waitForURL('**/order?no=*');
  await p.waitForSelector('[data-pay] .ed-btn');
  await p.click('[data-pay] .ed-btn');
  await p.waitForSelector('dialog[open]');
  await p.locator('dialog[open] .dx-btn').last().click();
  await p.waitForTimeout(900);
  out.demoPaid = await p.textContent('[data-order-status]');
  out.demoToast = await toastText(p);
  out.demoSum = (await p.locator('.cx-sum').allTextContents()).join('');
  await shot(p, 'order-paid', { fullPage: true });

  // ---- บัญชี
  await p.goto(`${B}/account#orders`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(800);
  out.accOrders = await p.locator('[data-orders] .cx-row').count();
  out.accBookings = await p.locator('[data-bookings] .cx-row').count();
  out.accWish = await p.locator('[data-wishlist] .cx-wish__item').count();
  out.points = await p.textContent('[data-points]');
  out.birthdayStatus = await p.textContent('[data-birthday-status]');
  out.rewardButtons = await p.locator('[data-rewards] button').allTextContents();
  await shot(p, 'account', { fullPage: true });

  // ยกเลิกการจอง
  await p.locator('[data-bookings] button').first().click();
  await p.locator('dialog[open] .dx-btn').last().click();
  await p.waitForTimeout(800);
  out.bookingAfterCancel = await p.textContent('[data-bookings] .cx-status');

  // ---- มือถือ
  const m = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, storageState: await ctx.storageState() });
  const mp = await m.newPage(); watch(mp);
  await mp.goto(`${B}/product?slug=new-balance-550`, { waitUntil: 'networkidle' });
  await mp.locator('[data-sizes] input:not(:disabled)').first().check({ force: true });
  await mp.click('[data-add-cart]'); await mp.waitForTimeout(600);
  for (const [name, url] of [['m-cart', '/cart'], ['m-checkout', '/checkout'], ['m-order', out.orderUrl.replace(B, '')], ['m-account', '/account']]) {
    await mp.goto(B + url, { waitUntil: 'networkidle' }); await mp.waitForTimeout(500);
    out[`${name}-overflow`] = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    await mp.screenshot({ path: `${process.env.SHOT_DIR || require('os').tmpdir()}/p7-${name}.png`, fullPage: true });
  }
  out.errors = errs;
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
