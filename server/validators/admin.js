'use strict';

/**
 * server/validators/admin.js — Schema ของ API ผู้ดูแล (/api/v1/admin/*, Phase 8)
 * เพิ่มทีละขั้นย่อย: 8.1 ภาพรวม/บันทึกการทำงาน
 */

const { v } = require('../utils/validator');
const {
  ORDER_STATUS, PAYMENT_STATUS, BOOKING_STATUS, PRODUCT_STATUS, PRODUCT_GENDER, COLOR_FAMILIES, DISCOUNT_TYPES, CONTACT_STATUS, CONTACT_TOPICS,
} = require('../config/constants');
const { ORDER_NO, BOOKING_NO } = require('./commerce');

const page = () => v.int().min(1).max(10000).label('หน้า').default(1);
const limit = (max = 100, def = 30) => v.int().min(1).max(max).label('จำนวนต่อหน้า').default(def);
const search = () => v.string().max(80).label('คำค้นหา');
const reason = (label = 'เหตุผล', max = 200) => v.string().min(3).max(max).label(label).required();

// ---------------------------------------------------------------- 8.1
const activityQuery = Object.freeze({ page: page(), limit: limit(100, 30) });

// ---------------------------------------------------------------- 8.2 คำสั่งซื้อ / การชำระเงิน
const orderListQuery = Object.freeze({
  status: v.enum(Object.values(ORDER_STATUS)).label('สถานะคำสั่งซื้อ'),
  payment_status: v.enum(Object.values(PAYMENT_STATUS)).label('สถานะการชำระเงิน'),
  q: search(),
  from: v.date().label('ตั้งแต่วันที่'),
  to: v.date().label('ถึงวันที่'),
  page: page(),
  limit: limit(100, 20),
});
/** ตรวจข้ามช่อง: from ≤ to */
function crossCheckDateRange(query) {
  return query.from && query.to && query.from > query.to ? [{ field: 'to', message: 'วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม' }] : [];
}
const orderParams = Object.freeze({
  orderNumber: v.string().uppercase().pattern(ORDER_NO, 'เลขคำสั่งซื้อไม่ถูกต้อง').label('เลขคำสั่งซื้อ').required(),
});
const paymentParams = Object.freeze({ id: v.id().label('รายการชำระเงิน').required() });
const rejectBody = Object.freeze({ reason: reason('เหตุผลที่ปฏิเสธ') });
const cancelBody = Object.freeze({ reason: reason('เหตุผลที่ยกเลิก') });
/** 11.4 จัดการผู้ดูแลระบบ */
const adminGrantBody = Object.freeze({ email: v.string().email().max(191).label('อีเมลสมาชิก').required(), reason: reason('เหตุผลที่ให้สิทธิ์') });
const adminRevokeBody = Object.freeze({ reason: reason('เหตุผลที่ถอนสิทธิ์') });
/** 11.2 คืนเงินคำสั่งซื้อที่ชำระแล้ว · restock มีผลเฉพาะคำสั่งซื้อที่ส่งออกไปแล้ว */
const refundBody = Object.freeze({ reason: reason('เหตุผลที่คืนเงิน'), restock: v.boolean().label('รับสินค้าคืนเข้าสต็อก').default(false) });
const orderStatusBody = Object.freeze({
  to: v.enum(['processing', 'shipped', 'delivered', 'completed']).label('สถานะใหม่').required(),
  carrier: v.string().max(50).label('บริษัทขนส่ง'),
  trackingNumber: v.string().max(60).pattern(/^[A-Za-z0-9-]+$/, 'เลขพัสดุใช้ได้เฉพาะ A-Z, 0-9 และขีด').uppercase().label('เลขพัสดุ'),
  note: v.string().max(200).label('หมายเหตุ'),
});
const orderNoteBody = Object.freeze({ adminNote: v.string().max(500).multiline().label('หมายเหตุของร้าน').nullable() });

// ---------------------------------------------------------------- 8.3 การจอง
const bookingListQuery = Object.freeze({
  status: v.enum(Object.values(BOOKING_STATUS)).label('สถานะการจอง'),
  date: v.date().label('วันนัดรับ'),
  q: search(),
  page: page(),
  limit: limit(100, 30),
});
const bookingParams = Object.freeze({
  bookingNumber: v.string().uppercase().pattern(BOOKING_NO, 'เลขการจองไม่ถูกต้อง').label('เลขการจอง').required(),
});

