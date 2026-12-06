'use strict';
const { createHash } = require('node:crypto');
const pageHash = value => createHash('sha256').update(value).digest('hex');
const { NGA_SCHEMA, normalizeSnapshot, timestamp, shanghaiDay, shiftDay } = require('./nga-daily');

function newWindowState(from, now = new Date()) {
  const today = shanghaiDay(now);
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(from) || from > today || new Date(from + 'T00:00:00Z').toISOString().slice(0, 10) !== from) {
    throw new Error('NGA 采集起始日期无效');
  }
  return { schemaVersion: NGA_SCHEMA, from, today, until: new Date(now).toISOString(),
    boardPage: 1, signatures: [], topics: [], oldest: null, done: false, totalRequests: 0 };
}

// Board pages MUST use order_by=postdatedesc. Only the list's reply counters
// are needed: no thread body, reply timestamps, floor numbers or reply deltas.
async function collectWindowBatch({ state, readBoard, maxPages = 120, now = new Date(), onProgress = () => {} }) {
  const s = state;
  if (s?.schemaVersion !== NGA_SCHEMA || !Number.isInteger(maxPages) || maxPages < 1) throw new Error('NGA 回填检查点或页数无效');
  // Migrate legacy ID-list signatures without storing the full page IDs.
  s.signatures = s.signatures.map(value => /^[a-f0-9]{64}$/.test(value) ? value : pageHash(value));
  let requests = 0;
  while (!s.done && requests < maxPages) {
    const result = await readBoard(s.boardPage);
    if (!result.rows?.length || !Number.isSafeInteger(result.maxPage) || result.maxPage < s.boardPage) throw new Error('NGA 版块为空、分页无效或访问受限');
    const signature = pageHash(result.rows.map(row => row.tid).join(','));
    if (s.signatures.includes(signature)) throw new Error('NGA 版块返回重复页面，未发布不完整统计');
    // Validate the entire page before advancing the durable checkpoint.
    const rows = result.rows.map(row => {
      if (!/^\d+$/.test(row.tid || '')) throw new Error('NGA 主题编号缺失');
      const at = timestamp(row.created);
      if (!Number.isSafeInteger(row.replyCount) || row.replyCount < 0) throw new Error('NGA 累计回复数字段缺失或无效');
      return { tid: row.tid, date: at.date, at: at.value, replies: row.replyCount, collectedAt: new Date(now).toISOString() };
    });
    const map = new Map(s.topics.map(row => [row.tid, row]));
    for (const row of rows) {
      if (row.date >= s.from && row.date <= (s.publishThrough || s.today) && row.at <= Date.parse(s.until)) map.set(row.tid, row);
    }
    s.topics = [...map.values()];
    // Ignore pinned old topics for the cutoff: the whole page must be older.
    const newestOnPage = rows.reduce((a, b) => a.date > b.date ? a : b).date;
    s.oldest = s.oldest === null ? newestOnPage : (newestOnPage < s.oldest ? newestOnPage : s.oldest);
    s.done = newestOnPage < s.from || s.boardPage >= result.maxPage;
    s.signatures.push(signature);
    s.boardPage++;
    s.totalRequests++;
    requests++;
    onProgress({ stage: 'board', page: s.boardPage - 1, requests, totalPages: s.totalRequests, topics: s.topics.length });
  }
  return { state: s, done: s.done, days: completedWindowDays(s, now), requests };
}

function completedWindowDays(s, now = new Date()) {
  if (s?.schemaVersion !== NGA_SCHEMA) throw new Error('NGA 回填检查点无效');
  const map = new Map();
  for (const row of s.topics) {
    const day = map.get(row.date) || { date: row.date, topics: 0, replies: 0, complete: row.date < s.today, collectedAt: row.collectedAt };
    day.topics++;
    day.replies += row.replies;
    if (!Number.isSafeInteger(day.replies)) throw new Error('NGA 累计回复数超出安全范围');
    // A day's timestamp reflects its oldest sampled list counter.
    if (row.collectedAt < day.collectedAt) day.collectedAt = row.collectedAt;
    map.set(row.date, day);
  }
  // A page boundary can bisect a date. Publish only dates whose scan has
  // passed into an older day. On exhaustion do not invent earlier zeros.
  const lower = s.done ? (s.oldest > s.from ? s.oldest : s.from) : shiftDay(s.oldest || s.today, 1);
  const days = [];
  for (let date = lower; date <= (s.publishThrough || s.today); date = shiftDay(date, 1)) {
    days.push(map.get(date) || { date, topics: 0, replies: 0, complete: date < s.today, collectedAt: new Date(now).toISOString() });
  }
  return days;
}

// Call only after completedWindowDays has been durably merged into the snapshot.
// The boundary date may span pages; retain all its IDs for deduplication.
function compactCheckpoint(s) {
  if (!s.oldest) return s;
  const boundary = s.done ? shiftDay(s.from, -1) : s.oldest;
  s.publishThrough = s.publishThrough && s.publishThrough < boundary ? s.publishThrough : boundary;
  s.topics = s.topics.filter(row => row.date <= s.publishThrough);

  return s;
}

function mergeBackfilledDay(previous, day, now = new Date()) {
  if (!day.complete || !Number.isSafeInteger(day.topics) || day.topics < 0 || !Number.isSafeInteger(day.replies) || day.replies < 0) throw new Error('NGA 不完整的回填日不能发布');
  previous = normalizeSnapshot(previous);
  const days = new Map(previous.days.map(row => [row.date, row]));
  days.set(day.date, { ...day, collectedAt: day.collectedAt || new Date(now).toISOString() });
  return { ...previous, days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)), backfillUpdatedAt: new Date(now).toISOString() };
}
module.exports = { newWindowState, collectWindowBatch, completedWindowDays, compactCheckpoint, mergeBackfilledDay };
