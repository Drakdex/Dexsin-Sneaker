/**
 * public/assets/js/admin/form-ui.js — ตัวช่วยฟอร์มของแผงผู้ดูแล (Phase 8.4+)
 *   field(def)          สร้างช่องกรอก (label + input + ข้อความ error) ตามรูปแบบ forms.js
 *                       def: { name, label, type = text|number|textarea|select|checkbox|date|datetime|color|file,
 *                              value, required, min, max, step, minlength, maxlength, pattern, patternMessage,
 *                              options: [[value, label]], hint, rows, accept, multiple, placeholder, rule, full }
 *   openFormDialog()    ฟอร์มใน <dialog> → Promise<ผลลัพธ์ | null> · ตรวจฝั่งหน้าเว็บก่อนส่ง
 *                       server 422 → แสดง error รายช่อง · error อื่นแสดงในกล่อง (ไม่ปิด dialog)
 *   readValues(form)    ค่าฟอร์ม (checkbox → boolean, ช่องว่าง → null, datetime-local → 'YYYY-MM-DD HH:MM')
 *   apiErrorToForm()    ใช้กับฟอร์มบนหน้า (ไม่ใช่ dialog) แบบเดียวกัน
 */

import { ApiError } from '../core/api.js';
import { h, qs } from '../core/dom.js';
import { setBusy } from '../core/ui.js';
import { validateForm, applyServerErrors, enableLiveValidation } from '../core/forms.js';

let seq = 0;

export function field(def) {
  seq += 1;
  const id = `af-${def.name}-${seq}`;
  const type = def.type || 'text';
  const common = {
    id, name: def.name, required: def.required || null, 'aria-describedby': `${id}-error${def.hint ? ` ${id}-hint` : ''}`,
    'data-label': def.label.replace(/\s*\(.*\)$/, ''), 'data-rule': def.rule || null,
  };
  let input;
  if (type === 'textarea') {
    input = h('textarea', { ...common, class: 'ed-input adm-textarea', rows: def.rows || 3, minlength: def.minlength, maxlength: def.maxlength, placeholder: def.placeholder });
    input.value = def.value ?? '';
  } else if (type === 'select') {
    input = h('select', { ...common, class: 'ed-select' }, (def.options || []).map(([v, l]) => h('option', { value: String(v ?? ''), selected: String(def.value ?? '') === String(v ?? '') }, l)));
  } else if (type === 'checkbox') {
    input = h('input', { ...common, type: 'checkbox', checked: !!def.value });
    return h('div', { class: ['ed-field', 'adm-check', def.full ? 'is-full' : null] },
      h('label', { class: 'ed-check', for: id }, input, h('span', {}, def.label)),
      def.hint ? h('p', { class: 'ed-caption', id: `${id}-hint` }, def.hint) : null,
      h('p', { class: 'ed-error', id: `${id}-error` }));
  } else {
    const htmlType = type === 'datetime' ? 'datetime-local' : type;
    input = h('input', {
      ...common, class: 'ed-input', type: htmlType, min: def.min, max: def.max, step: def.step, minlength: def.minlength, maxlength: def.maxlength,
      pattern: def.pattern, 'data-pattern-message': def.patternMessage, accept: def.accept, multiple: def.multiple || null, placeholder: def.placeholder,
      inputmode: type === 'number' ? 'decimal' : null, autocomplete: 'off',
    });
    if (type !== 'file' && def.value !== undefined && def.value !== null) input.value = type === 'datetime' ? String(def.value).replace(' ', 'T').slice(0, 16) : String(def.value);
  }
  return h('div', { class: ['ed-field', def.full ? 'is-full' : null] },
    h('label', { class: 'ed-label', for: id }, def.label), input,
    ['textarea', 'select', 'file', 'color'].includes(type) ? null : h('span', { class: 'ed-field__line', 'aria-hidden': 'true' }),
    def.hint ? h('p', { class: 'ed-caption', id: `${id}-hint` }, def.hint) : null,
    h('p', { class: 'ed-error', id: `${id}-error` }));
}

export function readValues(form) {
  const out = {};
  for (const el of form.querySelectorAll('input[name], select[name], textarea[name]')) {
    if (el.disabled || el.type === 'file') continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'datetime-local') out[el.name] = el.value ? el.value.replace('T', ' ') : null;
    else { const v = el.value.trim(); out[el.name] = v === '' ? null : v; }
  }
  return out;
}

/** แสดง error จาก API ในฟอร์ม → true ถ้าจัดการแล้ว (422 ราย field) */
export function apiErrorToForm(form, error) {
  if (error instanceof ApiError && error.status === 422 && Object.keys(error.fieldErrors()).length) {
    applyServerErrors(form, error.fieldErrors());
    return true;
  }
  if (error instanceof ApiError && error.status === 409 && error.details && error.details.some((d) => d.field)) {
    applyServerErrors(form, Object.fromEntries(error.details.filter((d) => d.field).map((d) => [d.field, d.message])));
    return true;
  }
  return false;
}

/**
 * @param {{ title: string, intro?: string, fields: Array<object|Node>, submitText?: string, danger?: boolean, wide?: boolean,
 *           onSubmit: (values: object, form: HTMLFormElement) => Promise<any> }} options
 */
export function openFormDialog({ title, intro, fields, submitText = 'บันทึก', danger = false, wide = false, onSubmit }) {
  return new Promise((resolve) => {
    seq += 1;
    const titleId = `afd-${seq}`;
    const status = h('p', { class: 'ed-error adm-dialog__error', role: 'alert' });
    const submit = h('button', { type: 'submit', class: ['dx-btn', danger ? 'dx-btn--danger' : 'dx-btn--primary'] }, submitText);
    const form = h('form', { novalidate: true },
      h('div', { class: 'dx-modal__head' }, h('h3', { id: titleId }, title)),
      h('div', { class: 'dx-modal__body adm-form adm-form--grid' },
        intro ? h('p', { class: 'ed-caption is-full' }, intro) : null,
        fields.map((f) => (f instanceof Node ? f : field(f))),
        status),
      h('div', { class: 'dx-modal__foot' },
        h('button', { type: 'button', class: 'dx-btn dx-btn--ghost', dataset: { act: 'cancel' } }, 'ยกเลิก'),
        submit));
    const dialog = h('dialog', { class: ['dx-modal', wide ? 'adm-dialog--wide' : null], 'aria-labelledby': titleId }, form);
    let result = null;
    enableLiveValidation(form);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      status.textContent = '';
      if (!validateForm(form)) return;
      if (submit.getAttribute('aria-busy') === 'true') return;
      setBusy(submit, true);
      try {
        result = await onSubmit(readValues(form), form);
        dialog.close('ok');
      } catch (error) {
        if (!apiErrorToForm(form, error)) status.textContent = error.message || 'บันทึกไม่สำเร็จ';
      } finally {
        setBusy(submit, false);
      }
    });
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog || (e.target.closest && e.target.closest('[data-act="cancel"]'))) dialog.close('cancel');
    });
    dialog.addEventListener('close', () => {
      const back = dialog.__returnFocus;
      dialog.remove();
      if (back && back.isConnected) back.focus();
      resolve(dialog.returnValue === 'ok' ? result : null);
    });
    document.body.append(dialog);
    dialog.__returnFocus = document.activeElement;
    dialog.showModal();
    const first = qs('input:not([type="hidden"]), select, textarea', form);
    if (first) first.focus();
  });
}
