'use strict';

/**
 * server/validators/commerce.js — Schema ของ API ตะกร้า · สั่งซื้อ · จอง · รางวัล (Phase 7)
 */

const { v } = require('../utils/validator');

// เลขที่ระบบสร้าง: DX/BK + วันที่ 6 หลัก + 5 ตัวสุ่ม · ข้อมูลตัวอย่าง (database/demo.sql) ใช้ DX-DEMO-0001 / BK-DEMO-0001
// ต้องรับรูปแบบ demo ด้วย ไม่เช่นนั้นเปิดคำสั่งซื้อ/การจองตัวอย่างไม่ได้ (422) ทั้งฝั่งสมาชิกและหลังร้าน
const ORDER_NO = /^(?:DX\d{6}[A-Z0-9]{5}|DX-DEMO-\d{4})$/;
const BOOKING_NO = /^(?:BK\d{6}[A-Z0-9]{5}|BK-DEMO-\d{4})$/;
const promoCode = () => v.string().max(40).pattern(/^[A-Za-z0-9_-]+$/, 'รหัสส่วนลดมีอักขระที่ไม่ถูกต้อง').uppercase().label('รหัสส่วนลด').nullable();

const cartAddBody = Object.freeze({
  variantId: v.id().label('ตัวเลือกสินค้า').required(),
  quantity: v.int().min(1).max(10).label('จำนวน').default(1),
});
const cartQtyBody = Object.freeze({ quantity: v.int().min(1).max(10).label('จำนวน').required() });
const itemParams = Object.freeze({ id: v.id().label('รายการในตะกร้า').required() });

const wishlistBody = Object.freeze({ productId: v.id().label('สินค้า').required() });
const productParams = Object.freeze({ productId: v.id().label('สินค้า').required() });

const quoteBody = Object.freeze({
  promoCode: promoCode(),
  useBirthday: v.boolean().label('สิทธิ์วันเกิด').default(false),
});
const placeOrderBody = Object.freeze({
  addressId: v.id().label('ที่อยู่จัดส่ง').required(),
  promoCode: promoCode(),
  useBirthday: v.boolean().label('สิทธิ์วันเกิด').default(false),
  paymentMethod: v.enum(['bank_transfer', 'promptpay', 'card_demo']).label('ช่องทางชำระเงิน').required(),
  note: v.string().max(500).multiline().label('หมายเหตุ').nullable(),
});
const orderParams = Object.freeze({
  orderNumber: v.string().uppercase().pattern(ORDER_NO, 'เลขคำสั่งซื้อไม่ถูกต้อง').label('เลขคำสั่งซื้อ').required(),
});
const slipBody = Object.freeze({
  transferReference: v.string().max(100).label('เลขอ้างอิงการโอน').nullable(),
  transferredAt: v.datetime().label('วันเวลาที่โอน').required(),
});

const bookingBody = Object.freeze({
  variantId: v.id().label('ตัวเลือกสินค้า').required(),
  quantity: v.int().min(1).max(5).label('จำนวน').default(1),
  pickupDate: v.date().label('วันนัดรับ').required(),
  pickupTime: v.time().label('เวลานัดรับ').required(),
  note: v.string().max(500).multiline().label('หมายเหตุ').nullable(),
});
const bookingParams = Object.freeze({
  bookingNumber: v.string().uppercase().pattern(BOOKING_NO, 'เลขการจองไม่ถูกต้อง').label('เลขการจอง').required(),
});
const rewardParams = Object.freeze({ id: v.id().label('ของรางวัล').required() });

module.exports = {
  cartAddBody, cartQtyBody, itemParams, wishlistBody, productParams, quoteBody, placeOrderBody,
  orderParams, slipBody, bookingBody, bookingParams, rewardParams, ORDER_NO, BOOKING_NO,
};
