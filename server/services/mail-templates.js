'use strict';

/**
 * server/services/mail-templates.js — เนื้อหาอีเมลถึงลูกค้า (ภาษาไทย) · ฟังก์ชันล้วน ทดสอบได้โดยไม่ต้องส่งจริง
 * ทุกฟังก์ชันคืน { subject, text, html } — ค่าที่มาจากข้อมูลผ่าน escapeHtml เสมอ (ชื่อ/ที่อยู่/เหตุผลอาจมีอักขระพิเศษ)
 * ลิงก์ทั้งหมดเป็น URL เต็มจาก APP_URL · ไม่มีรูป/สคริปต์ภายนอก · พื้นสว่างเพื่อให้อ่านได้ทุกโปรแกรมอีเมล
 */

const { escapeHtml: esc } = require('../utils/sanitize');

const baht = (n) => `฿${Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const nl2br = (s) => esc(s).replace(/\r?\n/g, '<br>');

/** โครงอีเมล: หัวร้าน · เนื้อหา · ปุ่ม · ท้าย (ข้อมูลติดต่อร้าน) */
function layout({ store, title, lines, button, footerNote }) {
  const name = store.name || 'Dexsin Sneaker';
  const contact = [store.phone && `โทร ${store.phone}`, store.lineId && `LINE ${store.lineId}`, store.email].filter(Boolean);
  const htmlLines = lines.map((l) => (typeof l === 'string' ? `<p style="margin:0 0 12px">${nl2br(l)}</p>` : l.html)).join('');
  const html = `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>${esc(title)}</title></head>
<body style="margin:0;padding:24px;background:#f4f2f8;font-family:Tahoma,'Noto Sans Thai',Arial,sans-serif;color:#1b1625;line-height:1.6">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;border:1px solid #e4def0">
<div style="background:#14101c;color:#f5f3ff;padding:18px 24px;font-size:18px;font-weight:bold;letter-spacing:.02em">${esc(name)}</div>
<div style="padding:24px">
<h1 style="font-size:20px;margin:0 0 16px;color:#1b1625">${esc(title)}</h1>
${htmlLines}
${button ? `<p style="margin:20px 0"><a href="${esc(button.url)}" style="display:inline-block;background:#6d28d9;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:4px;font-weight:bold">${esc(button.label)}</a></p>
<p style="margin:0 0 12px;font-size:12px;color:#6b6478">ถ้าปุ่มกดไม่ได้ คัดลอกลิงก์นี้ไปเปิดในเบราว์เซอร์: ${esc(button.url)}</p>` : ''}
</div>
<div style="padding:16px 24px;background:#faf9fc;border-top:1px solid #eee9f5;font-size:12px;color:#6b6478">
${footerNote ? `${esc(footerNote)}<br>` : ''}อีเมลนี้ส่งอัตโนมัติจาก ${esc(name)}${contact.length ? ` · ติดต่อร้าน: ${esc(contact.join(' · '))}` : ''}
</div></div></body></html>`;
  const text = [
    name, '', title, '',
    ...lines.map((l) => (typeof l === 'string' ? l : l.text)),
    ...(button ? ['', `${button.label}: ${button.url}`] : []),
    '', '—', ...(footerNote ? [footerNote] : []),
    `อีเมลนี้ส่งอัตโนมัติจาก ${name}${contact.length ? ` · ติดต่อร้าน: ${contact.join(' · ')}` : ''}`,
  ].join('\n');
  return { html, text };
}

/** ตารางรายการสินค้า (html + text) */
function itemsBlock(items, totals) {
  const rows = items.map((i) => `<tr><td style="padding:6px 0;border-bottom:1px solid #eee">${esc(i.name)}<br><span style="font-size:12px;color:#6b6478">${esc(i.color)} · ${esc(i.size)} × ${Number(i.quantity)}</span></td><td style="padding:6px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap">${baht(i.lineTotal)}</td></tr>`).join('');
  const sum = [
    ['ยอดสินค้า', totals.subtotal],
    ...(totals.discount ? [['ส่วนลด', -totals.discount]] : []),
    ['ค่าส่ง', totals.shipping],
  ].map(([k, v]) => `<tr><td style="padding:4px 0;color:#6b6478">${k}</td><td style="padding:4px 0;text-align:right">${v < 0 ? `−${baht(-v)}` : baht(v)}</td></tr>`).join('');
  return {
    html: `<table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;margin:8px 0 16px">${rows}${sum}<tr><td style="padding:8px 0;font-weight:bold">ยอดสุทธิ</td><td style="padding:8px 0;text-align:right;font-weight:bold">${baht(totals.total)}</td></tr></table>`,
    text: [...items.map((i) => `- ${i.name} (${i.color} · ${i.size}) × ${i.quantity}  ${baht(i.lineTotal)}`), `ยอดสุทธิ ${baht(totals.total)}`].join('\n'),
  };
}

