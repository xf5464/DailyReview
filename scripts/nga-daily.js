'use strict';

const BOARD_URL = 'https://bbs.nga.cn/thread.php?fid=510567';
const DAY = 86400000;
const NGA_SCHEMA = 3;
const METRICS = [
  { id: 'ngaDailyTopics', title: 'NGA 每日新帖', key: 'topics', unit: '帖' },
  { id: 'ngaDailyReplies', title: 'NGA 新帖累计回复', key: 'replies', unit: '条' },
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
  // Close yesterday independently of the long historical cursor, then refresh
  // today. This prevents missing recent days during multi-day backfills.
  return shiftDay(today, -1);
}
function timestamp(text) {
  const match = String(text || '').trim().match(/^(?:(20\d{2})|(\d{2}))-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) throw new Error('NGA 时间格式变化：' + String(text).slice(0, 60));
  const date = `${match[1] || '20' + match[2]}-${match[3]}-${match[4]}`;
  const value = Date.parse(`${date}T${match[5]}:${match[6]}:${match[7] || '00'}+08:00`);
  if (!Number.isFinite(value)) throw new Error('NGA 日期无效');
  return { date, value };
}

// This extractor runs in a normal browser document. Store IDs, times and counters only:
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
async function collect({ readBoard, from, now = new Date(), maxPages = 700, onProgress = () => {} }) {
  const { newWindowState, collectWindowBatch } = require('./nga-backfill');
  const state = newWindowState(from, now);
  const result = await collectWindowBatch({ state, readBoard, maxPages, now, onProgress });
  if (!result.done) throw new Error('NGA 达到单次页数上限，未发布不完整统计');
  return { days: result.days, requests: result.requests, topicCount: state.topics.length };
}

function normalizeSnapshot(snapshot = {}) {
  if (snapshot.schemaVersion === NGA_SCHEMA) return snapshot;
  // Older schemas counted replies by posting time. Never reuse those reply totals.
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
      ? '按北京时间发帖日分组；汇总这些新帖在采集时的累计回复数（含后续日期回复，不含首帖）。历史值会随采集更新；仅统计公开可见内容。'
      : '北京时间；按主题创建日统计公开可见新帖。';
    const days = (snapshot.days || []).filter(row => /^20\d{2}-\d{2}-\d{2}$/.test(row.date) && Number.isSafeInteger(row[metric.key]) && row[metric.key] >= 0);
    const last = days.at(-1);
    const today = shanghaiDay();
    const fresh = snapshot.status === 'ok' && last?.date === today;
    const captureTime = last?.collectedAt || snapshot.updatedAt;
    const collected = captureTime ? new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(new Date(captureTime)) : '--';
    const message = !last ? '等待首次完整采集；尚无统计数据。' :
      `${last.date}${last.complete ? ' 全日' : ' 当日累计'}；采集于 ${collected}（北京时间）。`;
    return {
      id: metric.id, title: metric.title, unit: metric.unit, decimals: 0, frequency: '日度',
      sourceName: 'NGA 杂谈版（fid=510567）', sourceUrl: BOARD_URL,
      description: note, activityNote: message + (!fresh && last ? ' 当前显示上次成功采集数据。' : '') + note +
        (snapshot.backfill ? ' 历史回填' + ({ pending: '进行中', paused: '已暂停（保留进度）', cooldown: '冷却中（到期自动续采）', done: '已完成', exhausted: '已到可读边界' }[snapshot.backfill.status] || '等待中') + '，已完成' + snapshot.backfill.completedDays + '天。' : ''),
      backfill: snapshot.backfill || null,
      collectedAt: captureTime || null, dataFallback: Boolean(last && !fresh),
      disablePercentile: true,
      items: days.map(row => ({ date: row.date, value: row[metric.key], partial: !row.complete, collectedAt: row.collectedAt || snapshot.updatedAt || null })),
      error: last ? null : '等待首次完整采集',
    };
  });
}
module.exports = { BOARD_URL, METRICS, shanghaiDay, shiftDay, collectionStart, timestamp, NGA_SCHEMA, normalizeSnapshot, readBoardDocument, collect, mergeSnapshot, toCharts };
