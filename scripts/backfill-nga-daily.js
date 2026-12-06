'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { timestamp, BOARD_URL, NGA_SCHEMA, normalizeSnapshot, shanghaiDay, shiftDay, readBoardDocument } = require('./nga-daily');
const { newWindowState, collectWindowBatch, completedWindowDays, compactCheckpoint, mergeBackfilledDay } = require('./nga-backfill');
const { openNgaBrowser } = require('./refresh-nga-daily');
const OUTPUT = path.join(__dirname, 'data/nga-daily.json');
const CHECKPOINT = path.join(__dirname, 'data/nga-backfill-state.json');

function configurePlan(plan, requested, now = new Date()) {
  const current = plan.schemaVersion === NGA_SCHEMA ? plan : {};
  const value = requested || current.lookbackDays || 30;
  const lookbackDays = value === 'all' ? 'all' : Number(value);
  if (lookbackDays !== 'all' && (!Number.isInteger(lookbackDays) || lookbackDays < 1 || lookbackDays > 3650)) throw new Error('回填范围须为1–3650天或all');
  const restarting = Boolean(requested) || !current.cursor || current.cursor.done;
  const targetDate = restarting ? (lookbackDays === 'all' ? '2000-01-01' : shiftDay(shanghaiDay(now), -lookbackDays)) : current.targetDate;
  return { ...current, schemaVersion: NGA_SCHEMA, lookbackDays, targetDate,
    status: restarting ? 'pending' : current.status || 'pending',
    cursor: restarting ? newWindowState(targetDate, now) : current.cursor };
}
function retryableRateLimit(message) {
  return !/验证码|CAPTCHA|禁止.*自动|automated traffic/i.test(message || '') && /刷新过快|ERROR:?\s*2048|\b429\b|rate.?limit/i.test(message || '');
}
function retryableNetworkError(message) {
  const text = String(message || '');
  if (/验证码|CAPTCHA|禁止.*自动|automated traffic|必须登录|NGA_COOKIE|\b(?:401|403)\b/i.test(text)) return false;
  return /page\.goto:.*Timeout|navigation.*timed? ?out|net::ERR_(?:TIMED_OUT|CONNECTION_TIMED_OUT|CONNECTION_RESET|CONNECTION_CLOSED|NAME_NOT_RESOLVED|INTERNET_DISCONNECTED)|\b(?:ETIMEDOUT|ECONNRESET|EAI_AGAIN)\b|NGA_HTTP_50[0234]/i.test(text);
}
function deferCollectionError(plan, error, now = new Date()) {
  plan.lastError = error.message;
  let minutes;
  if (retryableRateLimit(error.message)) {
    plan.rateLimitStreak = (plan.rateLimitStreak || 0) + 1;
    plan.networkErrorStreak = 0;
    minutes = Math.min(360, 30 * 2 ** Math.min(4, plan.rateLimitStreak - 1));
    plan.retryReason = 'rate_limit';
  } else if (/^NGA_EMPTY_BOARD_PAGE:\d+$/.test(error.message)) {
    plan.emptyPageStreak = (plan.emptyPageStreak || 0) + 1;
    plan.retryReason = 'empty_page';
    if (plan.emptyPageStreak > 3) { plan.status = 'paused'; plan.retryAfter = null; return; }
    minutes = 15 * 2 ** (plan.emptyPageStreak - 1);
  } else if (retryableNetworkError(error.message)) {
    plan.networkErrorStreak = (plan.networkErrorStreak || 0) + 1;
    minutes = Math.min(60, 5 * 2 ** Math.min(4, plan.networkErrorStreak - 1));
    plan.retryReason = 'network';
  } else {
    plan.status = 'paused'; plan.retryAfter = null; plan.retryReason = null; return;
  }
  plan.status = 'cooldown';
  plan.retryAfter = new Date(new Date(now).getTime() + minutes * 60000).toISOString();
}
function shouldRun(plan, now = new Date(), resumeOnly = false) {
  if (plan.status === 'paused') {
    // Old checkpoints paused forever on navigation timeouts. Recover only
    // recognized transient errors after at least five minutes.
    const stoppedAt = Date.parse(plan.lastAttemptAt);
    if (!retryableNetworkError(plan.lastError) || !Number.isFinite(stoppedAt) || new Date(now).getTime() < stoppedAt + 5 * 60000) return false;
  }
  if (plan.retryAfter && Date.parse(plan.retryAfter) > new Date(now).getTime()) return false;
  if (plan.status === 'cooldown' && (!plan.retryAfter || Date.parse(plan.retryAfter) > new Date(now).getTime())) return false;
  if (resumeOnly && (!plan.cursor || plan.cursor.done)) return false;
  return true;
}
function recoverCompletedDays(snapshot, plan, now = new Date()) {
  if (!plan.cursor) return snapshot;
  for (const day of completedWindowDays(plan.cursor, now).filter(row => row.complete)) snapshot = mergeBackfilledDay(snapshot, day, now);
  return snapshot;
}
async function inspectNeighbors(page, read) {
  const results = [];
  for (const number of [page - 1, page + 1].filter(n => n > 0)) {
    try {
      const result = await read(BOARD_URL + '&order_by=postdatedesc&page=' + number, readBoardDocument, '#m_pbtntop a[href]');
      const dates = (result.rows || []).map(row => timestamp(row.created).date).sort();
      results.push({page: number, topics: dates.length, oldest: dates[0] || null, newest: dates.at(-1) || null});
    } catch { results.push({page: number, unreadable: true}); }
  }
  return results;
}