// ---------------------------------------------------------------- 8.4 แคตตาล็อก
const idParams = Object.freeze({ id: v.id().label('รหัสรายการ').required() });
const productListQuery = Object.freeze({
  q: search(),
  brand_id: v.id().label('แบรนด์'),
  category_id: v.id().label('หมวดหมู่'),
  status: v.enum(Object.values(PRODUCT_STATUS)).label('สถานะสินค้า'),
  stock: v.enum(['low', 'out']).label('สต็อก'),
  page: page(),
  limit: limit(100, 20),
});
const productBody = Object.freeze({
  name: v.string().min(2).max(200).label('ชื่อสินค้า').required(),
  slug: v.string().max(220).slug().label('Slug (ลิงก์)').required(),
  brandId: v.id().label('แบรนด์').required(),
  categoryId: v.id().label('หมวดหมู่').required(),
  model: v.string().min(1).max(100).label('รุ่น / ซีรีส์').required(),
  modelCode: v.string().max(60).label('รหัสรุ่น').nullable(),
  material: v.string().max(255).label('วัสดุ').nullable(),
  gender: v.enum(PRODUCT_GENDER).label('เพศ').default('unisex'),
  shortDescription: v.string().max(300).label('คำอธิบายสั้น').nullable(),
  description: v.string().max(5000).multiline().label('รายละเอียด').nullable(),
  basePrice: v.money().min(1).label('ราคาปกติ').required(),
  salePrice: v.money().label('ราคาขาย').nullable(),
  shippingDaysMin: v.int().min(0).max(60).label('จัดส่งเร็วสุด (วัน)').default(1),
  shippingDaysMax: v.int().min(0).max(60).label('จัดส่งช้าสุด (วัน)').default(3),
  status: v.enum(Object.values(PRODUCT_STATUS)).label('สถานะ').default('draft'),
  isFeatured: v.boolean().label('สินค้าแนะนำ').default(false),
  isBestSeller: v.boolean().label('ขายดี (ปักหมุด)').default(false),
  isBookable: v.boolean().label('เปิดให้จองลองที่ร้าน').default(true),
  releasedAt: v.date().label('วันวางจำหน่าย').nullable(),
});
/** ตรวจข้ามช่องของสินค้า (ตรงกับ CHECK ใน schema) */
function crossCheckProduct(b) {
  const errors = [];
  if (b.salePrice !== undefined && b.salePrice !== null && b.salePrice >= b.basePrice) errors.push({ field: 'salePrice', message: 'ราคาขายต้องน้อยกว่าราคาปกติ (ไม่ลดราคาให้เว้นว่าง)' });
  if (b.shippingDaysMax < b.shippingDaysMin) errors.push({ field: 'shippingDaysMax', message: 'จัดส่งช้าสุดต้องไม่น้อยกว่าเร็วสุด' });
  return errors;
}
const colorBody = Object.freeze({
  name: v.string().min(1).max(100).label('ชื่อคู่สี').required(),
  code: v.string().min(2).max(10).pattern(/^[A-Za-z0-9]+$/, 'รหัสสีใช้ได้เฉพาะ A-Z และ 0-9').uppercase().label('รหัสสี (ใช้ใน SKU)').required(),
  hex: v.string().hexColor().label('สี swatch').nullable(),
  family: v.enum(COLOR_FAMILIES).label('กลุ่มสี (ตัวกรอง)').required(),
  sortOrder: v.int().min(0).max(999).label('ลำดับ').default(0),
});
const colorUpdateBody = Object.freeze({
  name: v.string().min(1).max(100).label('ชื่อคู่สี').required(),
  hex: v.string().hexColor().label('สี swatch').nullable(),
  family: v.enum(COLOR_FAMILIES).label('กลุ่มสี (ตัวกรอง)').required(),
  sortOrder: v.int().min(0).max(999).label('ลำดับ').default(0),
  isActive: v.boolean().label('เปิดขายสีนี้').required(),
});
const variantsBody = Object.freeze({
  sizeIds: v.array(v.id().label('ไซซ์')).min(1).max(40).label('ไซซ์').required(),
  initialStock: v.int().min(0).max(9999).label('สต็อกเริ่มต้นต่อไซซ์').default(0),
  lowStockThreshold: v.int().min(0).max(999).label('เกณฑ์แจ้งใกล้หมด').default(2),
});
const variantUpdateBody = Object.freeze({
  isActive: v.boolean().label('เปิดขายไซซ์นี้').required(),
  lowStockThreshold: v.int().min(0).max(999).label('เกณฑ์แจ้งใกล้หมด').required(),
});
const restockBody = Object.freeze({
  quantity: v.int().min(1).max(9999).label('จำนวนที่เติม').required(),
  note: v.string().max(200).label('หมายเหตุ (เช่น เลขใบรับของ)').nullable(),
});
const adjustBody = Object.freeze({
  quantityOnHand: v.int().min(0).max(99999).label('ยอดคงคลังที่นับได้').required(),
  note: reason('เหตุผลที่ปรับยอด'),
});
const stockListQuery = Object.freeze({ q: search(), stock: v.enum(['low', 'out', 'all']).label('สต็อก').default('low'), page: page(), limit: limit(200, 50) });
const movementsQuery = Object.freeze({ page: page(), limit: limit(100, 20) });
const imageUploadBody = Object.freeze({
  colorId: v.id().label('สี').nullable(),
  altText: v.string().max(200).label('คำอธิบายภาพ').nullable(),
});
const imageUpdateBody = Object.freeze({ altText: v.string().max(200).label('คำอธิบายภาพ').nullable() });
const imageOrderBody = Object.freeze({ imageIds: v.array(v.id()).min(1).max(100).label('ลำดับรูป').required() });