// ---------------------------------------------------------------- บัญชี
function passwordResetMail({ name, link, expiresInMinutes, storeName }) {
  const store = { name: storeName };
  const title = 'ตั้งรหัสผ่านใหม่';
  return {
    subject: `[${storeName || 'Dexsin Sneaker'}] ลิงก์ตั้งรหัสผ่านใหม่`,
    ...layout({
      store, title,
      lines: [`สวัสดีคุณ ${name}`, `มีคำขอตั้งรหัสผ่านใหม่สำหรับบัญชีของคุณ ลิงก์ใช้ได้ ${expiresInMinutes} นาทีและใช้ได้ครั้งเดียว`],
      button: { label: 'ตั้งรหัสผ่านใหม่', url: link },
      footerNote: 'ถ้าคุณไม่ได้ขอ ไม่ต้องทำอะไร — รหัสผ่านเดิมยังใช้ได้ตามปกติ',
    }),
  };
}

// ---------------------------------------------------------------- คำสั่งซื้อ
/**
 * @param {'placed'|'paid'|'slip_rejected'|'shipped'|'cancelled'|'refunded'} event
 * @param {object} d  { store, name, orderNumber, url, items, totals, method, paymentDue, demoMode, points, reason, carrier, trackingNumber, restocked }
 */
function orderMail(event, d) {
  const store = d.store || {};
  const tag = `[${store.name || 'Dexsin Sneaker'}]`;
  const items = itemsBlock(d.items || [], d.totals || {});
  const button = { label: 'ดูคำสั่งซื้อ', url: d.url };
  const hi = `สวัสดีคุณ ${d.name}`;
  const byEvent = {
    placed: () => ({
      subject: `${tag} ได้รับคำสั่งซื้อ ${d.orderNumber} แล้ว`,
      title: `ได้รับคำสั่งซื้อ ${d.orderNumber}`,
      lines: [
        hi,
        'ขอบคุณที่สั่งซื้อ รายการของคุณ:',
        items,
        ...(d.method === 'bank_transfer' || d.method === 'promptpay'
          ? [`กรุณาโอนเงินและแนบหลักฐานการโอนในหน้าคำสั่งซื้อภายใน ${d.paymentDue} มิฉะนั้นระบบจะยกเลิกและคืนสินค้าเข้าสต็อกอัตโนมัติ`]
          : []),
        ...(d.demoMode ? ['⚠ ร้านเปิดโหมดทดลองระบบอยู่ — ห้ามโอนเงินจริง ข้อมูลบัญชีอาจเป็นตัวอย่าง'] : []),
      ],
    }),
    paid: () => ({
      subject: `${tag} ยืนยันการชำระเงิน ${d.orderNumber}`,
      title: 'ได้รับการชำระเงินแล้ว',
      lines: [hi, `ร้านยืนยันการชำระเงินของคำสั่งซื้อ ${d.orderNumber} แล้ว และกำลังเตรียมจัดส่ง`, items,
        ...(d.points > 0 ? [`คุณได้รับ ${Number(d.points).toLocaleString('th-TH')} คะแนนสะสม`] : [])],
    }),
    slip_rejected: () => ({
      subject: `${tag} กรุณาแนบหลักฐานการโอนใหม่ ${d.orderNumber}`,
      title: 'หลักฐานการโอนไม่ผ่านการตรวจสอบ',
      lines: [hi, `ร้านตรวจสอบหลักฐานการโอนของคำสั่งซื้อ ${d.orderNumber} แล้วไม่ผ่าน`, `เหตุผล: ${d.reason}`,
        `กรุณาแนบหลักฐานใหม่ในหน้าคำสั่งซื้อภายใน ${d.paymentDue}`],
    }),
    shipped: () => ({
      subject: `${tag} จัดส่งแล้ว ${d.orderNumber}`,
      title: 'สินค้าของคุณจัดส่งแล้ว',
      lines: [hi, `คำสั่งซื้อ ${d.orderNumber} ส่งออกจากร้านแล้ว`, `บริษัทขนส่ง: ${d.carrier}`, `เลขพัสดุ: ${d.trackingNumber}`, items],
    }),
    cancelled: () => ({
      subject: `${tag} ยกเลิกคำสั่งซื้อ ${d.orderNumber}`,
      title: 'คำสั่งซื้อถูกยกเลิก',
      lines: [hi, `คำสั่งซื้อ ${d.orderNumber} ถูกยกเลิกแล้ว`, `เหตุผล: ${d.reason}`, 'รหัสส่วนลดหรือสิทธิ์วันเกิดที่ใช้กับคำสั่งซื้อนี้ (ถ้ามี) ได้รับคืนแล้ว'],
    }),
    refunded: () => ({
      subject: `${tag} คืนเงินคำสั่งซื้อ ${d.orderNumber}`,
      title: 'ร้านบันทึกการคืนเงินแล้ว',
      lines: [hi, `ร้านยกเลิกคำสั่งซื้อ ${d.orderNumber} และบันทึกการคืนเงิน ${baht(d.totals && d.totals.total)} แล้ว`, `เหตุผล: ${d.reason}`,
        'การโอนเงินคืนดำเนินการโดยร้านตามช่องทางที่ติดต่อกับคุณ หากยังไม่ได้รับเงินคืน กรุณาติดต่อร้าน',
        ...(d.pointsReversed > 0 ? [`คะแนนสะสมจากคำสั่งซื้อนี้ ${Number(d.pointsReversed).toLocaleString('th-TH')} คะแนน ถูกหักคืน`] : [])],
    }),
  };
  const m = byEvent[event]();
  return { subject: m.subject, ...layout({ store, title: m.title, lines: m.lines, button }) };
}

