'use strict';

const { mockReq, mockRes } = require('../helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const config = require('../../server/config/env');
const { evaluateSchema, getDatabaseStatus } = require('../../server/services/systemStatus');
const { createHealthHandler } = require('../../server/controllers/health.controller');
const { ensureDirectories } = require('../../server/bootstrap');
const { REQUIRED_SCHEMA_VERSION } = require('../../server/config/constants');

const ROOT = path.resolve(__dirname, '../..');

// ---------------------------------------------------------------- schema status
test('evaluateSchema', () => {
  assert.deepEqual(evaluateSchema(['001', '002'], '002'), { ok: true, current: '002', required: '002', reason: null });
  assert.deepEqual(evaluateSchema(['001'], '002'), { ok: false, current: '001', required: '002', reason: 'SCHEMA_OUTDATED' });
  assert.deepEqual(evaluateSchema([], '002'), { ok: false, current: null, required: '002', reason: 'SCHEMA_OUTDATED' });
  assert.equal(evaluateSchema(null, '002').reason, 'SCHEMA_MIGRATIONS_MISSING');
});

test('getDatabaseStatus combines ping + schema_migrations (fake db)', async () => {
  const ping = async () => ({ connected: true, latencyMs: 1.2, version: '10.11.16-MariaDB', name: 'dexsin_sneaker', timeZone: '+07:00' });
  const okDb = { ping, query: async () => [{ version: '001' }, { version: REQUIRED_SCHEMA_VERSION }] };
  assert.equal((await getDatabaseStatus(okDb)).schema.ok, true);

  const noTable = { ping, query: async () => { throw Object.assign(new Error('x'), { code: 'ER_NO_SUCH_TABLE' }); } };
  assert.equal((await getDatabaseStatus(noTable)).schema.reason, 'SCHEMA_MIGRATIONS_MISSING');

  const broken = { ping, query: async () => { throw Object.assign(new Error('x'), { code: 'PROTOCOL_CONNECTION_LOST' }); } };
  await assert.rejects(getDatabaseStatus(broken), { code: 'PROTOCOL_CONNECTION_LOST' });
});

// ---------------------------------------------------------------- health controller
const devConfig = { app: { name: 'Dexsin Sneaker' }, env: 'development', isProduction: false };
const prodConfig = { app: { name: 'Dexsin Sneaker' }, env: 'production', isProduction: true };
const goodStatus = async () => ({
  connected: true, latencyMs: 2, version: '10.11.16-MariaDB', name: 'dexsin_sneaker', timeZone: '+07:00',
  schema: { ok: true, current: '002', required: '002', reason: null },
});

test('health: 200 when database + schema are ready', async () => {
  const res = mockRes();
  await createHealthHandler({ getDatabaseStatus: goodStatus, config: devConfig, version: '0.3.0' })(mockReq(), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.status, 'ok');
  assert.equal(res.body.data.database.schema.current, '002');
  assert.equal(res.body.data.app.version, '0.3.0');
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('health: 503 degraded when database is down (error code shown, no crash)', async () => {
  const res = mockRes();
  const down = async () => { throw Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:3306'), { code: 'ECONNREFUSED' }); };
  await createHealthHandler({ getDatabaseStatus: down, config: devConfig, version: '0.3.0' })(mockReq(), res);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.success, false);
  assert.deepEqual([res.body.data.status, res.body.data.database.connected, res.body.data.database.error], ['degraded', false, 'ECONNREFUSED']);
});

test('health: 503 degraded when schema needs migration', async () => {
  const res = mockRes();
  const old = async () => ({ ...(await goodStatus()), schema: { ok: false, current: '001', required: '002', reason: 'SCHEMA_OUTDATED' } });
  await createHealthHandler({ getDatabaseStatus: old, config: devConfig, version: '0.3.0' })(mockReq(), res);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.data.database.schema.reason, 'SCHEMA_OUTDATED');
});

test('health: production hides Node/DB versions and internal error messages', async () => {
  const res = mockRes();
  await createHealthHandler({ getDatabaseStatus: goodStatus, config: prodConfig, version: '0.3.0' })(mockReq(), res);
  const text = JSON.stringify(res.body);
  assert.equal(res.statusCode, 200);
  assert.doesNotMatch(text, /MariaDB|dexsin_sneaker|v\d+\.\d+\.\d+"/);
  assert.equal(res.body.data.app.node, undefined);

  const res2 = mockRes();
  const down = async () => { throw Object.assign(new Error('Access denied for user root@localhost'), { code: 'ER_ACCESS_DENIED_ERROR' }); };
  await createHealthHandler({ getDatabaseStatus: down, config: prodConfig, version: '0.3.0' })(mockReq(), res2);
  assert.doesNotMatch(JSON.stringify(res2.body), /Access denied|root/);
});

// ---------------------------------------------------------------- config
test('config is frozen and contains no secrets in public sections', () => {
  assert.ok(Object.isFrozen(config) && Object.isFrozen(config.db) && Object.isFrozen(config.auth));
  assert.ok(config.app.allowedOrigins.includes(`http://localhost:${config.app.port}`));
  assert.match(config.db.timezone, /^[+-]\d{2}:\d{2}$/);
  assert.equal(JSON.stringify(config.app).includes(config.auth.jwtSecret), false);
  assert.ok(config.auth.jwtMaxAgeMs > 0);
});

function loadEnvIn(env) {
  return spawnSync(process.execPath, ['-e', "require('./server/config/env')"], {
    cwd: ROOT, env: { PATH: process.env.PATH, ...env }, encoding: 'utf8',
  });
}

test('invalid environment stops startup with a clear Thai message', () => {
  const base = { JWT_SECRET: 'x'.repeat(40), NODE_ENV: 'development' };
  const cases = [
    [{ JWT_SECRET: 'short' }, /JWT_SECRET ต้องยาวอย่างน้อย 32/],
    [{ NODE_ENV: 'staging' }, /NODE_ENV ต้องเป็น/],
    [{ PORT: 'abc' }, /PORT ต้องเป็นจำนวนเต็ม/],
    [{ DB_NAME: 'shop;DROP' }, /DB_NAME ใช้ได้เฉพาะ/],
    [{ DB_TIMEZONE: 'Asia/Bangkok' }, /DB_TIMEZONE ต้องอยู่ในรูปแบบ/],
    [{ JWT_EXPIRES_IN: 'forever' }, /JWT_EXPIRES_IN/],
    [{ NODE_ENV: 'production', JWT_SECRET: 'change-me-change-me-change-me-change-me' }, /ค่าตัวอย่าง/],
  ];
  for (const [override, pattern] of cases) {
    const r = loadEnvIn({ ...base, ...override });
    assert.notEqual(r.status, 0, JSON.stringify(override));
    assert.match(r.stderr, pattern, JSON.stringify(override));
  }
  assert.equal(loadEnvIn(base).status, 0, 'valid env loads');
});

// ---------------------------------------------------------------- bootstrap
test('ensureDirectories creates upload folders (idempotent)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-'));
  const dirs = [path.join(tmp, 'uploads'), path.join(tmp, 'storage', 'private')];
  ensureDirectories(dirs);
  ensureDirectories(dirs);
  for (const d of dirs) assert.ok(fs.statSync(d).isDirectory());
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('every local require() in server/ and scripts/ resolves to an existing file', () => {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p);
    }
  };
  walk(path.join(ROOT, 'server')); walk(path.join(ROOT, 'scripts'));
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/require\('(\.{1,2}\/[^']+)'\)/g)) {
      const target = path.resolve(path.dirname(file), m[1]);
      const ok = [target, `${target}.js`, `${target}.json`, path.join(target, 'index.js')].some((p) => fs.existsSync(p) && fs.statSync(p).isFile());
      assert.ok(ok, `${path.relative(ROOT, file)} → ${m[1]}`);
    }
  }
});