function atomicJson(file, data) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(data) + '\n');
  fs.renameSync(file + '.tmp', file);
}
async function main() {
  const now = new Date();
  let snapshot = normalizeSnapshot(JSON.parse(fs.readFileSync(OUTPUT, 'utf8')));
  const plan = configurePlan(fs.existsSync(CHECKPOINT) ? JSON.parse(fs.readFileSync(CHECKPOINT, 'utf8')) : {}, process.env.NGA_BACKFILL_DAYS, now);
  let browser;
  let openedReader;
  snapshot = recoverCompletedDays(snapshot, plan, now);
  if (shouldRun(plan, now)) {
    plan.status = 'pending';
    plan.retryAfter = null;
    try {
      const opened = await openNgaBrowser();
      browser = opened.browser;
      openedReader = opened.read;
      const budget = Number(process.env.NGA_BACKFILL_MAX_PAGES || 40);
      if (!Number.isInteger(budget) || budget < 1 || budget > 500) throw new Error('回填批次页数须为1–500');
      const result = await collectWindowBatch({ state: plan.cursor, maxPages: budget, now,
        readBoard: page => opened.read(BOARD_URL + '&order_by=postdatedesc&page=' + page, readBoardDocument, 'tr.topicrow a.topic'),
        onProgress: progress => { if (progress.requests === 1 || progress.requests % 25 === 0) console.log(JSON.stringify(progress)); },
      });
      for (const day of result.days.filter(row => row.complete)) snapshot = mergeBackfilledDay(snapshot, day, now);
      plan.status = result.done ? 'done' : 'pending';
      plan.lastError = null;
      plan.rateLimitStreak = 0;
      plan.networkErrorStreak = 0;
      plan.emptyPageStreak = 0;
      plan.retryReason = null;
      console.log('新帖累计回复回填：' + JSON.stringify({ status: plan.status, pages: result.requests, nextPage: plan.cursor.boardPage, completedDates: result.days.filter(row => row.complete).length }));
    } catch (error) {
      if (/^NGA_EMPTY_BOARD_PAGE:\d+$/.test(error.message) && plan.emptyPageDiagnostic?.page !== plan.cursor.boardPage) {
        plan.emptyPageDiagnostic = {page: plan.cursor.boardPage, neighbors: await inspectNeighbors(plan.cursor.boardPage, openedReader)};
        console.log('NGA空页相邻页检查：' + JSON.stringify(plan.emptyPageDiagnostic));
      }
      deferCollectionError(plan, error, new Date());
      console.warn('回填已暂停，保留检查点：' + error.message);
      if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '\nNGA历史回填暂停，已保留进度：' + error.message + '\n');
    } finally { if (browser) await browser.close(); }
  }
  // Even when a later page failed, validated complete dates are publishable.
  snapshot = recoverCompletedDays(snapshot, plan, now);
  compactCheckpoint(plan.cursor);
  plan.lastAttemptAt = new Date().toISOString();
  const completedDays = snapshot.days.filter(row => row.complete && Number.isSafeInteger(row.replies) && row.date >= plan.targetDate).length;
  snapshot.backfill = { status: plan.status, targetDate: plan.targetDate, nextDate: plan.cursor.oldest, completedDays, lastError: plan.lastError || null, retryAfter: plan.retryAfter || null };
  atomicJson(OUTPUT, snapshot);
  atomicJson(CHECKPOINT, plan);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'continue_backfill=' + String(plan.status === 'pending') + '\n');
}
if (require.main === module) {
  if (process.argv.includes('--should-run')) {
    const plan = fs.existsSync(CHECKPOINT) ? JSON.parse(fs.readFileSync(CHECKPOINT, 'utf8')) : {};
    const run = shouldRun(plan, new Date(), process.env.NGA_RESUME_ONLY === 'true');
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'run=' + String(run) + '\n');
    console.log(run ? '继续采集' : '冷却、暂停或本轮已完成；本次不访问NGA');
  } else main().catch(error => { console.error(error); process.exitCode = 1; });
}
module.exports = { inspectNeighbors, configurePlan, retryableRateLimit, retryableNetworkError, deferCollectionError, deferRateLimit: deferCollectionError, shouldRun, recoverCompletedDays };