// ---------------------------------------------------------------- การจอง
/** @param {'booking_confirmed'|'booking_cancelled'} event */
function bookingMail(event, d) {
  const store = d.store || {};
  const tag = `[${store.name || 'Dexsin Sneaker'}]`;
  const what = `${d.product} · ${d.color} · ${d.size} × ${d.quantity}`;
  const when = `${d.date} เวลา ${d.time} น.`;
  const m = event === 'booking_confirmed'
    ? {
      subject: `${tag} ยืนยันการจองลอง ${d.bookingNumber}`,
      title: 'ร้านยืนยันการจองลองของคุณแล้ว',
      lines: [`สวัสดีคุณ ${d.name}`, `สินค้า: ${what}`, `นัดรับที่ร้าน: ${when}`, ...(store.address ? [`ที่อยู่ร้าน: ${store.address}`] : []),
        'กรุณามาตามเวลานัด หากเลยเวลานัดนานเกินกำหนด ระบบจะยกเลิกการจองและคืนสินค้าเข้าสต็อก'],
    }
    : {
      subject: `${tag} ยกเลิกการจอง ${d.bookingNumber}`,
      title: 'การจองลองถูกยกเลิก',
      lines: [`สวัสดีคุณ ${d.name}`, `การจอง ${d.bookingNumber} (${what} · ${when}) ถูกยกเลิก`, `เหตุผล: ${d.reason}`],
    };
  return { subject: m.subject, ...layout({ store, title: m.title, lines: m.lines, button: { label: 'ดูการจอง', url: d.url } }) };
}

// ---------------------------------------------------------------- ข้อความติดต่อ
function contactReplyMail(d) {
  const store = d.store || {};
  return {
    subject: `[${store.name || 'Dexsin Sneaker'}] ตอบกลับ: ${d.subject} (${d.ticket})`,
    ...layout({
      store,
      title: 'ร้านตอบกลับข้อความของคุณ',
      lines: [
        `สวัสดีคุณ ${d.name}`,
        d.reply,
        { html: `<blockquote style="margin:16px 0;padding:8px 12px;border-left:3px solid #c4b5fd;color:#6b6478;font-size:13px">ข้อความของคุณ (${esc(d.ticket)}):<br>${nl2br(d.message)}</blockquote>`, text: `\n> ข้อความของคุณ (${d.ticket}):\n> ${String(d.message).split('\n').join('\n> ')}` },
      ],
    }),
  };
}

module.exports = { passwordResetMail, orderMail, bookingMail, contactReplyMail, layout, baht };
