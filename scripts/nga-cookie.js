'use strict';

// Read only the supplied NGA login cookies. Never persist or log their values.
function parseNgaCookie(header = '') {
  if (!header.trim()) return [];
  if (/[\r\n\x00]/.test(header)) throw new Error('NGA_COOKIE 格式无效');
  const values = new Map();
  for (const part of header.split(';')) {
    const at = part.indexOf('=');
    if (at < 1) continue;
    const name = part.slice(0, at).trim();
    const value = part.slice(at + 1).trim();
    if (/^(?:ngaPassport|ngacn0com)[A-Za-z0-9_]+$/.test(name) && value) values.set(name, value);
  }
  if (!values.has('ngaPassportUid') || !values.has('ngaPassportCid')) throw new Error('NGA_COOKIE 缺少必要登录字段');
  return [...values].map(([name, value]) => ({ name, value, url: 'https://bbs.nga.cn/' }));
}
module.exports = { parseNgaCookie };
