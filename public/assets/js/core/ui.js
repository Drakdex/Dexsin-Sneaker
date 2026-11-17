/**
 * public/assets/js/core/ui.js
 * ---------------------------------------------------------------------------
 * ส่วนติดต่อผู้ใช้ที่ใช้ร่วมกันทุกหน้า
 *   toast()        แจ้งผลการกระทำ (aria-live ให้ screen reader อ่าน)
 *   setBusy()      สถานะกำลังโหลดของปุ่ม (กันกดซ้ำ)
 *   withBusy()     ห่อ async action ด้วย loading state อัตโนมัติ
 *   openModal() / closeModal() / confirmModal()   ใช้ <dialog> ของ browser
 *   skeletonCards()  การ์ดโครงร่างระหว่างโหลด
 */

import { h } from './dom.js';

// ---------------------------------------------------------------- toast
let region = null;
function toastRegion() {
  if (region && document.body.contains(region)) return region;
  region = h('div', { class: 'dx-toast-region', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'false' });
  document.body.append(region);
  return region;
}

/**
 * @param {{ type?: 'success'|'error'|'warning'|'info', title: string, message?: string, timeout?: number }} options
 * @returns {() => void} ฟังก์ชันปิด toast
 */
export function toast({ type = 'info', title, message, timeout = 4500 }) {
  const close = () => {
    if (!el.isConnected || el.classList.contains('is-leaving')) return;
    el.classList.add('is-leaving');
    el.addEventListener('animationend', () => el.remove(), { once: true });
    setTimeout(() => el.remove(), 400);
  };
  const el = h('div', { class: ['dx-toast', `dx-toast--${type}`], role: type === 'error' ? 'alert' : null },
    h('span', { class: 'dx-toast__icon', 'aria-hidden': 'true' }),
    h('div', {},
      h('div', { class: 'dx-toast__title' }, title),
      message ? h('div', { class: 'dx-toast__msg' }, message) : null),
    h('button', { type: 'button', class: 'dx-toast__close', 'aria-label': 'ปิดการแจ้งเตือน', on: { click: close } }, '×'));
  toastRegion().append(el);
  if (timeout > 0) {
    let t = setTimeout(close, timeout);
    el.addEventListener('mouseenter', () => clearTimeout(t));
    el.addEventListener('mouseleave', () => { t = setTimeout(close, 1500); });
  }
  return close;
}

/** แสดง ApiError เป็น toast */
export function toastError(error, fallbackTitle = 'ทำรายการไม่สำเร็จ') {
  return toast({
    type: 'error',
    title: fallbackTitle,
    message: error && error.message ? error.message : 'เกิดข้อผิดพลาด กรุณาลองใหม่',
  });
}

// ---------------------------------------------------------------- busy state
export function setBusy(button, busy) {
  if (!button) return;
  if (busy) {
    button.setAttribute('aria-busy', 'true');
    button.dataset.wasDisabled = button.disabled ? '1' : '0';
    button.disabled = true;
  } else {
    button.removeAttribute('aria-busy');
    if (button.dataset.wasDisabled !== '1') button.disabled = false;
    delete button.dataset.wasDisabled;
  }
}

/** await withBusy(button, async () => {...}) — กันกดซ้ำและคืนสถานะปุ่มเสมอ */
export async function withBusy(button, task) {
  if (button && button.getAttribute('aria-busy') === 'true') return undefined;
  setBusy(button, true);
  try {
    return await task();
  } finally {
    setBusy(button, false);
  }
}

// ---------------------------------------------------------------- modal (<dialog>)
export function openModal(dialog) {
  if (!dialog || dialog.open) return;
  dialog.__returnFocus = document.activeElement;
  dialog.showModal();
}

export function closeModal(dialog, returnValue = '') {
  if (!dialog || !dialog.open) return;
  dialog.close(returnValue);
}

/** ผูกปุ่มเปิด/ปิด และปิดเมื่อคลิกพื้นหลัง — เรียกครั้งเดียวต่อหน้า */
export function initModals(root = document) {
  root.querySelectorAll('[data-modal-open]').forEach((btn) => {
    btn.addEventListener('click', () => openModal(document.getElementById(btn.dataset.modalOpen)));
  });
  root.querySelectorAll('dialog.dx-modal').forEach((dialog) => {
    dialog.querySelectorAll('[data-modal-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(dialog, btn.value || 'cancel'));
    });
    dialog.addEventListener('click', (event) => { if (event.target === dialog) closeModal(dialog, 'cancel'); });
    dialog.addEventListener('close', () => {
      const back = dialog.__returnFocus;
      if (back && typeof back.focus === 'function' && back.isConnected) back.focus();
    });
  });
}

/**
 * กล่องยืนยัน → Promise<boolean>
 *   if (await confirmModal({ title: 'ลบสินค้า?', message: '...', confirmText: 'ลบ', danger: true })) {...}
 */
export function confirmModal({ title, message, confirmText = 'ยืนยัน', cancelText = 'ยกเลิก', danger = false }) {
  return new Promise((resolve) => {
    const titleId = `dx-confirm-${Date.now()}`;
    const dialog = h('dialog', { class: 'dx-modal', 'aria-labelledby': titleId },
      h('div', { class: 'dx-modal__head' }, h('h3', { id: titleId }, title)),
      h('div', { class: 'dx-modal__body' }, message instanceof Node ? message : h('p', {}, message)),
      h('div', { class: 'dx-modal__foot' },
        h('button', { type: 'button', class: 'dx-btn dx-btn--ghost', value: 'cancel', dataset: { act: 'cancel' } }, cancelText),
        h('button', { type: 'button', class: ['dx-btn', danger ? 'dx-btn--danger' : 'dx-btn--primary'], value: 'ok', dataset: { act: 'ok' } }, confirmText)));
    dialog.addEventListener('click', (event) => {
      const act = event.target.closest && event.target.closest('[data-act]');
      if (act) dialog.close(act.dataset.act);
      else if (event.target === dialog) dialog.close('cancel');
    });
    dialog.addEventListener('close', () => { resolve(dialog.returnValue === 'ok'); dialog.remove(); });
    document.body.append(dialog);
    openModal(dialog);
  });
}

// ---------------------------------------------------------------- skeleton
export function skeletonCards(count = 4) {
  return Array.from({ length: count }, () => h('div', { class: 'dx-product-card', 'aria-hidden': 'true' },
    h('div', { class: 'dx-skeleton dx-skeleton--stage' }),
    h('div', { class: 'dx-product-card__body' },
      h('div', { class: 'dx-skeleton dx-skeleton--text', style: { width: '40%' } }),
      h('div', { class: 'dx-skeleton dx-skeleton--text', style: { width: '85%' } }),
      h('div', { class: 'dx-skeleton dx-skeleton--text', style: { width: '30%' } }))));
}
