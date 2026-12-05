'use strict';

const BOARD_URL = 'https://bbs.nga.cn/thread.php?fid=510567';
const DAY = 86400000;
const NGA_SCHEMA = 2;
const METRICS = [
  { id: 'ngaDailyTopics', title: 'NGA 每日新帖', key: 'topics', unit: '帖' },
  { id: 'ngaDailyReplies', title: 'NGA 当日新帖回帖数', key: 'replies', unit: '条' },
];

function shanghaiDay(now = new Date()) {
  return new Date(new Date(now).getTime() + 8 * 3600000).toISOString().slice(0, 10);
}
function shiftDay(date, days) {
  return new Date(Date.parse(date + 'T00:00:00Z') + days * DAY).toISOString().slice(0, 10);
}
function collectionStart(previous, now, backfillDays) {
  const today = shanghaiDay(now);
  if (backfillDays !== null && backfillDays !== undefined) {
    if (!Number.isInteger(backfillDays) || backfillDays < 1 || backfillDays > 30) throw new Error('NGA_BACKFILL_DAYS 必须为 1–30');
    return shiftDay(today, -backfillDays);
  }
  // Closed dates are completed by the checkpointed backfill job. Keep the
  // live counter small even after a long outage or while older days are filling.
  return today;
}
function timestamp(text) {
  const match = String(text || '').trim().match(/^(?:(20\d{2})|(\d{2}))-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) throw new Error('NGA 时间格式变化：' + String(text).slice(0, 60));
  const date = `${match[1] || '20' + match[2]}-${match[3]}-${match[4]}`;
  const value = Date.parse(`${date}T${match[5]}:${match[6]}:${match[7] || '00'}+08:00`);
  if (!Number.isFinite(value)) throw new Error('NGA 日期无效');
  return { date, value };
}

// These two extractors run in a normal browser document. Store IDs and times only:
// no usernames, credentials or post bodies are needed for activity statistics.
function readBoardDocument() {
  const rows = [...document.querySelectorAll('tr.topicrow')].map(row => {
    const topic = row.querySelector('a.topic[href*="read.php?tid="]');
    if (!topic) return null; // Collection headers are navigation, not new topics.
    return {
      tid: new URL(topic.href).searchParams.get('tid'),
      created: row.querySelector('.postdate')?.getAttribute('title'),
      latest: row.querySelector('.replydate')?.getAttribute('title'),
      replyCount: /^\d+$/.test(row.querySelector('a.replies')?.textContent.trim() || '')
        ? Number(row.querySelector('a.replies').textContent.trim()) : null,
    };
  }).filter(Boolean);
  const pages = [...document.querySelectorAll('#m_pbtntop a[href], #m_pbtnbtm a[href]')].map(a => {
    const url = new URL(a.href, location.href);
    return url.pathname === '/thread.php' && url.searchParams.get('fid') === '510567'
      ? Number(url.searchParams.get('page')) || 1 : 1;
  });
  if (rows.length && !pages.length) throw new Error('NGA 版块分页导航缺失');
  return { rows, maxPage: Math.max(1, ...pages) };
}
function readThreadDocument() {
  const tid = new URL(location.href).searchParams.get('tid');
  const posts = [...document.querySelectorAll('[id^="postdate"]')]
    .filter(el => /^postdate\d+$/.test(el.id)).map(el => {
      const container = el.closest('[id^="postcontainer"]');
      const anchor = container?.querySelector('a[id^="pid"][id$="Anchor"]');
      const pid = anchor?.id.match(/^pid(\d+)Anchor$/)?.[1];
      return { pid, time: el.textContent.trim() };
    });
  const pages = [...document.querySelectorAll('#m_pbtntop a[href], #m_pbtnbtm a[href]')].map(a => {
    const url = new URL(a.href, location.href);
    return url.pathname === '/read.php' && url.searchParams.get('tid') === tid
      ? Number(url.searchParams.get('page')) || 1 : 1;
  });
  return { posts, maxPage: Math.max(1, ...pages) };
}

