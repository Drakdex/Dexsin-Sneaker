/**
 * public/assets/js/core/theme-boot.js — Phase 12.3 ตั้งธีมก่อนเบราว์เซอร์วาดหน้า (กันจอกระพริบสีตอนโหลด)
 * - classic script (ไม่ใช่ module) โหลดใน <head> ก่อน CSS · ไฟล์ภายนอก ไม่ใช่ inline script (CSP)
 * - อ่าน localStorage 'dx_theme' → <html data-theme="…"> · ค่าเสีย/อ่านไม่ได้ → purple-night (ธีมเดิม)
 * - รายชื่อธีมต้องตรงกับ js/core/theme.js และ css/editorial/tokens.css (ตรวจใน tests/unit/themes.test.js)
 * - หลังร้าน (admin) ไม่โหลดไฟล์นี้ → ใช้ธีมเดิมเสมอ
 */
(function () {
  var THEMES = { 'purple-night': '#050408', 'obsidian-luxe': '#09090B', 'ivory-editorial': '#F6F2EA' };
  var theme = 'purple-night';
  try {
    var saved = window.localStorage.getItem('dx_theme');
    if (saved && Object.prototype.hasOwnProperty.call(THEMES, saved)) theme = saved;
  } catch (e) { /* โหมดส่วนตัว / ปิด storage → ธีมเดิม */ }
  var root = document.documentElement;
  root.setAttribute('data-theme', theme);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEMES[theme]);
})();
