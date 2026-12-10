'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { buildChart, validateSnapshot, readChart, UNIVERSE } = require('../scripts/industry-drawdown');
const { selectRows } = require('../site/industry-drawdown-view');
const seed = { schemaVersion: 1, source: 'futu', asOf: '2026-12-10', universeAsOf: '2026-12-10',
  rows: UNIVERSE.members.map((row, index) => index < 2 ? { ...row,
    observation: { date: '2026-12-10', close: index ? 80 : 100, high: 150 },
    reference: { value: 200, complete: true, date: null, coverageStart: '2020-01-01', coverageEnd: '2026-12-10',
      yearlyHighs: [{ year: 2020, high: 200 }] }, error: null,
  } : { ...row, observation: null, reference: null, error: 'history_quota_exceeded' }) };
const copy = () => structuredClone(seed);

test('published snapshot keeps all 131 members and reproduces its verified report', () => {
  const chart = readChart();
  const raw = JSON.parse(fs.readFileSync(require.resolve('../scripts/data/industry-drawdown.json'), 'utf8'));
  const verified = raw.rows.filter(row => !row.error && row.observation?.date === raw.asOf && row.reference?.coverageEnd === raw.asOf);
  assert.equal(chart.totalCount, 131);
  assert.equal(chart.verifiedCount, verified.length);
  assert.equal(chart.unavailableCount, 131 - verified.length);
  assert.equal(chart.matchedCount, verified.filter(row => (1 - row.observation.close / row.reference.value) * 100 > 50).length);
  assert.equal(chart.rows.filter(row => row.status !== 'verified').every(row => row.drawdown === null), true);
});

test('exactly 50 percent is excluded; raw precision determines selection', () => {
  const data = copy();
  const row = data.rows.find(row => row.observation);
  row.reference.value = 2000; row.reference.yearlyHighs = undefined;
  row.observation.close = 1000; row.observation.high = 1001;
  const baseline = buildChart(data);
  assert.equal(baseline.rows.find(item => item.code === row.code).drawdown, 50);
  assert.ok(!selectRows(baseline, 'matched', '', 'drawdown', true).some(item => item.code === row.code));
  row.observation.close = 999.999;
  assert.ok(selectRows(buildChart(data), 'matched', '', 'drawdown', true).some(item => item.code === row.code));
});

test('previous date remains visible as stale without qualifying for the new report', () => {
  const data = copy(); data.asOf = '2026-12-11';
  const chart = buildChart(data);
  assert.equal(chart.verifiedCount, 0);
  assert.equal(chart.matchedCount, 0);
  assert.equal(chart.rows.find(row => row.close !== null).date, '2026-12-10');
  assert.equal(selectRows(chart, 'unavailable', '', 'drawdown', true).length, 131);
});

test('invalid membership, null prices, future dates and incompatible high references fail closed', () => {
  for (const mutate of [
    data => { data.rows[0].code = data.rows[1].code; },
    data => { data.rows.pop(); },
    data => { data.rows[0].observation.close = null; },
    data => { data.rows[0].reference.value = 1; },
    data => { data.rows[0].reference.coverageEnd = '2026-12-09'; },
    data => { data.rows[0].reference.date = '2026-12-11'; },
    data => { data.rows[0].reference.yearlyHighs[0].high = 1e9; },
    data => { data.asOf = '2026-02-30'; },
  ]) {
    const data = copy(); mutate(data); assert.throws(() => validateSnapshot(data));
  }
});

test('filters support name/code search and missing values sort last in either direction', () => {
  const chart = buildChart(copy());
  assert.equal(selectRows(chart, 'all', 'SH.LIST0963', 'name', false)[0].name, '影视院线');
  assert.equal(selectRows(chart, 'all', '装修建材', 'name', false)[0].status, 'unavailable');
  for (const descending of [true, false]) {
    const rows = selectRows(chart, 'all', '', 'drawdown', descending);
    assert.notEqual(rows[0].drawdown, null);
    assert.equal(rows.at(-1).drawdown, null);
  }
});

test('A-share entry migrates into existing preferences and publishes offline-capable assets', () => {
  const app = fs.readFileSync(require.resolve('../site/app.js'), 'utf8');
  const ids = vm.runInNewContext(app.match(/var CHART_IDS = (\[[\s\S]*?\]);/)[1]);
  assert.equal(ids.filter(id => id === 'aShareIndustryDrawdown').length, 1);
  assert.match(app, /aShareIndustryDrawdown: \['default', 'group_a_share'\]/);
  assert.equal(UNIVERSE.members.length, new Set(seed.rows.map(row => row.code)).size);
  for (const file of ['../site/index.html', '../site/service-worker.js', '../scripts/build.js']) {
    assert.match(fs.readFileSync(require.resolve(file), 'utf8'), /industry-drawdown-view\.js/);
  }
});