async function collect({ readBoard, readThread, from, now = new Date(), maxPages = 700, onProgress = () => {} }) {
  const today = shanghaiDay(now);
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(from) || from > today) throw new Error('NGA 采集起始日期无效');
  const cutoff = Date.parse(from + 'T00:00:00+08:00');
  const until = new Date(now).getTime();
  let requests = 0;
  async function request(fn, ...args) {
    if (++requests > maxPages) throw new Error('NGA 达到单次页数上限，未发布不完整统计');
    const result = await fn(...args);
    onProgress({ stage: 'page', type: fn === readBoard ? 'board' : 'thread', requests });
    return result;
  }
  const topics = new Map();
  const boardPages = new Set();
  let boundary = false;
  for (let page = 1; !boundary; page++) {
    const result = await request(readBoard, page);
    if (!result.rows?.length) throw new Error('NGA 版块为空或访问受限');
    const signature = result.rows.map(row => row.tid).join(',');
    if (boardPages.has(signature)) throw new Error('NGA 版块返回重复页面，未发布不完整统计');
    boardPages.add(signature);
    let allOlder = true;
    for (const row of result.rows) {
      if (!/^\d+$/.test(row.tid || '')) throw new Error('NGA 主题编号缺失');
      const created = timestamp(row.created);
      const latest = timestamp(row.latest);
      if (latest.value >= cutoff || created.value >= cutoff) {
        allOlder = false;
        if (created.value >= cutoff && created.value <= until) {
          topics.set(row.tid, { ...row, created: created.date });
        }
      }
    }
    boundary = allOlder || page >= result.maxPage;
    onProgress({ stage: 'board', page, topics: topics.size, requests });
  }
  const days = new Map();
  for (let date = from; date <= today; date = shiftDay(date, 1)) {
    days.set(date, { date, topics: 0, replies: 0, complete: date < today });
  }
  const seenPosts = new Set();
  for (const topic of topics.values()) {
    days.get(topic.created).topics++;
    if (topic.replyCount === 0) continue;
    const topicDayStart = Date.parse(topic.created + 'T00:00:00+08:00');
    let page = 'e';
    const visited = new Set();
    for (;;) {
      const result = await request(readThread, topic.tid, page);
      if (!result.posts?.length) throw new Error('NGA 回帖读取失败：' + topic.tid);
      const currentPage = page === 'e' ? result.maxPage : page;
      if (visited.has(currentPage)) throw new Error('NGA 回帖分页重复');
      visited.add(currentPage);
      const dates = [];
      for (const post of result.posts) {
        if (!/^\d+$/.test(post.pid || '')) throw new Error('NGA 回帖编号缺失：' + topic.tid);
        if (post.pid === '0') continue; // The opening post is counted as a topic.
        const at = timestamp(post.time);
        dates.push(at.value);
        const key = topic.tid + ':' + post.pid;
        if (at.date === topic.created && at.value <= until && !seenPosts.has(key)) {
          seenPosts.add(key);
          days.get(at.date).replies++;
        }
      }
      // The root post can be repeated on later pages; never use it as a cutoff.
      if (currentPage <= 1 || (dates.length && Math.min(...dates) < topicDayStart)) break;
      page = currentPage - 1;
    }
    onProgress({ stage: 'thread', tid: topic.tid, requests });
  }
  return { days: [...days.values()], requests, topicCount: topics.size };
}

function normalizeSnapshot(snapshot = {}) {
  if (snapshot.schemaVersion === NGA_SCHEMA) return snapshot;
  // The old reply metric covered the whole board. Topic counts are unchanged.
  const { backfill, backfillUpdatedAt, ...rest } = snapshot;
  return { ...rest, schemaVersion: NGA_SCHEMA, days: (snapshot.days || []).map(({ replies, ...row }) => row) };
}
function mergeSnapshot(previous, result, now = new Date()) {
  previous = normalizeSnapshot(previous);
  const days = new Map(previous.days.map(row => [row.date, row]));
  for (const row of result.days) {
    if (!Number.isSafeInteger(row.topics) || row.topics < 0 || !Number.isSafeInteger(row.replies) || row.replies < 0) {
      throw new Error('NGA 统计值无效');
    }
    days.set(row.date, row);
  }
  return {
    ...previous,
    schemaVersion: NGA_SCHEMA, boardId: '510567', sourceUrl: BOARD_URL, timezone: 'Asia/Shanghai',
    updatedAt: new Date(now).toISOString(), lastAttemptAt: new Date(now).toISOString(),
    status: 'ok', lastError: null,
    days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}
function toCharts(snapshot = {}) {
  snapshot = normalizeSnapshot(snapshot);
  return METRICS.map(metric => {
    const note = metric.key === 'replies'
      ? '北京时间；只统计当天新帖内当天发布的回帖，不含首帖。仅统计公开可见内容。'
      : '北京时间；按主题创建日统计公开可见新帖。';
    const days = (snapshot.days || []).filter(row => /^20\d{2}-\d{2}-\d{2}$/.test(row.date) && Number.isSafeInteger(row[metric.key]) && row[metric.key] >= 0);
    const last = days.at(-1);
    const today = shanghaiDay();
    const fresh = snapshot.status === 'ok' && last?.date === today;
    const collected = snapshot.updatedAt ? new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(new Date(snapshot.updatedAt)) : '--';
    const message = !last ? '等待首次完整采集；尚无统计数据。' :
      `${last.date}${last.complete ? ' 全日' : ' 当日累计'}；采集于 ${collected}（北京时间）。`;
    return {
      id: metric.id, title: metric.title, unit: metric.unit, decimals: 0, frequency: '日度',
      sourceName: 'NGA 杂谈版（fid=510567）', sourceUrl: BOARD_URL,
      description: note, activityNote: message + (!fresh && last ? ' 当前显示上次成功采集数据。' : '') + note +
        (snapshot.backfill ? ' 历史回填' + ({ pending: '进行中', paused: '已暂停（保留进度）', done: '已完成', exhausted: '已到可读边界' }[snapshot.backfill.status] || '等待中') + '，已完成' + snapshot.backfill.completedDays + '天。' : ''),
      backfill: snapshot.backfill || null,
      collectedAt: snapshot.updatedAt || null, dataFallback: Boolean(last && !fresh),
      disablePercentile: true,
      items: days.map(row => ({ date: row.date, value: row[metric.key], partial: !row.complete })),
      error: last ? null : '等待首次完整采集',
    };
  });
}
module.exports = { BOARD_URL, METRICS, shanghaiDay, shiftDay, collectionStart, timestamp, NGA_SCHEMA, normalizeSnapshot, readBoardDocument, readThreadDocument, collect, mergeSnapshot, toCharts };
