'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { newDayState, collectDayBatch, mergeBackfilledDay } = require('../scripts/nga-backfill');
const { nextMissingDay, configurePlan } = require('../scripts/backfill-nga-daily');
const now = new Date('2026-12-05T02:00:00Z');
const topic = { tid: '123', created: '26-11-01 10:00', latest: '26-12-05 09:00' };
const root = { pid: '0', time: '2026-11-01 10:00' };

test('backfill survives serialization between every page, seeks long threads and deduplicates replies', async () => {
  let state = newDayState('2026-12-04', now);
  const calls = [];
  const readBoard = async page => ({ maxPage: 2, rows: page === 1 ? [topic,
    { tid: '124', created: '26-12-04 12:00', latest: '26-12-04 12:00', replyCount: 0 },
    { tid: '125', created: '26-12-05 08:00', latest: '26-12-05 09:00' }]
    : [{ tid: '126', created: '26-11-01 00:00', latest: '26-12-03 23:00' }] });
  const readThread = async (tid, page) => {
    assert.equal(tid, '123'); calls.push(page);
    const number = page === 'e' ? 1000 : page;
    return { maxPage: 1000, posts: [root].concat(number >= 51
      ? [{ pid: '90' + number, time: '2026-12-05 00:01' }]
      : number === 50 ? [{ pid: '48', time: '2026-12-04 12:00' }, { pid: '49', time: '2026-12-04 23:59' }]
      : number === 49 ? [{ pid: '47', time: '2026-12-03 23:59' }, { pid: '48', time: '2026-12-04 12:00' }]
      : [{ pid: String(number), time: '2026-12-03 12:00' }]) };
  };
  let result;
  for (let index = 0; index < 25; index++) {
    result = await collectDayBatch({ state, readBoard, readThread, maxPages: 1 });
    assert.ok(result.requests <= 1);
    state = JSON.parse(JSON.stringify(result.state));
    if (result.done) break;
    assert.equal(result.day, null);
  }
  assert.equal(result.done, true);
  assert.deepEqual(result.day, { date: '2026-12-04', topics: 1, replies: 2, complete: true });
  assert.ok(calls.length < 16, 'date seeking should not scan 950 newer pages');
  assert.ok(calls.includes(49));
});
test('source failure preserves a completed page checkpoint without publishing a partial day', async () => {
  const state = newDayState('2026-12-04', now);
  const readBoard = async () => ({ maxPage: 1, rows: [topic] });
  await collectDayBatch({ state, readBoard, readThread: async () => { throw Error('not reached'); }, maxPages: 1 });
  assert.equal(state.stage, 'threads');
  await assert.rejects(collectDayBatch({ state, readBoard, readThread: async () => { throw Error('source unavailable'); } }), /source unavailable/);
  assert.equal(state.replies, 0);
  assert.equal(state.threadIndex, 0);
  const done = await collectDayBatch({ state: JSON.parse(JSON.stringify(state)), readBoard,
    readThread: async () => ({ maxPage: 1, posts: [root, { pid: '1', time: '2026-12-04 02:00' }] }) });
  assert.equal(done.day.replies, 1);
});
test('unreadable history boundary and repeated board pages never become zero observations', async () => {
  const state = newDayState('2026-10-01', now);
  const result = await collectDayBatch({ state,
    readBoard: async () => ({ maxPage: 1, rows: [topic] }), readThread: async () => { throw Error('not needed'); } });
  assert.equal(result.exhausted, true);
  assert.equal(result.day, null);
  const repeated = newDayState('2026-12-04', now);
  await assert.rejects(collectDayBatch({ state: repeated, readBoard: async () => ({ maxPage: 3, rows: [topic] }), readThread: async () => ({}) }), /重复页面/);
});
test('backfilling an old day preserves the live counter and its original capture time', () => {
  const previous = { updatedAt: '2026-12-05T01:00:00Z', status: 'ok', days: [{ date: '2026-12-05', topics: 3, replies: 10, complete: false }] };
  const next = mergeBackfilledDay(previous, { date: '2026-12-04', topics: 5, replies: 20, complete: true }, now);
  assert.equal(next.updatedAt, previous.updatedAt);
  assert.equal(next.days.at(-1).replies, 10);
  assert.equal(next.days[0].collectedAt, now.toISOString());
  assert.equal(previous.days.length, 1);
  assert.throws(() => mergeBackfilledDay(previous, { date: '2026-12-04', topics: 0, replies: 0, complete: false }, now), /不能发布/);
});
test('saved plans retain their target and prioritize recent missing full days', () => {
  const plan = configurePlan({}, '', now);
  assert.equal(plan.targetDate, '2026-11-05');
  assert.equal(configurePlan(plan, '', '2026-12-06').targetDate, '2026-11-05');
  assert.equal(configurePlan(plan, '90', now).targetDate, '2026-09-06');
  assert.equal(nextMissingDay({ days: [{ date: '2026-12-04', complete: true }] }, plan.targetDate, now), '2026-12-03');
});
