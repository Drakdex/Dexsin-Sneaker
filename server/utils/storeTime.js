'use strict';

/**
 * server/utils/storeTime.js — เวลาของร้าน (ค่าเริ่มต้น +07:00)
 * DATETIME ใน MySQL เก็บเป็นเวลาร้าน (session time_zone = +07:00) — ฝั่ง JS จึงแปลงเองทั้งไปและกลับ
 * ใช้ได้ทั้ง Date (mysql2) และ string 'YYYY-MM-DD HH:MM:SS' (SQLite ในชุดทดสอบ)
 */

const pad = (n) => String(n).padStart(2, '0');

function offsetMinutes(tz = '+07:00') {
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(tz);
  if (!m) return 0;
  return (Number(m[2]) * 60 + Number(m[3])) * (m[1] === '-' ? -1 : 1);
}

/** Date → ส่วนประกอบตามเวลาร้าน */
function parts(date, tz = '+07:00') {
  const d = new Date(date.getTime() + offsetMinutes(tz) * 60000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: d.getUTCDay(), hh: d.getUTCHours(), mi: d.getUTCMinutes(), ss: d.getUTCSeconds() };
}

/** Date → 'YYYY-MM-DD HH:MM:SS' (เวลาร้าน) */
function toDb(date, tz = '+07:00') {
  const p = parts(date, tz);
  return `${p.y}-${pad(p.m)}-${pad(p.d)} ${pad(p.hh)}:${pad(p.mi)}:${pad(p.ss)}`;
}

/** ค่าจาก DB (Date หรือ string) → 'YYYY-MM-DD HH:MM:SS' */
function fromDb(value, tz = '+07:00') {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return toDb(value, tz);
  return String(value).replace('T', ' ').slice(0, 19);
}

/** ค่าจาก DB → ISO 8601 พร้อม offset ของร้าน */
function iso(value, tz = '+07:00') {
  const s = fromDb(value, tz);
  return s ? `${s.length === 10 ? `${s} 00:00:00` : s}`.replace(' ', 'T') + tz : null;
}

/** 'YYYY-MM-DD HH:MM:SS' (เวลาร้าน) → Date */
function parseLocal(s, tz = '+07:00') {
  const [date, time = '00:00:00'] = String(s).split(/[ T]/);
  return new Date(`${date}T${time.slice(0, 8)}${tz}`);
}

function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60000);
}

module.exports = { pad, parts, toDb, fromDb, iso, parseLocal, addMinutes, offsetMinutes };
