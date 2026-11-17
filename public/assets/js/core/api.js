/**
 * public/assets/js/core/api.js
 * ---------------------------------------------------------------------------
 * ตัวเรียก REST API ของ Dexsin Sneaker (ใช้ทุกหน้า)
 *   - ส่ง/รับ JSON, ส่ง cookie (credentials: same-origin) — JWT อยู่ใน httpOnly cookie, JS อ่านไม่ได้
 *   - timeout ด้วย AbortController (ค่าเริ่มต้น 15 วินาที)
 *   - แปลงทุกความผิดพลาดเป็น ApiError ที่มี status, code, message (ภาษาไทย), details, requestId
 *   - FormData (อัปโหลดไฟล์) ส่งได้โดยไม่ตั้ง Content-Type เอง
 *
 *   import { api, ApiError } from '/assets/js/core/api.js';
 *   const { data } = await api.get('/api/v1/health');
 */

export class ApiError extends Error {
  constructor({ status = 0, code = 'UNKNOWN', message = 'เกิดข้อผิดพลาด', details, requestId, payload } = {}) {
    super(message);
    /** body ทั้งหมดที่ server ส่งมา (เช่น health ที่ตอบ 503 แต่มี data) */
    this.payload = payload;
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }

  /** error ราย field จาก VALIDATION_ERROR → { email: 'ข้อความ' } */
  fieldErrors() {
    if (!Array.isArray(this.details)) return {};
    return Object.fromEntries(this.details.filter((d) => d && d.field).map((d) => [d.field, d.message]));
  }

  get isNetwork() { return this.code === 'NETWORK_ERROR' || this.code === 'TIMEOUT'; }
  get isAuth() { return this.status === 401; }
}

const DEFAULT_TIMEOUT = 15000;

function buildUrl(path, query) {
  const url = new URL(path, typeof window !== 'undefined' ? window.location.origin : 'http://localhost');
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === '') continue;
      if (Array.isArray(v)) { if (v.length) url.searchParams.set(k, v.join(',')); } else url.searchParams.set(k, String(v));
    }
  }
  return typeof window !== 'undefined' && url.origin === window.location.origin ? url.pathname + url.search : url.toString();
}

/**
 * @param {string} method
 * @param {string} path      เช่น '/api/v1/products'
 * @param {{ body?: any, query?: object, signal?: AbortSignal, timeoutMs?: number, headers?: object }} [options]
 * @returns {Promise<{ data: any, meta?: any, status: number }>}
 */
export async function request(method, path, { body, query, signal, timeoutMs = DEFAULT_TIMEOUT, headers = {} } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('timeout', 'TimeoutError')), timeoutMs);
  const onAbort = () => controller.abort(signal.reason);
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', onAbort, { once: true });
  }

  const init = {
    method,
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...headers },
    signal: controller.signal,
  };
  if (body !== undefined) {
    if (typeof FormData !== 'undefined' && body instanceof FormData) init.body = body;
    else { init.body = JSON.stringify(body); init.headers['Content-Type'] = 'application/json'; }
  }

  let response;
  try {
    response = await fetch(buildUrl(path, query), init);
  } catch (error) {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
    if (signal && signal.aborted) throw new ApiError({ code: 'ABORTED', message: 'ยกเลิกคำขอแล้ว' });
    if (controller.signal.aborted) throw new ApiError({ code: 'TIMEOUT', message: 'เซิร์ฟเวอร์ตอบสนองช้าเกินไป กรุณาลองใหม่อีกครั้ง' });
    throw new ApiError({ code: 'NETWORK_ERROR', message: 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่' });
  }
  clearTimeout(timer);
  if (signal) signal.removeEventListener('abort', onAbort);

  if (response.status === 204) return { data: null, status: 204 };

  let payload = null;
  const type = response.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    try { payload = await response.json(); } catch { payload = null; }
  }

  if (!response.ok || (payload && payload.success === false)) {
    const err = (payload && payload.error) || {};
    throw new ApiError({
      status: response.status,
      code: err.code || `HTTP_${response.status}`,
      message: err.message || messageForStatus(response.status),
      details: err.details,
      requestId: err.requestId || response.headers.get('x-request-id') || undefined,
      payload,
    });
  }
  if (!payload) {
    throw new ApiError({ status: response.status, code: 'INVALID_RESPONSE', message: 'รูปแบบข้อมูลจากเซิร์ฟเวอร์ไม่ถูกต้อง' });
  }
  return { data: payload.data, meta: payload.meta, status: response.status };
}

function messageForStatus(status) {
  if (status === 401) return 'กรุณาเข้าสู่ระบบ';
  if (status === 403) return 'คุณไม่มีสิทธิ์เข้าถึงส่วนนี้';
  if (status === 404) return 'ไม่พบข้อมูลที่ต้องการ';
  if (status === 429) return 'มีการเรียกใช้งานถี่เกินไป กรุณาลองใหม่ภายหลัง';
  if (status >= 500) return 'ระบบขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง';
  return 'คำขอไม่สำเร็จ';
}

export const api = {
  get: (path, options) => request('GET', path, options),
  post: (path, body, options) => request('POST', path, { ...options, body }),
  put: (path, body, options) => request('PUT', path, { ...options, body }),
  patch: (path, body, options) => request('PATCH', path, { ...options, body }),
  del: (path, options) => request('DELETE', path, options),
};
