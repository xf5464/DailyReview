const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSseNewAccounts, queryNewAccounts } = require('../scripts/a-share-new-accounts');
const payload = rows => JSON.stringify({ result: rows });
test('SSE uses observation TERM and A_ACCT, ignoring vintage, totals and placeholders', () => {
  assert.deepEqual(parseSseNewAccounts(payload([
    { TERM: '2026.10', MDATE: '202611', A_ACCT: '150.06', TOTAL: '159.94' },
    { TERM: '2026.11', MDATE: '202611', A_ACCT: '201.28' },
    { TERM: '2026.12', A_ACCT: '0.00' },
    { TERM: '2026年合计', A_ACCT: '3063.93' },
    { TERM: '累计总户数', A_ACCT: '42806.88' },
  ])), [{ date: '2026-10-01', value: 150.06 }, { date: '2026-11-01', value: 201.28 }]);
});
test('latest SSE report revises cache and missing years backfill once', async () => {
  const calls = [];
  const run = cachedItems => queryNewAccounts({ now: new Date('2027-02-17'), startDate: '2026-01-01', cachedItems,
    fetchText: async url => { calls.push(url); return payload(url.endsWith('202612') ? [
      { TERM: '2026.01', A_ACCT: '491.58' }, { TERM: '2026.12', A_ACCT: '210' },
    ] : [{ TERM: '2027.01', A_ACCT: '300' }]); } });
  const result = await run([{ date: '2027-01-01', value: 299 }]);
  assert.equal(result.items.at(-1).value, 300);
  assert.equal(result.dataStale, false);
  assert.equal(calls.length, 2);
  calls.length = 0;
  await run(result.items);
  assert.equal(calls.length, 1);
});
test('upstream failure preserves newer cache and marks stale without filling zero months', async () => {
  const result = await queryNewAccounts({ now: new Date('2027-03-17'), startDate: '2026-01-01',
    cachedItems: [{ date: '2026-12-01', value: 210 }], fetchText: async () => { throw new Error('503'); } });
  assert.equal(result.items.at(-1).value, 210);
  assert.equal(result.dataFallback, true);
  assert.equal(result.dataStale, true);
  assert.match(result.activityNote, /2026-12.*更新滞后/);
});
test('macro chart reads official monthly endpoint and retains published months only', async () => {
  const { queryMacroOutlook } = require('../scripts/macro-outlook');
  const urls = [];
  const result = await queryMacroOutlook({ chartIds: ['aShareNewAccountsThs'], range: 'year1', now: new Date('2026-12-07'),
    fetchImpl: async url => { urls.push(url); return { ok: true, text: async () => payload([
      { TERM: '2026.11', MDATE: '202611', A_ACCT: '201.28' },
      { TERM: '2026.12', MDATE: '202611', A_ACCT: '0.00' },
    ]) }; } });
  const chart = result.charts[0];
  assert.equal(chart.items.at(-1).date, '2026-11-01');
  assert.equal(chart.items.at(-1).value, 201.28);
  assert.equal(chart.dataFallback, false);
  assert.equal(chart.dataStale, false);
  assert.ok(urls.every(url => url.startsWith('https://query.sse.com.cn/commonQuery.do?')));
});
