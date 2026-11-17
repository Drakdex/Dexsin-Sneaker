'use strict';

/**
 * scripts/lib/cli.js — helper เล็ก ๆ สำหรับสคริปต์ command line
 */

const readline = require('node:readline/promises');

function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

function positionalArgs() {
  return process.argv.slice(2).filter((a) => !a.startsWith('--'));
}

/** ถามยืนยัน — ถ้าไม่ใช่ terminal (เช่น CI) ต้องใช้ --yes */
async function confirm(question, { expected = 'yes' } = {}) {
  if (hasFlag('yes')) return true;
  if (!process.stdin.isTTY) {
    console.error('ต้องการการยืนยัน แต่ไม่ได้รันใน terminal — ใช้ --yes เพื่อยืนยันล่วงหน้า');
    return false;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(`${question} (พิมพ์ "${expected}" เพื่อยืนยัน): `);
    return answer.trim() === expected;
  } finally {
    rl.close();
  }
}

const c = {
  ok: (s) => `\x1b[32m${s}\x1b[0m`,
  fail: (s) => `\x1b[31m${s}\x1b[0m`,
  warn: (s) => `\x1b[33m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
  purple: (s) => `\x1b[35m${s}\x1b[0m`,
};

function banner(title) {
  console.log(c.purple(`\n◆ DEXSIN SNEAKER — ${title}`));
  console.log(c.dim('─'.repeat(60)));
}

module.exports = { hasFlag, positionalArgs, confirm, c, banner };
