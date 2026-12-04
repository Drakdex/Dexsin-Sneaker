# สร้างโครงหน้าร้าน Editorial (header / drawer / curtain / footer) ให้ทุกหน้าใช้เหมือนกัน
NAV = [('/home','หน้าแรก'),('/shop','สินค้าทั้งหมด'),('/shop?new_arrival=1&amp;sort=newest','มาใหม่'),('/shop?best_seller=1&amp;sort=best_selling','ขายดี'),('/shop?on_sale=1','ลดราคา')]
def head(title, desc, page_css, js):
    css = ''.join(f'  <link rel="stylesheet" href="{c}">\n' for c in ['/assets/css/editorial/tokens.css','/assets/css/editorial/editorial.css','/assets/css/editorial/store.css'] + ([page_css] if page_css else []))
    return f'''<!DOCTYPE html>
<html lang="th" class="ed">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#050408">
  <script src="/assets/js/core/theme-boot.js"></script>
  <meta name="description" content="{desc}">
  <title>{title}</title>
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/images/brand/favicon-32.png">
  <link rel="apple-touch-icon" href="/assets/images/brand/apple-touch-icon.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@300;400;500;600&amp;family=Prompt:wght@300;400;500;600;700;800&amp;display=swap">
{css}  <script type="module" src="{js}"></script>
</head>
'''
def header(current):
    def link(h,t,cls=''):
        cur = ' aria-current="page"' if h==current else ''
        return f'<a href="{h}"{cur} data-cinematic>{t}</a>'
    nav = '\n        '.join(link(h,t) for h,t in NAV)
    dnav = '\n      '.join(link(h,t) for h,t in NAV)
    logo_cur = ' aria-current="page"' if current=='/home' else ''
    return f'''<body>
  <a class="ed-skip" href="#main">ข้ามไปเนื้อหาหลัก</a>
  <div class="ed-curtain" aria-hidden="true"><img class="ed-curtain__mark" src="/assets/images/brand/mark-shoe.png" width="277" height="255" alt=""></div>

  <header class="ed-header">
    <div class="ed-wrap ed-header__inner">
      <a class="ed-header__logo" href="/home"{logo_cur} data-cinematic>
        <picture>
          <source srcset="/assets/images/brand/logo-light.webp" type="image/webp">
          <img src="/assets/images/brand/logo-light.png" width="1200" height="405" alt="Dexsin Sneaker หน้าแรก">
        </picture>
      </a>
      <nav class="ed-nav" aria-label="เมนูหลัก">
        {nav}
      </nav>
      <div class="ed-header__tools">
        <a class="ed-iconbtn" href="/shop" aria-label="ค้นหาสินค้า" data-cinematic><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></a>
        <a class="ed-iconbtn ed-bag" href="/cart" data-cart-link aria-label="ตะกร้าสินค้า"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M5.5 8.5h13l-1 11.5h-11z"/><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5"/></svg><span class="ed-bag__count" data-cart-count hidden></span></a>
        <a class="ed-iconbtn ed-account" href="/login" data-account-link aria-label="เข้าสู่ระบบ"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c1.2-3.6 4-5.5 7-5.5s5.8 1.9 7 5.5"/></svg><span class="ed-account__initial" data-account-initial hidden></span></a>
        <button class="ed-iconbtn ed-menu-btn" type="button" data-drawer-toggle aria-controls="ed-drawer" aria-expanded="false" aria-label="เปิดเมนู"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4 8h16M4 16h16"/></svg></button>
      </div>
    </div>
    <span class="ed-progress" aria-hidden="true"></span>
  </header>
  <div class="ed-drawer" id="ed-drawer">
    <nav aria-label="เมนูมือถือ">
      {dnav}
      <a href="/cart">ตะกร้า</a>
      <a href="/login" data-account-drawer>เข้าสู่ระบบ</a>
    </nav>
    <p class="ed-caption">Welcome to the Future of Sneakers</p>
  </div>

'''
FOOTER = '''
  <footer class="ed-footer">
    <div class="ed-wrap ed-footer__grid">
      <div class="ed-footer__brand">
        <picture>
          <source srcset="/assets/images/brand/logo-light.webp" type="image/webp">
          <img src="/assets/images/brand/logo-light.png" width="1200" height="405" alt="Dexsin Sneaker" loading="lazy">
        </picture>
        <p class="ed-caption" data-store-tagline>Welcome to the Future of Sneakers</p>
      </div>
      <nav class="ed-footer__col" aria-labelledby="f-cat">
        <h2 id="f-cat">หมวดหมู่</h2>
        <ul data-footer-categories><li><a href="/shop">สินค้าทั้งหมด</a></li></ul>
      </nav>
      <nav class="ed-footer__col" aria-labelledby="f-browse">
        <h2 id="f-browse">เลือกดู</h2>
        <ul>
          <li><a href="/shop?new_arrival=1&amp;sort=newest">มาใหม่</a></li>
          <li><a href="/shop?best_seller=1&amp;sort=best_selling">ขายดี</a></li>
          <li><a href="/shop?on_sale=1">ลดราคา</a></li>
          <li><a href="/about">เกี่ยวกับเรา</a></li>
          <li><a href="/contact">ติดต่อเรา</a></li>
          <li><a href="/?intro=1">ดูอินโทรอีกครั้ง</a></li>
        </ul>
      </nav>
      <div class="ed-footer__col" data-store-contact-wrap hidden>
        <h2>ติดต่อร้าน</h2>
        <ul data-store-contact></ul>
      </div>
    </div>
    <p class="ed-footer__word" aria-hidden="true"></p>
    <div class="ed-wrap ed-footer__base">
      <small class="ed-meta">© <span data-year>2026</span> Dexsin Sneaker</small>
      <small class="ed-meta">ภาพสินค้าเป็นภาพวาดแทน จนกว่าร้านจะอัปโหลดภาพถ่ายจริง</small>
    </div>
  </footer>
</body>
</html>
'''
def page(path, title, desc, page_css, js, current, main):
    # utf-8 + LF เสมอ (Windows ค่าเริ่มต้นเป็น cp874/cp1252 → ภาษาไทยเสีย)
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(head(title, desc, page_css, js) + header(current) + main + FOOTER)

