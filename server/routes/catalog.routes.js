'use strict';

/**
 * server/routes/catalog.routes.js — API หน้าร้าน (Phase 5) อ่านอย่างเดียว ไม่ต้องเข้าสู่ระบบ
 * รายละเอียดแต่ละ endpoint ดู server/controllers/catalog.controller.js และ docs/API.md
 */

const express = require('express');
const db = require('../config/database');
const config = require('../config/env');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { createCatalogService } = require('../services/catalog.service');
const { createCatalogController } = require('../controllers/catalog.controller');
const { productListQuery, productSlugParams } = require('../validators/catalog');

const service = createCatalogService({
  query: (sql, params) => db.query(sql, params),
  timezone: config.db.timezone,
});
const catalog = createCatalogController(service);

const router = express.Router();

router.get('/catalog/home', asyncHandler(catalog.home));
router.get('/catalog/filters', asyncHandler(catalog.filters));
router.get('/products', validate({ query: productListQuery }), asyncHandler(catalog.listProducts));
router.get('/products/:slug', validate({ params: productSlugParams }), asyncHandler(catalog.getProduct));
router.get('/brands', asyncHandler(catalog.brands));
router.get('/categories', asyncHandler(catalog.categories));
router.get('/settings/public', asyncHandler(catalog.publicSettings));

module.exports = router;