const taxonomyBody = Object.freeze({
  name: v.string().min(1).max(100).label('ชื่อ').required(),
  slug: v.string().max(120).slug().label('Slug (ลิงก์)').required(),
  description: v.string().max(1000).multiline().label('คำอธิบาย').nullable(),
  sortOrder: v.int().min(0).max(999).label('ลำดับ').default(0),
  isActive: v.boolean().label('เปิดใช้งาน').default(true),
});
const categoryBody = Object.freeze({ ...taxonomyBody, parentId: v.id().label('หมวดแม่').nullable() });
/** DELETE /admin/{brands,categories}/:id?moveTo= — ย้ายสินค้า/เงื่อนไขโปรโมชั่นไปรายการอื่นก่อนลบ (ไม่ส่ง = ลบได้เฉพาะที่ไม่มีการใช้งาน) */
const taxonomyRemoveQuery = Object.freeze({ moveTo: v.id().label('ย้ายสินค้าไปที่') });
/** 8.7 ลบสินค้า — ลบถาวรต้องพิมพ์ชื่อสินค้ายืนยัน (เก็บเข้าคลังไม่ต้อง) */
const productDeleteBody = Object.freeze({ confirmName: v.string().max(200).label('ชื่อสินค้าเพื่อยืนยัน').nullable() });
const bannerBody = Object.freeze({
  title: v.string().min(1).max(150).label('หัวข้อ').required(),
  subtitle: v.string().max(255).label('ข้อความรอง').nullable(),
  ctaLabel: v.string().max(50).label('ข้อความปุ่ม').nullable(),
  linkUrl: v.string().max(255).internalPath().label('ลิงก์').nullable(),
  placement: v.enum(['hero', 'promo_strip', 'category']).label('ตำแหน่ง').default('hero'),
  sortOrder: v.int().min(0).max(999).label('ลำดับ').default(0),
  isActive: v.boolean().label('เปิดแสดง').default(true),
  startsAt: v.datetime().label('เริ่มแสดง').nullable(),
  endsAt: v.datetime().label('สิ้นสุด').nullable(),
});
function crossCheckBanner(b) {
  return b.startsAt && b.endsAt && b.endsAt <= b.startsAt ? [{ field: 'endsAt', message: 'เวลาสิ้นสุดต้องหลังเวลาเริ่ม' }] : [];
}