# ---------------------------------------------------------------- แผงผู้ดูแล (Phase 8)
# หน้า public/admin/*.html — header แอดมิน + เมนูข้าง (สร้างโดย assets/js/admin/shell.js จากรายการเดียว)
# <main> ซ่อนไว้จนกว่า shell.js ตรวจว่าเป็น admin · ข้อมูลจริงมาจาก /api/v1/admin/* ที่ตรวจ requireAdmin ทุก route
ADMIN_CSS = ['/assets/css/editorial/tokens.css', '/assets/css/editorial/editorial.css', '/assets/css/editorial/store.css',
             '/assets/css/pages/commerce.css', '/assets/css/pages/admin.css']
def admin_page(path, title, js, main):
    css = ''.join(f'  <link rel="stylesheet" href="{c}">\n' for c in ADMIN_CSS)
    html = f'''<!DOCTYPE html>
<html lang="th" class="ed adm-root">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#060607">
  <meta name="robots" content="noindex, nofollow">
  <title>{title} — Dexsin Admin</title>
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/images/brand/favicon-32.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@300;400;500;600&amp;family=Prompt:wght@300;400;500;600;700;800&amp;display=swap">
{css}  <script type="module" src="{js}"></script>
</head>
<body class="adm">
  <a class="ed-skip" href="#main">ข้ามไปเนื้อหาหลัก</a>
  <header class="adm-header">
    <a class="adm-header__logo" href="/admin/">
      <img src="/assets/images/brand/logo-light.png" width="1200" height="405" alt="Dexsin Sneaker — แผงผู้ดูแล">
      <span class="adm-header__tag">Admin</span>
    </a>
    <div class="adm-header__tools">
      <a class="ed-link" href="/home">ไปหน้าร้าน</a>
      <span class="adm-header__user" data-admin-user></span>
      <button class="ed-link" type="button" data-admin-logout>ออกจากระบบ</button>
      <button class="ed-iconbtn adm-menu-btn" type="button" data-admin-menu aria-controls="adm-nav" aria-expanded="false" aria-label="เปิดเมนูผู้ดูแล"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4 8h16M4 16h16"/></svg></button>
    </div>
  </header>
  <div class="adm-layout">
    <nav class="adm-nav" id="adm-nav" aria-label="เมนูผู้ดูแล" data-admin-nav></nav>
    <p class="adm-gate" data-admin-gate role="status">กำลังตรวจสอบสิทธิ์ผู้ดูแล…</p>
{main}  </div>
</body>
</html>
'''
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(html)
