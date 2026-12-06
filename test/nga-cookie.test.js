'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseNgaCookie}=require('../scripts/nga-cookie');
test('NGA login cookies are host scoped and preserve encoded values and equals',()=>{
 const cookies=parseNgaCookie('unrelated=ignored; ngaPassportUid=123; ngaPassportCid=fake=a==; ngacn0comUserInfo=test%09name; ngaPassportUid=456');
 assert.equal(cookies.length,3);
 assert.deepEqual(cookies.map(c=>c.url),Array(3).fill('https://bbs.nga.cn/'));
 assert.equal(cookies.find(c=>c.name==='ngaPassportUid').value,'456');
 assert.equal(cookies.find(c=>c.name==='ngaPassportCid').value,'fake=a==');
 assert.equal(cookies.find(c=>c.name==='ngacn0comUserInfo').value,'test%09name');
});
test('empty secret retains guest mode and malformed secrets fail without disclosing values',()=>{
 assert.deepEqual(parseNgaCookie(''),[]);
 assert.throws(()=>parseNgaCookie('ngaPassportCid=private-value'),e=>e.message==='NGA_COOKIE 缺少必要登录字段');
 assert.throws(()=>parseNgaCookie('ngaPassportUid=private\nvalue'),e=>e.message==='NGA_COOKIE 格式无效');
});
