'use strict';

/**
 * server/controllers/catalog.controller.js
 * ---------------------------------------------------------------------------
 * GET /api/v1/catalog/home        ข้อมูลหน้าแรก
 * GET /api/v1/catalog/filters     ค่าสำหรับสร้างตัวกรอง
 * GET /api/v1/products            รายการสินค้า + ค้นหา/กรอง/เรียง/แบ่งหน้า
 * GET /api/v1/products/:slug      รายละเอียดสินค้า (404 ถ้าไม่พบหรือไม่ได้เปิดขาย)
 * GET /api/v1/brands              แบรนด์ที่เปิดใช้งาน
 * GET /api/v1/categories          หมวดหมู่ที่เปิดใช้งาน
 * GET /api/v1/settings/public     ค่าตั้งของร้านที่เปิดเผยได้ (is_public = 1)
 *
 * แยกจาก Express (รับ service เข้ามา) เพื่อให้ทดสอบได้โดยไม่ต้องมี MySQL
 */

const AppError = require('../utils/AppError');
const { ok, paginationMeta } = require('../utils/response');
const { crossCheckListQuery } = require('../validators/catalog');

function createCatalogController(service) {
  return {
    async home(req, res) {
      return ok(res, await service.home());
    },

    async filters(req, res) {
      return ok(res, await service.filters());
    },

    async listProducts(req, res) {
      const query = (req.valid && req.valid.query) || {};
      const errors = crossCheckListQuery(query);
      if (errors.length) throw AppError.validation(errors);
      const { items, meta } = await service.listProducts(query);
      return ok(res, items, { ...paginationMeta(meta), sort: meta.sort });
    },

    async getProduct(req, res) {
      const product = await service.getProduct(req.valid.params.slug);
      if (!product) throw AppError.notFound('ไม่พบสินค้านี้ หรือสินค้าหยุดจำหน่ายแล้ว', 'PRODUCT_NOT_FOUND');
      return ok(res, product);
    },

    async brands(req, res) {
      return ok(res, await service.brands());
    },

    async categories(req, res) {
      return ok(res, await service.categories());
    },

    async publicSettings(req, res) {
      return ok(res, await service.publicSettings());
    },
  };
}

module.exports = { createCatalogController };
