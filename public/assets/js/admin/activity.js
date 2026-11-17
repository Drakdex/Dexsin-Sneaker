/**
 * public/assets/js/admin/activity.js — /admin/activity บันทึกการทำงานของผู้ดูแล (Phase 8.1)
 *   GET /api/v1/admin/activity?page=&limit= (ใหม่สุดก่อน) · อ่านอย่างเดียว
 */

import { api } from '../core/api.js';
import { h, qs, render } from '../core/dom.js';
import { thaiDateTime } from '../core/commerce.js';
import { initAdmin, loadFailed, tableMessage, pager } from './shell.js';

/** ชื่อการกระทำภาษาไทย (action ที่ยังไม่อยู่ในรายการแสดงรหัสเดิม) */
export const ACTION_LABELS = Object.freeze({
  'payment.approve': 'อนุมัติการชำระเงิน',
  'payment.reject': 'ปฏิเสธหลักฐานการโอน',
  'order.cancel': 'ยกเลิกคำสั่งซื้อ',
  'order.refund': 'คืนเงินคำสั่งซื้อ',
  'admin.grant': 'ให้สิทธิ์ผู้ดูแล',
  'admin.revoke': 'ถอนสิทธิ์ผู้ดูแล',
  'order.status': 'เปลี่ยนสถานะคำสั่งซื้อ',
  'order.note': 'บันทึกหมายเหตุคำสั่งซื้อ',
  'booking.status': 'เปลี่ยนสถานะการจอง',
  'booking.complete': 'ลูกค้ารับสินค้าจากการจอง',
  'inventory.restock': 'เติมสต็อก',
  'inventory.adjust': 'ปรับยอดสต็อก',
  'product.create': 'เพิ่มสินค้า',
  'product.update': 'แก้ไขสินค้า',
  'color.create': 'เพิ่มสีสินค้า',
  'color.update': 'แก้ไขสีสินค้า',
  'variant.create': 'เพิ่มไซซ์ (SKU)',
  'variant.update': 'ตั้งค่าไซซ์ (SKU)',
  'image.upload': 'อัปโหลดรูปสินค้า',
  'image.primary': 'ตั้งรูปหลัก',
  'image.update': 'แก้คำอธิบายรูป',
  'image.reorder': 'เรียงรูปสินค้า',
  'image.delete': 'ลบรูปสินค้า',
  'brand.create': 'เพิ่มแบรนด์',
  'brand.update': 'แก้ไขแบรนด์',
  'brand.delete': 'ลบแบรนด์',
  'category.create': 'เพิ่มหมวดหมู่',
  'category.update': 'แก้ไขหมวดหมู่',
  'category.delete': 'ลบหมวดหมู่',
  'banner.create': 'เพิ่มแบนเนอร์',
  'banner.update': 'แก้ไขแบนเนอร์',
  'banner.delete': 'ลบแบนเนอร์',
  'member.suspend': 'ระงับบัญชีสมาชิก',
  'member.activate': 'เปิดบัญชีสมาชิก',
  'member.points': 'ปรับคะแนนสมาชิก',
  'promotion.create': 'เพิ่มโปรโมชั่น',
  'promotion.update': 'แก้ไขโปรโมชั่น',
  'promotion.delete': 'ลบโปรโมชั่น',
  'promotion.image': 'รูปโปรโมชั่น',
  'loyalty.create': 'เพิ่มเงื่อนไขคะแนน',
  'loyalty.update': 'แก้ไขเงื่อนไขคะแนน',
  'birthday.create': 'เพิ่มสิทธิ์วันเกิด',
  'birthday.update': 'แก้ไขสิทธิ์วันเกิด',
  'reward.create': 'เพิ่มของรางวัล',
  'reward.update': 'แก้ไขของรางวัล',
  'reward.delete': 'ลบของรางวัล',
  'redemption.approve': 'อนุมัติการแลกรางวัล',
  'redemption.fulfill': 'ส่งมอบของรางวัล',
  'redemption.cancel': 'ยกเลิกการแลก (คืนคะแนน)',
  'contact.update': 'อัปเดตข้อความติดต่อ',
  'setting.update': 'แก้ค่าตั้งร้าน',
  'page.create': 'เพิ่มเนื้อหาหน้าเกี่ยวกับเรา',
  'page.update': 'แก้เนื้อหาหน้าเกี่ยวกับเรา',
  'page.image': 'เปลี่ยนรูปเนื้อหาหน้าเกี่ยวกับเรา',
  'page.delete': 'ลบเนื้อหาหน้าเกี่ยวกับเรา',
  'team.create': 'เพิ่มทีมงาน',
  'team.update': 'แก้ข้อมูลทีมงาน',
  'team.photo': 'เปลี่ยนรูปทีมงาน',
  'team.delete': 'ลบทีมงาน',
});

const params = new URLSearchParams(window.location.search);
let page = Math.max(1, Number(params.get('page')) || 1);

function summary(item) {
  const d = item.details || {};
  const ref = d.orderNumber || d.bookingNumber || d.sku || d.name || d.title || d.email || d.code || d.ticket || (item.entityId !== null ? `#${item.entityId}` : '');
  const extra = d.reason || d.note || (d.from && d.to ? `${d.from} → ${d.to}` : '');
  return [h('span', {}, `${item.entityType} ${ref}`.trim()), extra ? [h('br'), h('small', { class: 'adm-muted' }, extra)] : null];
}

async function load() {
  const tbody = qs('[data-ac-rows]');
  tableMessage(tbody, 'กำลังโหลด…');
  try {
    const { data, meta } = await api.get('/api/v1/admin/activity', { query: { page, limit: 30 } });
    if (!data.length) tableMessage(tbody, 'ยังไม่มีบันทึก — การอนุมัติ แก้ไข และเปลี่ยนสถานะโดยผู้ดูแลจะแสดงที่นี่');
    else {
      render(tbody, data.map((x) => h('tr', {},
        h('td', {}, thaiDateTime(x.at)),
        h('td', {}, x.admin ? x.admin.name : 'บัญชีที่ถูกลบ'),
        h('td', {}, ACTION_LABELS[x.action] || x.action),
        h('td', {}, summary(x)),
        h('td', { class: 'adm-muted' }, x.ip || '–'))));
    }
    pager(qs('[data-ac-pager]'), meta, (p) => {
      page = p;
      history.replaceState(null, '', p > 1 ? `?page=${p}` : window.location.pathname);
      load();
    });
  } catch (error) { loadFailed(tbody, error, load); }
}

if (await initAdmin('activity')) await load();