// ---------------------------------------------------------------- 8.5 สมาชิก · โปรโมชั่น · คะแนน · รางวัล · ข้อความ
const memberListQuery = Object.freeze({
  q: search(),
  status: v.enum(['active', 'suspended']).label('สถานะบัญชี'),
  role: v.enum(['member', 'admin']).label('บทบาท'),
  page: page(),
  limit: limit(100, 30),
});
const memberStatusBody = Object.freeze({
  status: v.enum(['active', 'suspended']).label('สถานะบัญชี').required(),
  reason: reason('เหตุผล', 255),
});
const pointsBody = Object.freeze({
  points: v.int().min(-100000).max(100000).custom((x) => x !== 0, 'จำนวนคะแนนต้องไม่เป็น 0').label('คะแนน (+ เพิ่ม / − หัก)').required(),
  reason: reason('เหตุผล', 200),
});

const money = (label) => v.money().label(label);
const promotionListQuery = Object.freeze({
  q: search(),
  state: v.enum(['live', 'scheduled', 'ended', 'inactive', 'deleted']).label('สถานะ'),
  page: page(),
  limit: limit(100, 30),
});
const promotionBody = Object.freeze({
  name: v.string().min(2).max(150).label('ชื่อโปรโมชั่น').required(),
  description: v.string().max(1000).multiline().label('รายละเอียด').nullable(),
  code: v.string().min(3).max(40).pattern(/^[A-Za-z0-9_-]+$/, 'รหัสใช้ได้เฉพาะ A-Z 0-9 _ -').uppercase().label('รหัสส่วนลด').nullable(),
  discountType: v.enum(DISCOUNT_TYPES).label('ประเภทส่วนลด').required(),
  discountValue: money('มูลค่าส่วนลด').required(),
  maxDiscount: money('ลดสูงสุด').nullable(),
  minOrder: money('ยอดซื้อขั้นต่ำ').default(0),
  appliesTo: v.enum(['all', 'targets']).label('ใช้กับ').default('all'),
  categoryIds: v.array(v.id(), { csv: true }).max(50).label('หมวดหมู่ที่ร่วมรายการ').default([]),
  brandIds: v.array(v.id(), { csv: true }).max(50).label('แบรนด์ที่ร่วมรายการ').default([]),
  productIds: v.array(v.id(), { csv: true }).max(200).label('สินค้าที่ร่วมรายการ').default([]),
  startsAt: v.datetime().label('เริ่ม').required(),
  endsAt: v.datetime().label('สิ้นสุด').required(),
  usageLimitTotal: v.int().min(1).max(1000000).label('จำกัดสิทธิ์ทั้งหมด').nullable(),
  usageLimitPerUser: v.int().min(1).max(1000).label('จำกัดต่อคน').nullable(),
  showOnHomepage: v.boolean().label('แสดงหน้าแรก').default(false),
  isActive: v.boolean().label('เปิดใช้งาน').default(true),
});
function crossCheckPromotion(b) {
  const errors = [];
  if (b.discountValue !== undefined && !(b.discountValue > 0)) errors.push({ field: 'discountValue', message: 'มูลค่าส่วนลดต้องมากกว่า 0' });
  if (b.discountType === 'percent' && b.discountValue > 100) errors.push({ field: 'discountValue', message: 'ส่วนลดแบบเปอร์เซ็นต์ต้องไม่เกิน 100' });
  if (b.startsAt && b.endsAt && b.endsAt <= b.startsAt) errors.push({ field: 'endsAt', message: 'เวลาสิ้นสุดต้องหลังเวลาเริ่ม' });
  if (b.appliesTo === 'targets' && !(b.categoryIds.length + b.brandIds.length + b.productIds.length)) {
    errors.push({ field: 'appliesTo', message: 'เลือกหมวด แบรนด์ หรือสินค้าที่ร่วมรายการอย่างน้อย 1 รายการ' });
  }
  return errors;
}

