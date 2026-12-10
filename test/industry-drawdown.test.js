'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { buildChart } = require('../scripts/industry-drawdown');
const { createIndustryStore } = require('../scripts/industry-board-store');
const { selectRows } = require('../site/industry-drawdown-view');
const rules = require('../site/industry-drawdown-rules');
const baseline = [
  { code: 'BK0001', name: '行业甲', points: [['2000-01-04', 1, 200], ['2026-12-09', 1, 100]] },
  { code: 'BK0002', name: '行业乙', points: [['2026-01-04', 1, 300], ['2026-12-09', 1, 90]] },
  { code: 'BK0003', name: '行业丙', points: [] },
];
function source() { return { industryHistories: [
  { code: 'BK0001', points: [['2026-12-10', 1, 100]] },
  { code: 'BK0002', points: [['2026-12-10', 1, 90]] },
] }; }

test('reuses the exact 86-board baseline without a new account or snapshot', () => {
  const store = createIndustryStore();
  const chart = buildChart(null, store.baseline);
  assert.equal(chart.totalCount, 86);
  assert.equal(chart.verifiedCount, 86);
  assert.equal(chart.highBasis, 'highest-close');
  assert.equal(chart.rows.length, new Set(store.boards.map(row => row.code)).size);
});

test('full baseline highs survive truncated incremental histories and use their real dates', () => {
  const chart = buildChart(source(), baseline);
  const a = chart.rows[0];
  assert.equal(a.high, 200); assert.equal(a.highDate, '2000-01-04');
  assert.equal(a.coverageStart, '2000-01-04'); assert.equal(a.close, 100);
  assert.equal(a.drawdown, 50); assert.equal(chart.matchedCount, 1);
  assert.equal(chart.unavailableCount, 1);
});

test('inclusive threshold uses raw precision; zero/null/invalid prices cannot qualify', () => {
  const data = source(); data.industryHistories[1].points[0][2] = 150;
  assert.equal(buildChart(data, baseline).matchedCount, 1);
  data.industryHistories[1].points[0][2] = 150.00001;
  assert.equal(buildChart(data, baseline).matchedCount, 0);
  for (const price of [null, 0, -1, NaN, '80']) {
    data.industryHistories[1].points[0][2] = price;
    const row = buildChart(data, baseline).rows[1];
    assert.equal(row.status, 'unavailable'); assert.equal(row.drawdown, null);
  }
});

test('old observations stay dated and unavailable for the current report; future points are excluded', () => {
  const data = source(); data.industryHistories[0].points = [];
  const chart = buildChart(data, baseline);
  assert.equal(chart.rows[0].date, '2026-12-09'); assert.equal(chart.rows[0].status, 'stale');
  assert.equal(chart.rows[0].drawdown, null);
  data.industryHistories[1].points.push(['2026-12-11', 1, 10000]);
  assert.equal(buildChart(data, baseline, {asOf:'2026-12-10'}).rows[1].high, 300);
});

test('same-origin revised dates replace old rows; ties use the most recent peak date', () => {
  const data = source();
  data.industryHistories[0].points = [['2026-12-09', 1, 200], ['2026-12-10', 1, 90]];
  const row = buildChart(data, baseline).rows[0];
  assert.equal(row.highDate, '2026-12-09'); assert.equal(row.sampleCount, 3);
  assert.ok(Math.abs(row.drawdown - 55) < 1e-10);
});

test('unknown provider codes never replace the frozen industry universe; duplicate codes fail', () => {
  const data = source(); data.industryHistories.push({code:'SH.LIST0001',points:[['2026-12-10',1,1000]]});
  assert.equal(buildChart(data, baseline).totalCount, 3);
  assert.throws(() => buildChart(source(), [...baseline, baseline[0]]));
  assert.throws(() => buildChart({industryHistories:[data.industryHistories[0],data.industryHistories[0]]},baseline));
});

test('name/code searches, unavailable mode and sorting keep nulls last in both directions', () => {
  const chart = buildChart(source(), baseline);
  assert.equal(selectRows(chart, 'all', 'BK0002', 'name', false)[0].name, '行业乙');
  assert.equal(selectRows(chart, 'unavailable', '', 'name', false)[0].name, '行业丙');
  for (const descending of [true, false]) {
    const rows = selectRows(chart, 'all', '', 'drawdown', descending);
    assert.notEqual(rows[0].drawdown, null); assert.equal(rows.at(-1).drawdown, null);
  }
});

test('A-share entry and versioned offline assets remain registered', () => {
  const app = fs.readFileSync(require.resolve('../site/app.js'), 'utf8');
  const ids = vm.runInNewContext(app.match(/var CHART_IDS = (\[[\s\S]*?\]);/)[1]);
  assert.equal(ids.filter(id => id === 'aShareIndustryDrawdown').length, 1);
  assert.match(app, /aShareIndustryDrawdown: \['default', 'group_a_share'\]/);
  for (const file of ['../site/index.html', '../site/service-worker.js', '../scripts/build.js'])
    for (const asset of ['industry-drawdown-view.js', 'industry-drawdown-rules.js'])
      assert.ok(fs.readFileSync(require.resolve(file), 'utf8').includes(asset));
});

test('nine threshold choices and five age windows default to 50 percent and one year', () => {
  assert.deepEqual(rules.thresholds, [10,20,30,40,50,60,70,80,90]);
  assert.deepEqual(rules.windows.map(row => row.months), [6,12,24,36,60]);
  assert.deepEqual(rules.options(), {threshold:50, months:12});
  assert.deepEqual(rules.options('90','60'), {threshold:90, months:60});
});

test('peak age boundaries include the calendar cutoff without recalculating the lifetime high', () => {
  const row = {status:'verified',date:'2026-12-10',highDate:'2025-12-10',drawdown:50};
  assert.equal(rules.matches(row,50,12), true);
  assert.equal(rules.matches({...row,highDate:'2025-12-09'},50,12), false);
  assert.equal(rules.matches({...row,drawdown:49.99999},50,12), false);
  assert.equal(rules.matches({...row,highDate:'2026-12-11'},50,12), false);
  assert.equal(rules.matches({...row,date:'2026-08-31',highDate:'2026-02-28'},50,6), true);
  assert.equal(rules.matches({...row,date:'2026-08-31',highDate:'2026-02-27'},50,6), false);
  assert.equal(buildChart(source(),baseline).rows[0].highDate,'2000-01-04');
  assert.equal(selectRows(buildChart(source(),baseline),'matched','','drawdown',true,10,60).some(row=>row.code==='BK0001'),false);
});

test('peak duration is calendar based and sorts numerically in both directions', () => {
  assert.equal(rules.ageLabel('2024-02-29','2025-02-28'),'1年');
  assert.equal(rules.ageLabel('2026-05-06','2026-12-10'),'7个月4天');
  assert.equal(rules.ageLabel('2026-12-10','2026-12-10'),'0天');
  assert.equal(rules.ageDays(null,'2026-12-10'),null);
  assert.equal(rules.ageDays('2026-02-30','2026-12-10'),null);
  const chart=buildChart(source(),baseline);
  assert.equal(selectRows(chart,'all','','peakAgeDays',false)[0].code,'BK0002');
  assert.equal(selectRows(chart,'all','','peakAgeDays',true)[0].code,'BK0001');
  assert.equal(selectRows(chart,'all','','peakAgeDays',true).at(-1).code,'BK0003');
});
