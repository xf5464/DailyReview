'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../site/app.js'), 'utf8');
const aggregate = new Function(source.slice(source.indexOf('  function aggregateNgaActivity('), source.indexOf('  function formatDate(')) + ';return aggregateNgaActivity;')();
const chart = items => ({ id: 'ngaDailyReplies', items, frequency: '日度', activityNote: '北京时间' });

test('NGA weekly buckets start on Monday and sum daily counts, including zeros', () => {
  const data = chart(Array.from({ length: 8 }, (_, index) => ({ date: '2026-11-' + String(23 + index).padStart(2, '0'), value: index })));
  const out = aggregate(data, 'week');
  assert.deepEqual(out.items.map(item => [item.date, item.periodEnd, item.value]), [['2026-11-23', '2026-11-29', 21], ['2026-11-30', '2026-12-06', 7]]);
  assert.equal(out.items[0].partial, false);
  assert.equal(out.items[1].partial, true);
  assert.equal(out.frequency, '周度');
  assert.match(out.pointTooltip(out.items[0]), /7\/7天有数据/);
  assert.equal(data.items.length, 8);
});
test('monthly aggregation respects month and year boundaries and does not fill missing days', () => {
  const out = aggregate(chart([{ date: '2025-12-31', value: 4 }, { date: '2026-01-01', value: 3 },
    { date: '2026-01-03', value: 8, partial: true }, { date: '2026-01-01', value: 5 }]), 'month');
  assert.deepEqual(out.items.map(item => [item.date, item.value]), [['2025-12-01', 4], ['2026-01-01', 13]]);
  assert.equal(out.items[0].missingDays, 30);
  assert.equal(out.items[0].partialLabel, '周期不完整');
  assert.equal(out.items[1].missingDays, 1);
  assert.equal(out.items[1].coveredDays, 2);
  assert.match(out.pointTooltip(out.items[1]), /缺1天/);
});
test('leap February and empty history are handled without fabricated totals', () => {
  const out = aggregate(chart([{ date: '2024-02-29', value: 1 }]), 'month');
  assert.equal(out.items[0].expectedDays, 29);
  assert.deepEqual(aggregate(chart([]), 'week').items, []);
  assert.deepEqual(aggregate(chart([{ date: '2026-01-01', value: null }]), 'week').items, []);
  const other = { id: 'gold', items: [{ date: '2026-12-01', value: 3 }] };
  assert.equal(aggregate(other, 'month'), other);
});
test('detail range uses daily dates and includes entire overlapping weeks before aggregation', () => {
  const code = source.slice(source.indexOf('  function aggregateNgaActivity('), source.indexOf('  function formatDate('));
  const detail = new Function('filteredChart', code + ';return ngaActivityDetailChart;')(
    data => ({ ...data, items: data.items.filter(item => item.date >= '2026-12-01') }));
  const data = chart([{ date: '2026-11-30', value: 10 }, { date: '2026-12-01', value: 20 }, { date: '2026-12-05', value: 3, partial: true }]);
  const out = detail(data, 'week', 'month1');
  assert.equal(out.items.length, 1);
  assert.equal(out.items[0].periodStart, '2026-11-30');
  assert.equal(out.items[0].value, 33);
});
