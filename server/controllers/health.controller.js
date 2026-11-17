'use strict';

/**
 * server/controllers/health.controller.js
 * ---------------------------------------------------------------------------
 * GET /api/v1/health
 *   200 { success: true,  data: { status: 'ok', ... } }        ฐานข้อมูลพร้อม + schema ถูกเวอร์ชัน
 *   503 { success: false, data: { status: 'degraded', ... } }  เชื่อมต่อ DB ไม่ได้ หรือ schema ไม่ใช่เวอร์ชันที่ต้องการ
 *
 * ใน production จะไม่เปิดเผยเวอร์ชันฐานข้อมูล/Node.js และข้อความ error ภายใน
 */

/**
 * @param {object} deps
 * @param {() => Promise<object>} deps.getDatabaseStatus
 * @param {{ app: {name:string}, env: string, isProduction: boolean }} deps.config
 * @param {string} deps.version  เวอร์ชันแอป (package.json)
 */
function createHealthHandler({ getDatabaseStatus, config, version }) {
  return async function healthHandler(req, res) {
    const payload = {
      status: 'ok',
      app: {
        name: config.app.name,
        version,
        environment: config.env,
        uptimeSeconds: Math.round(process.uptime()),
        ...(config.isProduction ? {} : { node: process.version }),
      },
      database: { connected: false },
      timestamp: new Date().toISOString(),
    };

    try {
      const db = await getDatabaseStatus();
      payload.database = config.isProduction
        ? { connected: true, latencyMs: db.latencyMs, schema: { ok: db.schema.ok, current: db.schema.current } }
        : db;
      if (!db.schema.ok) payload.status = 'degraded';
    } catch (error) {
      payload.status = 'degraded';
      payload.database = {
        connected: false,
        error: error.code || 'DB_ERROR',
        ...(config.isProduction ? {} : { message: error.message }),
      };
    }

    const healthy = payload.status === 'ok';
    res.set('Cache-Control', 'no-store');
    return res.status(healthy ? 200 : 503).json({ success: healthy, data: payload });
  };
}

module.exports = { createHealthHandler };
