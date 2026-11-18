/**
 * public/assets/js/core/forms.js
 * ---------------------------------------------------------------------------
 * Validation ฝั่ง browser — ให้ผลทันทีระหว่างกรอก
 * (ฝั่ง server ตรวจซ้ำเสมอด้วย server/utils/validator.js — ห้ามเชื่อฝั่ง browser อย่างเดียว)
 *
 * กติกาเขียนใน HTML ด้วย attribute มาตรฐาน + data-*:
 *   required, minlength, maxlength, type="email", pattern
 *   data-rule="phoneTH | passwordStrong"
 *   data-match="password"     ต้องตรงกับช่อง name="password"
 *   data-label="อีเมล"        ชื่อที่ใช้ในข้อความ error
 *
 * error แสดงใน <p class="dx-error" id="<input id>-error"> และตั้ง aria-invalid / aria-describedby
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** กติกาตรวจค่า (pure) — ใช้ทดสอบได้โดยไม่ต้องมี DOM */
export function checkValue(value, rules = {}, label = 'ช่องนี้') {
  const v = typeof value === 'string' ? value.trim() : value;
  const empty = v === undefined || v === null || v === '' || v === false;
  if (rules.required && empty) {
    if (rules.type === 'checkbox') return `กรุณายอมรับ${label}`;
    return /^select/.test(rules.type || '') ? `กรุณาเลือก${label}` : `กรุณากรอก${label}`; // select-one / select-multiple
  }
  if (empty) return null;
  const len = [...String(v)].length;
  if (rules.minLength && len < rules.minLength) return `${label}ต้องมีอย่างน้อย ${rules.minLength} ตัวอักษร`;
  if (rules.maxLength && len > rules.maxLength) return `${label}ต้องไม่เกิน ${rules.maxLength} ตัวอักษร`;
  if (rules.type === 'email' && !EMAIL_RE.test(v)) return 'รูปแบบอีเมลไม่ถูกต้อง';
  if (rules.rule === 'phoneTH' && !/^0\d{8,9}$/.test(String(v).replace(/[\s-]/g, ''))) {
    return 'เบอร์โทรศัพท์ต้องเป็นตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0';
  }
  if (rules.rule === 'passwordStrong' && !(/[A-Za-z]/.test(v) && /\d/.test(v))) {
    return 'รหัสผ่านต้องมีทั้งตัวอักษรภาษาอังกฤษและตัวเลข';
  }
  if (rules.pattern && !new RegExp(`^(?:${rules.pattern})$`).test(v)) return rules.patternMessage || `${label}ไม่ถูกต้อง`;
  if (rules.matchValue !== undefined && v !== rules.matchValue) return `${label}ไม่ตรงกัน`;
  return null;
}

function rulesOf(input, form) {
  const rules = {
    required: input.required,
    type: input.type,
    minLength: input.minLength > 0 ? input.minLength : undefined,
    maxLength: input.maxLength > 0 ? input.maxLength : undefined,
    pattern: input.getAttribute('pattern') || undefined,
    patternMessage: input.dataset.patternMessage,
    rule: input.dataset.rule,
  };
  if (input.dataset.match) {
    const other = form.elements.namedItem(input.dataset.match);
    rules.matchValue = other ? other.value.trim() : undefined;
  }
  return rules;
}

function errorElement(input) {
  if (!input.id) return null;
  return document.getElementById(`${input.id}-error`);
}

export function setFieldError(input, message) {
  const errorEl = errorElement(input);
  if (message) {
    input.setAttribute('aria-invalid', 'true');
    if (errorEl) {
      errorEl.textContent = message;
      const ids = new Set((input.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
      ids.add(errorEl.id);
      input.setAttribute('aria-describedby', [...ids].join(' '));
    }
  } else {
    input.removeAttribute('aria-invalid');
    if (errorEl) errorEl.textContent = '';
  }
}

export function validateField(input, form = input.form) {
  if (!input.name || input.disabled) return null;
  const label = input.dataset.label || (input.labels && input.labels[0] ? input.labels[0].textContent.replace('*', '').trim() : input.name);
  const value = input.type === 'checkbox' ? input.checked : input.value;
  const message = checkValue(value, rulesOf(input, form), label);
  setFieldError(input, message);
  return message;
}

/** ตรวจทั้งฟอร์ม — คืน true ถ้าผ่าน และ focus ช่องแรกที่ผิด */
export function validateForm(form) {
  let first = null;
  for (const input of form.querySelectorAll('input[name], select[name], textarea[name]')) {
    if (validateField(input, form) && !first) first = input;
  }
  if (first) first.focus();
  return !first;
}

/** แสดง error ราย field ที่ได้จาก server (ApiError.fieldErrors()) */
export function applyServerErrors(form, fieldErrors) {
  let first = null;
  for (const [name, message] of Object.entries(fieldErrors || {})) {
    const input = form.elements.namedItem(name);
    if (input && input.nodeType === 1) { setFieldError(input, message); if (!first) first = input; }
  }
  if (first) first.focus();
}

/** ตรวจทันทีเมื่อออกจากช่อง และเคลียร์ error เมื่อแก้ให้ถูก */
export function enableLiveValidation(form) {
  form.setAttribute('novalidate', '');
  form.addEventListener('focusout', (e) => { if (e.target.name) validateField(e.target, form); });
  form.addEventListener('input', (e) => {
    if (e.target.getAttribute('aria-invalid') === 'true') validateField(e.target, form);
  });
}

/** อ่านค่าฟอร์มเป็น object (checkbox → boolean) */
export function formValues(form) {
  const out = {};
  for (const input of form.querySelectorAll('input[name], select[name], textarea[name]')) {
    if (input.disabled) continue;
    if (input.type === 'checkbox') out[input.name] = input.checked;
    else if (input.type === 'radio') { if (input.checked) out[input.name] = input.value; }
    else out[input.name] = input.value.trim();
  }
  return out;
}
