'use strict';
const { NGA_SCHEMA, normalizeSnapshot, timestamp, shanghaiDay, shiftDay } = require('./nga-daily');

function newDayState(date, now = new Date()) {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(date) || new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) !== date || date >= shanghaiDay(now)) {
    throw new Error('NGA 回填仅接受已结束的自然日');
  }
  return { schemaVersion: NGA_SCHEMA, date, stage: 'board', boardPage: 1, boardSignatures: [], topics: [],
    threadIndex: 0, current: null, replies: 0, totalRequests: 0, earliestCreated: null };
}

function parsePosts(result) {
  if (!result.posts?.length) throw new Error('NGA 历史回帖为空或不可读取');
  const posts = [];
  for (const post of result.posts) {
    if (!/^\d+$/.test(post.pid || '')) throw new Error('NGA 历史回帖编号缺失');
    if (post.pid !== '0') posts.push({ pid: post.pid, at: timestamp(post.time).value });
  }
  return posts;
}

// A checkpoint is advanced only after validating an entire page. Counts for a
// day are published only after every eligible topic has been visited.
async function collectDayBatch({ state, readBoard, readThread, maxPages = 180, onProgress = () => {} }) {
  if (state?.schemaVersion !== NGA_SCHEMA || !Number.isInteger(maxPages) || maxPages < 1) throw new Error('NGA 回填检查点或页数无效');
  const s = state;
  const start = Date.parse(s.date + 'T00:00:00+08:00');
  const end = Date.parse(shiftDay(s.date, 1) + 'T00:00:00+08:00') - 1;
  let used = 0;
  async function request(fn, ...args) {
    const result = await fn(...args);
    used++;
    s.totalRequests++;
    onProgress({ date: s.date, stage: s.stage, batchPages: used, totalPages: s.totalRequests, topics: s.topics.length, completedTopics: s.threadIndex });
    return result;
  }
  function nextTopic() { s.threadIndex++; s.current = null; }
  while (used < maxPages && s.stage !== 'done' && s.stage !== 'exhausted') {
    if (s.stage === 'board') {
      const result = await request(readBoard, s.boardPage);
      if (!result.rows?.length || !Number.isSafeInteger(result.maxPage) || result.maxPage < s.boardPage) throw new Error('NGA 历史版块分页无效');
      const signature = result.rows.map(row => row.tid).join(',');
      if (s.boardSignatures.includes(signature)) throw new Error('NGA 历史版块返回重复页面');
      const map = new Map(s.topics.map(row => [row.tid, row]));
      let allOlder = true;
      let earliest = s.earliestCreated;
      for (const row of result.rows) {
        if (!/^\d+$/.test(row.tid || '')) throw new Error('NGA 历史主题编号缺失');
        const created = timestamp(row.created);
        const latest = timestamp(row.latest);
        earliest = earliest === null ? created.value : Math.min(earliest, created.value);
        if (latest.value >= start || created.value >= start) {
          allOlder = false;
          // Only threads created on the target day can contribute replies.
          if (created.value >= start && created.value <= end) map.set(row.tid, { tid: row.tid, createdAt: created.value,
            replyCount: Number.isSafeInteger(row.replyCount) && row.replyCount >= 0 ? row.replyCount : null });
        }
      }
      s.topics = [...map.values()];
      s.earliestCreated = earliest;
      s.boardSignatures.push(signature);
      if (allOlder || s.boardPage >= result.maxPage) {
        // Do not turn unavailable history before the oldest readable topic into zeros.
        s.stage = !s.topics.length && earliest > end ? 'exhausted' : 'threads';
      } else s.boardPage++;
      continue;
    }
    if (s.stage !== 'threads') throw new Error('NGA 回填阶段无效');
    if (s.threadIndex >= s.topics.length) { s.stage = 'done'; break; }
    const topic = s.topics[s.threadIndex];
    if (topic.replyCount === 0) { nextTopic(); continue; }
    // Eligible topics started on this date. Start at their first page and
    // stop at midnight rather than traversing any later discussion.
    const c = s.current ||= { page: 1, seenPids: [], lastSignature: null };
    const result = await request(readThread, topic.tid, c.page);
    const posts = parsePosts(result);
    const lastPage = result.maxPage;
    if (!Number.isSafeInteger(lastPage) || lastPage < c.page) throw new Error('NGA 历史回帖分页缺失');
    if (lastPage > 1 && !posts.length) throw new Error('NGA 历史回帖页没有可定位的时间');
    const signature = posts.map(post => post.pid).join(',');
    if (signature && signature === c.lastSignature) throw new Error('NGA 历史回帖返回重复页面');
    const seen = new Set(c.seenPids);
    let added = 0;
    for (const post of posts) {
      if (post.at >= start && post.at <= end && !seen.has(post.pid)) { seen.add(post.pid); added++; }
    }
    s.replies += added;
    c.seenPids = [...seen];
    c.lastSignature = signature;
    if (c.page >= lastPage || posts.some(post => post.at > end)) nextTopic();
    else c.page++;
  }
  if (s.stage === 'threads' && s.threadIndex >= s.topics.length) s.stage = 'done';
  return { state: s, done: s.stage === 'done', exhausted: s.stage === 'exhausted', requests: used,
    day: s.stage === 'done' ? { date: s.date, topics: s.topics.length,
      replies: s.replies, complete: true } : null };
}

function mergeBackfilledDay(previous, day, now = new Date()) {
  if (!day.complete || !Number.isSafeInteger(day.topics) || day.topics < 0 || !Number.isSafeInteger(day.replies) || day.replies < 0) throw new Error('NGA 不完整的回填日不能发布');
  previous = normalizeSnapshot(previous);
  const days = new Map(previous.days.map(row => [row.date, row]));
  days.set(day.date, { ...day, collectedAt: new Date(now).toISOString() });
  // Historical collection must not make the current-day counter look newer.
  return { ...previous, days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)), backfillUpdatedAt: new Date(now).toISOString() };
}
module.exports = { newDayState, collectDayBatch, mergeBackfilledDay };
