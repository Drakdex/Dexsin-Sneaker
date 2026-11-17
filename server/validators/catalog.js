'use strict';

/**
 * server/validators/catalog.js
 * ---------------------------------------------------------------------------
 * Schema ตรวจ query/params ของ API สินค้า (Phase 5)
 * ใช้คู่กับ middleware/validate.js — controller อ่านค่าจาก req.valid เท่านั้น
 *
 * ตัวอย่าง: /api/v1/products?q=dunk&brand=nike,adidas&size=42,42.5&color=white&in_stock=1&sort=price_asc&page=2
 */

const { v } = require('../utils/validator');
const { CATALOG_SORTS, COLOR_FAMILIES } = require('../config/constants');

const slugItem = () => v.string().max(120).slug();

const productListQuery = Object.freeze({
  q: v.string().max(80).label('คำค้นหา'),
  brand: v.array(slugItem(), { csv: true }).max(20).label('แบรนด์'),
  category: v.array(slugItem(), { csv: true }).max(10).label('หมวดหมู่'),
  model: v.string().max(100).label('รุ่น'),
  min_price: v.money().label('ราคาต่ำสุด'),
  max_price: v.money().label('ราคาสูงสุด'),
  size: v.array(v.number().min(30).max(50).precision(1), { csv: true }).max(16).label('ไซซ์'),
  color: v.array(v.enum(COLOR_FAMILIES), { csv: true }).max(COLOR_FAMILIES.length).label('สี'),
  in_stock: v.boolean().label('เฉพาะสินค้ามีของ'),
  on_sale: v.boolean().label('เฉพาะสินค้าลดราคา'),
  featured: v.boolean().label('รองเท้าแนะนำ'),
  best_seller: v.boolean().label('สินค้าขายดี'),
  new_arrival: v.boolean().label('สินค้าใหม่'),
  sort: v.enum(CATALOG_SORTS).default('featured').label('การเรียงลำดับ'),
  page: v.int().min(1).max(1000).default(1).label('หน้า'),
  limit: v.int().min(1).max(48).default(12).label('จำนวนต่อหน้า'),
});

const productSlugParams = Object.freeze({
  slug: v.string().max(220).slug().label('รหัสสินค้า').required(),
});

/** ตรวจความสัมพันธ์ระหว่าง field (หลังผ่าน schema แล้ว) */
function crossCheckListQuery(value) {
  const errors = [];
  if (value.min_price !== undefined && value.max_price !== undefined && value.min_price > value.max_price) {
    errors.push({ field: 'max_price', message: 'ราคาสูงสุดต้องไม่น้อยกว่าราคาต่ำสุด', location: 'query' });
  }
  return errors;
}

module.exports = { productListQuery, productSlugParams, crossCheckListQuery };
