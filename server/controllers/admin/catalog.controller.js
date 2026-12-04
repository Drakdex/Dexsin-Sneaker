'use strict';

/**
 * server/controllers/admin/catalog.controller.js — สินค้า สี SKU สต็อก รูป แบรนด์ หมวดหมู่ แบนเนอร์ (Phase 8.4)
 * เส้นทางทั้งหมดดู server/routes/admin/index.js และ docs/API.md
 * route ที่อัปโหลดไฟล์ (multipart): ตรวจ body ด้วย validateObject หลัง multer · ถ้าบันทึกไม่สำเร็จ ลบไฟล์ที่เพิ่งเขียนทิ้งเสมอ
 */

const AppError = require('../../utils/AppError');
const { ok, created, paginationMeta } = require('../../utils/response');
const { validateObject } = require('../../utils/validator');
const { actor } = require('../../services/admin/audit');
const V = require('../../validators/admin');

function createAdminCatalogController({ products, taxonomy, removeFile = async () => {} }) {
  const id = (req) => req.valid.params.id;
  const body = (req) => req.valid.body;
  const paged = (res, { items, meta, ...rest }) => ok(res, Object.keys(rest).length ? { ...rest, items } : items, paginationMeta(meta));

  /** multipart: ตรวจช่องข้อความ → ทำงาน → ผิดพลาดเมื่อไหร่ลบไฟล์ที่อัปโหลดแล้ว */
  async function withFiles(req, schema, cross, work) {
    const files = req.uploadedFiles || [];
    try {
      const { value, errors } = validateObject(schema, req.body);
      const all = [...(errors || []), ...(cross && !errors ? cross(value) : [])];
      if (all.length) throw AppError.validation(all);
      return await work(value, files);
    } catch (error) {
      await Promise.all(files.map((f) => removeFile(f.filePath, 'public').catch(() => {})));
      throw error;
    }
  }

  const productCross = (req) => {
    const errors = V.crossCheckProduct(body(req));
    if (errors.length) throw AppError.validation(errors);
  };

  return {
    // ---------------------------------------------------------------- สินค้า
    async list(req, res) { return paged(res, await products.list(req.valid.query)); },
    async options(req, res) { return ok(res, await products.options()); },
    async detail(req, res) { return ok(res, await products.detail(id(req))); },
    async create(req, res) { productCross(req); return created(res, await products.create(body(req), actor(req))); },
    async update(req, res) { productCross(req); return ok(res, await products.update(id(req), body(req), actor(req))); },
    // 8.7 ลบถาวร (ไม่เคยขาย/จอง) หรือเก็บเข้าคลัง — server ตัดสินจากข้อมูลจริงเสมอ
    async deletionImpact(req, res) { return ok(res, await products.deletionImpact(id(req))); },
    async remove(req, res) { return ok(res, await products.remove(id(req), body(req) || {}, actor(req))); },
    async restore(req, res) { return ok(res, await products.restore(id(req), actor(req))); },

    async addColor(req, res) { return created(res, await products.addColor(id(req), body(req), actor(req))); },
    async updateColor(req, res) { return ok(res, await products.updateColor(id(req), body(req), actor(req))); },
    async addVariants(req, res) { return created(res, await products.addVariants(id(req), body(req), actor(req))); },
    async updateVariant(req, res) { return ok(res, { variant: await products.updateVariant(id(req), body(req), actor(req)) }); },

    // ---------------------------------------------------------------- สต็อก
    async restock(req, res) { return ok(res, { variant: await products.restock(id(req), body(req), actor(req)) }); },
    async adjust(req, res) { return ok(res, { variant: await products.adjust(id(req), body(req), actor(req)) }); },
    async stock(req, res) { return paged(res, await products.stockList(req.valid.query)); },
    async movements(req, res) { return paged(res, await products.movements(id(req), req.valid.query)); },

    // ---------------------------------------------------------------- รูปสินค้า
    async addImages(req, res) {
      const out = await withFiles(req, V.imageUploadBody, null, (v, files) => products.addImages(id(req), v, files, actor(req)));
      return created(res, out);
    },
    async setPrimary(req, res) { return ok(res, await products.setPrimary(id(req), actor(req))); },
    async updateImage(req, res) { return ok(res, await products.updateImage(id(req), body(req), actor(req))); },
    async reorder(req, res) { return ok(res, await products.reorder(id(req), body(req), actor(req))); },
    async removeImage(req, res) { return ok(res, await products.removeImage(id(req), actor(req))); },

    // ---------------------------------------------------------------- แบรนด์ / หมวดหมู่
    taxonomy: (kind) => ({
      async list(req, res) { return ok(res, await taxonomy[kind].list()); },
      async create(req, res) { await taxonomy[kind].create(body(req), actor(req)); return created(res, await taxonomy[kind].list()); },
      async update(req, res) { await taxonomy[kind].update(id(req), body(req), actor(req)); return ok(res, await taxonomy[kind].list()); },
      async remove(req, res) {
        const moved = await taxonomy[kind].remove(id(req), actor(req), { moveTo: req.valid.query.moveTo });
        return ok(res, await taxonomy[kind].list(), { moved });
      },
    }),
    // 8.8 รูปหมวดหมู่ (multipart ช่อง image) — บันทึกไม่สำเร็จ = ลบไฟล์ที่เพิ่งอัปโหลด
    async setCategoryImage(req, res) {
      const file = (req.uploadedFiles || [])[0] || null;
      try {
        return ok(res, await taxonomy.categories.setImage(id(req), file, actor(req)));
      } catch (error) {
        if (file) await removeFile(file.filePath, 'public').catch(() => {});
        throw error;
      }
    },
    async removeCategoryImage(req, res) { return ok(res, await taxonomy.categories.removeImage(id(req), actor(req))); },

    // ---------------------------------------------------------------- แบนเนอร์
    async banners(req, res) { return ok(res, await taxonomy.banners.list()); },
    async createBanner(req, res) {
      await withFiles(req, V.bannerBody, V.crossCheckBanner, (v, files) => taxonomy.banners.create(v, files[0], actor(req)));
      return created(res, await taxonomy.banners.list());
    },
    async updateBanner(req, res) {
      await withFiles(req, V.bannerBody, V.crossCheckBanner, (v, files) => taxonomy.banners.update(id(req), v, files[0] || null, actor(req)));
      return ok(res, await taxonomy.banners.list());
    },
    async removeBanner(req, res) { await taxonomy.banners.remove(id(req), actor(req)); return ok(res, await taxonomy.banners.list()); },
  };
}

module.exports = { createAdminCatalogController };
