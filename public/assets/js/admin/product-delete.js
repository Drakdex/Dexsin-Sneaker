/**
 * public/assets/js/admin/product-delete.js — Phase 8.7 ลบสินค้า / เก็บเข้าคลัง / นำกลับ (ใช้ทั้งหน้ารายการและหน้าแก้สินค้า)
 *   GET    /api/v1/admin/products/:id/deletion-impact   ผลกระทบจริง + server บอกว่าจะ "ลบถาวร" หรือ "เก็บเข้าคลัง"
 *   DELETE /api/v1/admin/products/:id  { confirmName }  server ตัดสินใหม่ใน transaction (ไม่เชื่อค่าจากหน้าเว็บ)
 *   POST   /api/v1/admin/products/:id/restore           เก็บเข้าคลัง → ฉบับร่าง
 * เคยมีคำสั่งซื้อ/การจอง = ลบถาวรไม่ได้ (ประวัติคำสั่งซื้อต้องอยู่ครบ) → เก็บเข้าคลัง: ซ่อนจากหน้าร้านทันที
 */

import { api } from '../core/api.js';
import { h, formatNumber } from '../core/dom.js';
import { toast, confirmModal } from '../core/ui.js';
import { openFormDialog } from './form-ui.js';

function impactList(impact, action) {
  const n = formatNumber;
  const rows = [
    ['คำสั่งซื้อที่มีสินค้านี้', impact.orders, 'ยังอยู่ครบ ไม่ถูกลบ'],
    ['การจองทั้งหมด', impact.bookings, impact.openBookings ? `ยังเปิดอยู่ ${n(impact.openBookings)} รายการ — ดำเนินการต่อได้ตามปกติ` : null],
    ['ลูกค้าที่มีในตะกร้า', impact.carts, action === 'delete' ? 'จะถูกนำออกจากตะกร้า' : 'ขึ้นว่า "ไม่พร้อมขาย" สั่งซื้อไม่ได้'],
    ['อยู่ในรายการโปรด', impact.wishlists, action === 'delete' ? 'จะถูกนำออก' : 'ขึ้นว่า "ไม่พร้อมขาย"'],
    ['โปรโมชั่นที่ผูกกับสินค้านี้', impact.promotions, action === 'delete' ? 'นำสินค้าออกจากเงื่อนไข (โปรโมชั่นยังอยู่)' : null],
    ['สต็อกคงเหลือ', impact.stockOnHand, action === 'delete' ? 'ข้อมูลสต็อกจะถูกลบ' : 'เก็บไว้ตามเดิม'],
    ['SKU (สี × ไซซ์) / รูปภาพ', `${n(impact.variants)} / ${n(impact.images)}`, action === 'delete' ? 'จะถูกลบพร้อมไฟล์รูป' : null],
  ];
  return h('ul', { class: 'adm-impact is-full', 'aria-label': 'ผลกระทบ' },
    rows.filter(([, v]) => v !== 0).map(([label, value, note]) => h('li', {},
      h('span', {}, label), h('strong', {}, typeof value === 'number' ? n(value) : value),
      note ? h('small', { class: 'adm-muted' }, note) : null)));
}

/**
 * เปิดกล่องยืนยัน → คืน { result: 'deleted' | 'archived', product } หรือ null ถ้ายกเลิก
 */
export async function deleteProduct(productId) {
  let info;
  try {
    info = (await api.get(`/api/v1/admin/products/${productId}/deletion-impact`)).data;
  } catch (error) {
    toast({ type: 'error', title: 'ตรวจสอบข้อมูลก่อนลบไม่สำเร็จ', message: error.message, timeout: 8000 });
    return null;
  }
  const { product: p, impact, action } = info;
  const url = `/api/v1/admin/products/${p.id}`;
  if (action === 'archive' && p.status === 'archived') {
    toast({ type: 'info', title: 'สินค้านี้อยู่ในคลังแล้ว', message: 'มีประวัติคำสั่งซื้อหรือการจอง จึงลบถาวรไม่ได้ — ไม่แสดงในหน้าร้านอยู่แล้ว', timeout: 8000 });
    return null;
  }
  if (action === 'archive') {
    const res = await openFormDialog({
      title: `ลบสินค้า ${p.name}?`,
      intro: 'สินค้านี้มีประวัติคำสั่งซื้อหรือการจอง จึงลบถาวรไม่ได้ — ระบบจะ "เก็บเข้าคลัง" แทน: ซ่อนจากหน้าร้านทันที ประวัติคำสั่งซื้อ รายงาน และสต็อกยังอยู่ครบ นำกลับได้ภายหลัง',
      fields: [impactList(impact, 'archive')],
      submitText: 'เก็บเข้าคลัง',
      danger: true,
      onSubmit: () => api.del(url, { body: {} }),
    });
    return res ? res.data : null;
  }
  const res = await openFormDialog({
    title: `ลบสินค้า ${p.name} ถาวร?`,
    intro: 'สินค้านี้ยังไม่เคยมีคำสั่งซื้อหรือการจอง จึงลบถาวรได้ — ข้อมูลสินค้า สี ไซซ์ สต็อก และรูปจะถูกลบ กู้คืนไม่ได้',
    fields: [
      impactList(impact, 'delete'),
      { name: 'confirmName', label: `พิมพ์ชื่อสินค้า "${p.name}" เพื่อยืนยัน`, required: true, maxlength: 200, full: true },
    ],
    submitText: 'ลบถาวร',
    danger: true,
    onSubmit: (v) => api.del(url, { body: { confirmName: v.confirmName } }),
  });
  return res ? res.data : null;
}

/** นำกลับจากคลัง → ฉบับร่าง (ต้องเปิดขายเองอีกครั้ง) */
export async function restoreProduct(product) {
  if (!(await confirmModal({ title: `นำ ${product.name} กลับจากคลัง?`, message: 'สินค้าจะกลับมาเป็น "ฉบับร่าง" — ยังไม่แสดงหน้าร้านจนกว่าจะเปลี่ยนเป็นเปิดขาย', confirmText: 'นำกลับ' }))) return null;
  try {
    return (await api.post(`/api/v1/admin/products/${product.id}/restore`)).data;
  } catch (error) {
    toast({ type: 'error', title: 'นำกลับไม่สำเร็จ', message: error.message, timeout: 8000 });
    return null;
  }
}

export function deletedToast(r) {
  if (r.result === 'deleted') toast({ type: 'success', title: `ลบ ${r.product.name} ถาวรแล้ว` });
  else toast({ type: 'success', title: `เก็บ ${r.product.name} เข้าคลังแล้ว`, message: 'ไม่แสดงในหน้าร้าน · ประวัติคำสั่งซื้อยังอยู่ครบ' });
}
