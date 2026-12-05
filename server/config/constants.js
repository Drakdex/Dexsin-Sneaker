'use strict';

/**
 * server/config/constants.js
 * ---------------------------------------------------------------------------
 * ค่าคงที่ของระบบที่ต้องตรงกับ ENUM ใน database/schema.sql
 * (มี unit test tests/unit/constants-schema.test.js ตรวจว่าตรงกันเสมอ)
 */

const freeze = (obj) => Object.freeze(obj);

const ROLES = freeze({ MEMBER: 'member', ADMIN: 'admin' });
const USER_STATUS = freeze({ ACTIVE: 'active', SUSPENDED: 'suspended' });

const PRODUCT_STATUS = freeze({ DRAFT: 'draft', ACTIVE: 'active', ARCHIVED: 'archived' });
const PRODUCT_GENDER = freeze(['men', 'women', 'unisex', 'kids']);

/** กลุ่มสีมาตรฐานสำหรับตัวกรอง (product_colors.color_family) */
const COLOR_FAMILIES = freeze([
  'black', 'white', 'grey', 'brown', 'beige', 'red', 'pink', 'orange',
  'yellow', 'green', 'blue', 'purple', 'multi',
]);

/** ตัวเลือกตัวกรอง Availability / การเรียงลำดับในหน้ารายการสินค้า */
const STOCK_STATUS = freeze(['in_stock', 'low_stock', 'out_of_stock']);
const CATALOG_SORTS = freeze(['newest', 'best_selling', 'price_asc', 'price_desc', 'featured']);

const ORDER_STATUS = freeze({
  PENDING_PAYMENT: 'pending_payment',
  PAID: 'paid',
  PROCESSING: 'processing',
  SHIPPED: 'shipped',
  DELIVERED: 'delivered',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  REFUNDED: 'refunded',
});

/** การเปลี่ยนสถานะคำสั่งซื้อที่อนุญาต (state machine) */
const ORDER_TRANSITIONS = freeze({
  pending_payment: freeze(['paid', 'cancelled']),
  paid: freeze(['processing', 'cancelled', 'refunded']),
  processing: freeze(['shipped', 'completed', 'cancelled', 'refunded']),
  shipped: freeze(['delivered', 'refunded']),
  delivered: freeze(['completed', 'refunded']),
  completed: freeze(['refunded']),
  cancelled: freeze([]),
  refunded: freeze([]),
});

const PAYMENT_STATUS = freeze({
  UNPAID: 'unpaid',
  PENDING_REVIEW: 'pending_review',
  PAID: 'paid',
  REJECTED: 'rejected',
  REFUNDED: 'refunded',
});

const PAYMENT_METHODS = freeze(['bank_transfer', 'promptpay', 'card_demo', 'pay_at_store']);
const PAYMENT_RECORD_STATUS = freeze(['pending', 'submitted', 'approved', 'rejected', 'refunded']);

const BOOKING_STATUS = freeze({
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  READY: 'ready',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
  NO_SHOW: 'no_show',
});

/** สถานะการจองที่ยังกันสต็อกไว้ */
const BOOKING_ACTIVE_STATUSES = freeze(['pending', 'confirmed', 'ready']);

const BOOKING_TRANSITIONS = freeze({
  pending: freeze(['confirmed', 'cancelled', 'expired']),
  confirmed: freeze(['ready', 'cancelled', 'expired', 'no_show']),
  ready: freeze(['completed', 'cancelled', 'no_show']),
  completed: freeze([]),
  cancelled: freeze([]),
  expired: freeze([]),
  no_show: freeze([]),
});

const INVENTORY_MOVEMENT_TYPES = freeze(['restock', 'adjustment', 'reserve', 'release', 'sale', 'return']);
const POINT_TRANSACTION_TYPES = freeze(['earn', 'redeem', 'birthday_bonus', 'adjust', 'expire', 'reversal']);
const REDEMPTION_STATUS = freeze(['pending', 'approved', 'fulfilled', 'cancelled']);
const CONTACT_STATUS = freeze(['new', 'in_progress', 'replied', 'closed']);
const CONTACT_TOPICS = freeze(['general', 'product', 'order', 'booking', 'payment', 'partnership', 'other']);
const DISCOUNT_TYPES = freeze(['percent', 'fixed']);

const MEDIA_CONTEXTS = freeze([
  'product', 'banner', 'promotion', 'reward', 'brand', 'category',
  'team', 'gallery', 'avatar', 'payment_slip', 'page',
]);

/** ไฟล์ที่อนุญาตให้ผู้ใช้อัปโหลด (ไม่รวม SVG เพราะฝังสคริปต์ได้) */
const UPLOAD_IMAGE_TYPES = freeze({
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
});

/** ตารางที่ต้องมีในฐานข้อมูล (ใช้โดย scripts/db-check.js) */
const EXPECTED_TABLES = freeze([
  'users', 'password_resets', 'addresses', 'media_files',
  'brands', 'categories', 'products', 'product_colors', 'sizes', 'product_variants', 'inventory',
  'inventory_movements', 'product_images', 'cart_items', 'wishlists',
  'promotions', 'promotion_targets', 'banners',
  'orders', 'order_items', 'order_status_history', 'promotion_usages', 'payments',
  'bookings', 'loyalty_rules', 'loyalty_accounts', 'point_transactions',
  'rewards', 'reward_redemptions', 'birthday_privileges', 'birthday_claims',
  'contacts', 'chat_conversations', 'chat_messages', 'chat_admin_presence', 'store_settings', 'team_members', 'page_sections', 'admin_activity_logs',
  'schema_migrations',
]);

const EXPECTED_VIEWS = freeze(['v_product_stock', 'v_variant_stock', 'v_product_catalog', 'v_sales_daily']);

/** เวอร์ชัน migration ล่าสุดที่โค้ดชุดนี้ต้องการ */
const REQUIRED_SCHEMA_VERSION = '003';

const PAGINATION = freeze({ DEFAULT_LIMIT: 12, MAX_LIMIT: 60 });

/** sql_mode ที่ทุก connection ต้องใช้ (strict — ไม่ยอมตัดข้อมูลหรือใส่ค่าศูนย์แทน error) */
const DB_SQL_MODE = [
  'STRICT_TRANS_TABLES',
  'NO_ZERO_IN_DATE',
  'NO_ZERO_DATE',
  'ERROR_FOR_DIVISION_BY_ZERO',
  'NO_ENGINE_SUBSTITUTION',
  'ONLY_FULL_GROUP_BY',
].join(',');

module.exports = {
  ROLES,
  USER_STATUS,
  PRODUCT_STATUS,
  PRODUCT_GENDER,
  COLOR_FAMILIES,
  STOCK_STATUS,
  CATALOG_SORTS,
  ORDER_STATUS,
  ORDER_TRANSITIONS,
  PAYMENT_STATUS,
  PAYMENT_METHODS,
  PAYMENT_RECORD_STATUS,
  BOOKING_STATUS,
  BOOKING_ACTIVE_STATUSES,
  BOOKING_TRANSITIONS,
  INVENTORY_MOVEMENT_TYPES,
  POINT_TRANSACTION_TYPES,
  REDEMPTION_STATUS,
  CONTACT_STATUS,
  CONTACT_TOPICS,
  DISCOUNT_TYPES,
  MEDIA_CONTEXTS,
  UPLOAD_IMAGE_TYPES,
  EXPECTED_TABLES,
  EXPECTED_VIEWS,
  REQUIRED_SCHEMA_VERSION,
  PAGINATION,
  DB_SQL_MODE,
};