const loyaltyRuleBody = Object.freeze({
  name: v.string().min(2).max(100).label('ชื่อเงื่อนไข').required(),
  amountPerPoint: v.money().min(0.01).label('ยอดซื้อกี่บาทต่อ 1 คะแนน').required(),
  multiplier: v.number().min(0.01).max(99.99).precision(2).label('ตัวคูณคะแนน').default(1),
  minOrderAmount: money('ยอดซื้อขั้นต่ำที่ได้คะแนน').default(0),
  pointsExpiryDays: v.int().min(1).max(3650).label('คะแนนหมดอายุ (วัน)').nullable(),
  isActive: v.boolean().label('เปิดใช้งาน').default(true),
  startsAt: v.datetime().label('เริ่ม').nullable(),
  endsAt: v.datetime().label('สิ้นสุด').nullable(),
});
const birthdayBody = Object.freeze({
  name: v.string().min(2).max(150).label('ชื่อสิทธิ์').required(),
  description: v.string().max(500).label('คำอธิบาย').nullable(),
  validScope: v.enum(['birth_day', 'birth_week', 'birth_month']).label('ช่วงที่ใช้สิทธิ์ได้').default('birth_month'),
  discountType: v.enum(DISCOUNT_TYPES).label('ประเภทส่วนลด').nullable(),
  discountValue: money('มูลค่าส่วนลด').nullable(),
  maxDiscount: money('ลดสูงสุด').nullable(),
  minOrderAmount: money('ยอดซื้อขั้นต่ำ').default(0),
  bonusPoints: v.int().min(0).max(100000).label('โบนัสคะแนน').default(0),
  stackableWithPromo: v.boolean().label('ใช้ร่วมกับรหัสส่วนลดได้').default(false),
  isActive: v.boolean().label('เปิดใช้งาน').default(true),
});
function crossCheckBirthday(b) {
  const errors = [];
  const hasDiscount = b.discountType && b.discountValue > 0;
  if (b.discountType && !(b.discountValue > 0)) errors.push({ field: 'discountValue', message: 'ระบุมูลค่าส่วนลด (หรือเลือก "ไม่มีส่วนลด")' });
  if (b.discountType === 'percent' && b.discountValue > 100) errors.push({ field: 'discountValue', message: 'ส่วนลดแบบเปอร์เซ็นต์ต้องไม่เกิน 100' });
  if (!hasDiscount && !(b.bonusPoints > 0)) errors.push({ field: 'bonusPoints', message: 'ต้องมีส่วนลดหรือโบนัสคะแนนอย่างน้อย 1 อย่าง' });
  return errors;
}
const rewardBody = Object.freeze({
  name: v.string().min(2).max(150).label('ชื่อของรางวัล').required(),
  description: v.string().max(1000).multiline().label('รายละเอียด').nullable(),
  rewardType: v.enum(['item', 'coupon']).label('ประเภท').required(),
  pointsRequired: v.int().min(1).max(10000000).label('คะแนนที่ใช้แลก').required(),
  couponDiscountType: v.enum(DISCOUNT_TYPES).label('ประเภทส่วนลดของคูปอง').nullable(),
  couponDiscountValue: money('มูลค่าคูปอง').nullable(),
  couponValidDays: v.int().min(1).max(3650).label('คูปองใช้ได้ (วัน)').nullable(),
  couponMinOrder: money('ยอดซื้อขั้นต่ำของคูปอง').nullable(),
  stockQuantity: v.int().min(0).max(1000000).label('จำนวนของรางวัล').nullable(),
  perUserLimit: v.int().min(1).max(1000).label('แลกได้ต่อคน').nullable(),
  sortOrder: v.int().min(0).max(999).label('ลำดับ').default(0),
  isActive: v.boolean().label('เปิดให้แลก').default(true),
  startsAt: v.datetime().label('เริ่ม').nullable(),
  endsAt: v.datetime().label('สิ้นสุด').nullable(),
});
function crossCheckReward(b) {
  const errors = [];
  if (b.rewardType === 'coupon') {
    if (!b.couponDiscountType) errors.push({ field: 'couponDiscountType', message: 'เลือกประเภทส่วนลดของคูปอง' });
    if (!(b.couponDiscountValue > 0)) errors.push({ field: 'couponDiscountValue', message: 'ระบุมูลค่าคูปอง' });
    if (b.couponDiscountType === 'percent' && b.couponDiscountValue > 100) errors.push({ field: 'couponDiscountValue', message: 'ไม่เกิน 100%' });
    if (!b.couponValidDays) errors.push({ field: 'couponValidDays', message: 'ระบุจำนวนวันที่คูปองใช้ได้' });
  }
  if (b.startsAt && b.endsAt && b.endsAt <= b.startsAt) errors.push({ field: 'endsAt', message: 'เวลาสิ้นสุดต้องหลังเวลาเริ่ม' });
  return errors;
}
const redemptionListQuery = Object.freeze({
  status: v.enum(['pending', 'approved', 'fulfilled', 'cancelled']).label('สถานะ'),
  q: search(),
  page: page(),
  limit: limit(100, 30),
});
const redemptionActionBody = Object.freeze({
  action: v.enum(['approve', 'fulfill', 'cancel']).label('การดำเนินการ').required(),
  note: v.string().max(255).label('หมายเหตุ').nullable(),
});

