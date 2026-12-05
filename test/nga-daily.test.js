'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { shanghaiDay, collectionStart, timestamp, collect, mergeSnapshot, toCharts } = require('../scripts/nga-daily');
const now = new Date('2026-12-05T02:00:00Z');
const oldTopic = { tid: '100', created: '26-07-31 16:10', latest: '26-12-05 09:55' };

test('live refresh stays on today while checkpointed backfill completes closed days', () => {
  assert.equal(collectionStart({}, now), '2026-12-05');
  assert.equal(collectionStart({ days: [{ date: '2026-12-04', complete: false }] }, now), '2026-12-05');
  assert.equal(collectionStart({ days: [{ date: '2026-12-03', complete: true }, { date: '2026-12-04', complete: false }] }, now), '2026-12-05');
  assert.equal(collectionStart({}, now, 7), '2026-11-28');
  assert.throws(() => collectionStart({}, now, 0), /1–30/);
});

test('NGA days and timestamps use Shanghai midnight', () => {
  assert.equal(shanghaiDay('2026-12-04T16:00:00Z'), '2026-12-05');
  assert.equal(shanghaiDay('2026-12-04T15:59:59Z'), '2026-12-04');
  assert.equal(timestamp('26-12-05 00:00').value, Date.parse('2026-12-04T16:00:00Z'));
  assert.throws(() => timestamp('刚才'), /时间格式/);
});

test('counts only same-day replies to same-day topics and never opens old topics', async () => {
  const calls = [];
  const result = await collect({ from: '2026-12-03', now,
    readBoard: async page => ({ maxPage: 2, rows: page === 1 ? [oldTopic,
      { tid: '200', created: '26-12-04 16:00', latest: '26-12-05 00:00' },
      { tid: '201', created: '26-12-05 08:00', latest: '26-12-05 08:00', replyCount: 0 },
      { tid: '202', created: '26-12-05 09:00', latest: '26-12-05 10:30' }]
      : [{ tid: '300', created: '26-12-01 09:00', latest: '26-12-02 12:00' }] }),
    readThread: async (tid, page) => {
      calls.push([tid, page]);
      if (tid === '200') return { maxPage: 1, posts: [{ pid: '0', time: '2026-12-04 16:00' },
        { pid: '30', time: '2026-12-04 23:59' }, { pid: '30', time: '2026-12-04 23:59' },
        { pid: '31', time: '2026-12-05 00:00' }] };
      assert.equal(tid, '202');
      return { maxPage: 1, posts: [{ pid: '32', time: '2026-12-05 09:59' }, { pid: '33', time: '2026-12-05 10:30' }] };
    },
  });
  assert.deepEqual(result.days, [
    { date: '2026-12-03', topics: 0, replies: 0, complete: true },
    { date: '2026-12-04', topics: 1, replies: 1, complete: true },
    { date: '2026-12-05', topics: 2, replies: 1, complete: false },
  ]);
  assert.deepEqual(calls, [['200', 'e'], ['202', 'e']]);
});

test('incomplete board, missing reply IDs and page budgets reject the whole collection', async () => {
  const options = { from: '2026-12-04', now,
    readBoard: async () => ({ maxPage: 1, rows: [{ ...oldTopic, created: '26-12-05 08:00' }] }),
    readThread: async () => ({ maxPage: 1, posts: [{ time: '2026-12-05 09:00' }] }),
  };
  await assert.rejects(collect({ ...options, readBoard: async () => ({ rows: [] }) }), /访问受限/);
  await assert.rejects(collect(options), /编号缺失/);
  await assert.rejects(collect({ ...options, maxPages: 1 }), /页数上限/);
  await assert.rejects(collect({ ...options, readBoard: async () => ({ maxPage: 6, rows: [oldTopic] }) }), /重复页面/);
});

test('merge revises recent dates without losing older history; missing days stay missing', () => {
  const previous = { days: [{ date: '2026-12-01', topics: 4, replies: 20, complete: true },
    { date: '2026-12-04', topics: 1, replies: 3, complete: false }] };
  const next = mergeSnapshot(previous, { days: [{ date: '2026-12-04', topics: 2, replies: 8, complete: true }] }, now);
  assert.equal(next.days.length, 2);
  assert.equal(next.days[1].replies, 8);
  assert.equal(previous.days[1].replies, 3);
  assert.equal(toCharts(previous)[1].items.length, 0, 'even an unmigrated snapshot hides whole-board replies');
  assert.equal(next.days[0].replies, undefined);
  assert.deepEqual(toCharts(next)[1].items.map(row => row.date), ['2026-12-04']);
  assert.deepEqual(toCharts(next)[0].items.map(row => row.date), ['2026-12-01', '2026-12-04']);
  const empty = toCharts({ status: 'unavailable', days: [] });
  assert.deepEqual(empty[0].items, []);
  assert.match(empty[0].activityNote, /等待首次/);
  const stale = toCharts({ ...next, status: 'unavailable' });
  assert.equal(stale[1].items.at(-1).value, 8);
  assert.match(stale[1].activityNote, /上次成功/);
});

test('new NGA charts migrate into A-share for existing preferences', () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const app = fs.readFileSync(require.resolve('../site/app.js'), 'utf8');
  const chartIds = vm.runInNewContext(app.match(/var CHART_IDS = (\[[\s\S]*?\]);/)[1]);
  const section = app.slice(app.indexOf('  var DEFAULT_CONFIG ='), app.indexOf('  var data = null;'));
  const config = new Function('clone', 'DEFAULT_FORECAST_CONDITIONS', 'DEFAULT_ECONOMIC_CALENDAR_TYPES', 'GROUP_ORDER_VERSION', section + 'return DEFAULT_CONFIG;')(
    x => x, {}, [], 1);
  for (const id of ['ngaDailyTopics', 'ngaDailyReplies']) {
    assert.ok(chartIds.includes(id));
    assert.ok(config.visibleChartIds.includes(id));
    assert.ok(config.chartGroups[id].includes('group_a_share'));
    assert.ok(config.groupChartOrder.group_a_share.includes(id));
  }
});