const contactListQuery = Object.freeze({
  status: v.enum(CONTACT_STATUS).label('สถานะ'),
  topic: v.enum(CONTACT_TOPICS).label('หัวข้อ'),
  q: search(),
  page: page(),
  limit: limit(100, 30),
});
const contactUpdateBody = Object.freeze({
  status: v.enum(CONTACT_STATUS).label('สถานะ').required(),
  adminReply: v.string().max(3000).multiline().label('บันทึกการตอบกลับ').nullable(),
  sendEmail: v.boolean().label('ส่งคำตอบทางอีเมล').default(false), // 11.1
});

// ---------------------------------------------------------------- 8.6 ตั้งค่าร้าน · เนื้อหา About
/** values (object key → ค่า) ตรวจรายช่องใน store-settings.service (whitelist + ชนิดของแต่ละ key) */
const settingsBody = Object.freeze({ confirmDisableDemo: v.boolean().label('ยืนยันปิดโหมดจำลอง').default(false) });
const sectionBody = Object.freeze({
  sectionKey: v.enum(['history', 'origin', 'concept', 'highlight', 'gallery']).label('ประเภทเนื้อหา').required(),
  title: v.string().max(200).label('หัวข้อ').nullable(),
  body: v.string().max(5000).multiline().label('เนื้อหา').nullable(),
  sortOrder: v.int().min(0).max(999).label('ลำดับ').default(0),
  isActive: v.boolean().label('แสดงบนหน้าเว็บ').default(true),
});
const teamBody = Object.freeze({
  name: v.string().min(1).max(150).label('ชื่อ').required(),
  roleTitle: v.string().min(1).max(100).label('ตำแหน่ง').required(),
  bio: v.string().max(500).multiline().label('แนะนำตัว').nullable(),
  sortOrder: v.int().min(0).max(999).label('ลำดับ').default(0),
  isActive: v.boolean().label('แสดงบนหน้าเว็บ').default(true),
});

// ---------------------------------------------------------------- 9 รายงาน
/** ตรวจ from ≤ to และความยาวช่วงใน reports.service.range() (422 ตาม field) */
const reportQuery = Object.freeze({
  preset: v.enum(['7d', '14d', '30d', '90d', 'this_month', 'last_month', 'this_year']).label('ช่วงเวลา'),
  from: v.date().label('ตั้งแต่วันที่'),
  to: v.date().label('ถึงวันที่'),
  group: v.enum(['day', 'week', 'month']).label('การจัดกลุ่ม'),
});

module.exports = {
  reportQuery,
  settingsBody, sectionBody, teamBody,
  memberListQuery, memberStatusBody, pointsBody,
  promotionListQuery, promotionBody, crossCheckPromotion,
  loyaltyRuleBody, birthdayBody, crossCheckBirthday, rewardBody, crossCheckReward,
  redemptionListQuery, redemptionActionBody, contactListQuery, contactUpdateBody,
  page, limit, search, reason,
  activityQuery,
  orderListQuery, crossCheckDateRange, orderParams, paymentParams, rejectBody, cancelBody, refundBody, adminGrantBody, adminRevokeBody, orderStatusBody, orderNoteBody,
  bookingListQuery, bookingParams,
  idParams, productListQuery, productBody, crossCheckProduct, colorBody, colorUpdateBody, variantsBody, variantUpdateBody,
  restockBody, adjustBody, stockListQuery, movementsQuery, imageUploadBody, imageUpdateBody, imageOrderBody,
  taxonomyBody, categoryBody, taxonomyRemoveQuery, productDeleteBody, bannerBody, crossCheckBanner,
};
