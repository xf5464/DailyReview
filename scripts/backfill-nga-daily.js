'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { BOARD_URL, NGA_SCHEMA, normalizeSnapshot, shanghaiDay, shiftDay, readBoardDocument, readThreadDocument } = require('./nga-daily');
const { newDayState, collectDayBatch, mergeBackfilledDay } = require('./nga-backfill');
const { openNgaBrowser } = require('./refresh-nga-daily');
const OUTPUT = path.join(__dirname, 'data/nga-daily.json');
const CHECKPOINT = path.join(__dirname, 'data/nga-backfill-state.json');

function nextMissingDay(snapshot, targetDate, now = new Date()) {
  const complete = new Set(normalizeSnapshot(snapshot).days.filter(row => row.complete && Number.isSafeInteger(row.replies) && row.replies >= 0).map(row => row.date));
  for (let date = shiftDay(shanghaiDay(now), -1); date >= targetDate; date = shiftDay(date, -1)) {
    if (!complete.has(date)) return date;
  }
  return null;
}
function configurePlan(plan, requested, now = new Date()) {
  const today = shanghaiDay(now);
  const value = requested || plan.lookbackDays || 30;
  const lookbackDays = value === 'all' ? 'all' : Number(value);
  if (lookbackDays !== 'all' && (!Number.isInteger(lookbackDays) || lookbackDays < 1 || lookbackDays > 3650)) throw new Error('回填范围须为1–3650天或all');
  const targetDate = requested || !plan.targetDate ? (lookbackDays === 'all' ? '2000-01-01' : shiftDay(today, -lookbackDays)) : plan.targetDate;
  const current = plan.schemaVersion === NGA_SCHEMA ? plan : {};
  return { ...current, schemaVersion: NGA_SCHEMA, lookbackDays, targetDate,
    status: requested && current.status === 'paused' ? 'pending' : current.status || 'pending',
    cursor: current.cursor?.schemaVersion === NGA_SCHEMA && current.cursor.date >= targetDate ? current.cursor : null };
}
function atomicJson(file, data) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(data) + '\n');
  fs.renameSync(file + '.tmp', file);
}
async function main() {
  const now = new Date();
  let snapshot = normalizeSnapshot(JSON.parse(fs.readFileSync(OUTPUT, 'utf8')));
  let plan = configurePlan(fs.existsSync(CHECKPOINT) ? JSON.parse(fs.readFileSync(CHECKPOINT, 'utf8')) : {}, process.env.NGA_BACKFILL_DAYS, now);
  let browser;
  const effectiveTarget = plan.historyBoundaryDate && plan.historyBoundaryDate > plan.targetDate ? plan.historyBoundaryDate : plan.targetDate;
  if (plan.cursor?.stage === 'exhausted') plan.cursor = null;
  let nextDate = plan.cursor?.date || nextMissingDay(snapshot, effectiveTarget, now);
  if (nextDate && plan.status !== 'paused') {
    plan.cursor ||= newDayState(nextDate, now);
    plan.status = 'pending';
    try {
      const opened = await openNgaBrowser();
      browser = opened.browser;
      const read = opened.read;
      const budget = Number(process.env.NGA_BACKFILL_MAX_PAGES || 180);
      if (!Number.isInteger(budget) || budget < 1 || budget > 500) throw new Error('回填批次页数须为1–500');
      const result = await collectDayBatch({ state: plan.cursor, maxPages: budget,
        readBoard: page => read(BOARD_URL + '&page=' + page, readBoardDocument, 'tr.topicrow a.topic'),
        readThread: (tid, page) => read(`https://bbs.nga.cn/read.php?tid=${tid}&page=${page}`, readThreadDocument, '[id^="postdate"]'),
        onProgress: progress => { if (progress.batchPages === 1 || progress.batchPages % 50 === 0) console.log(JSON.stringify(progress)); },
      });
      if (result.exhausted) {
        plan.status = 'exhausted';
        plan.historyBoundaryDate = shanghaiDay(new Date(plan.cursor.earliestCreated));
        plan.cursor = null;
        nextDate = null;
        plan.lastError = '已到公开可读取历史边界，未将更早日期记为零';
      } else if (result.done) {
        snapshot = mergeBackfilledDay(snapshot, result.day, now);
        console.log(`已回填 ${result.day.date}：新帖 ${result.day.topics}，回帖 ${result.day.replies}`);
        plan.cursor = null;
        plan.lastCompletedDate = result.day.date;
        nextDate = nextMissingDay(snapshot, effectiveTarget, now);
        plan.status = nextDate ? 'pending' : plan.historyBoundaryDate ? 'exhausted' : 'done';
        plan.lastError = null;
      }
      console.log('回填批次完成：' + JSON.stringify({ date: nextDate, status: plan.status, pages: result.requests,
        stage: plan.cursor?.stage, completedTopics: plan.cursor?.threadIndex, totalTopics: plan.cursor?.topics.length }));
    } catch (error) {
      plan.status = 'paused';
      plan.lastError = error.message;
      console.warn('回填已暂停，保留检查点：' + error.message);
      if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '\nNGA历史回填暂停，已保留进度：' + error.message + '\n');
    } finally { if (browser) await browser.close(); }
  } else if (!nextDate) plan.status = plan.historyBoundaryDate ? 'exhausted' : 'done';
  plan.lastAttemptAt = now.toISOString();
  plan.nextDate = nextDate;
  const completedDays = (snapshot.days || []).filter(row => row.complete && Number.isSafeInteger(row.replies) && row.replies >= 0 && row.date >= plan.targetDate).length;
  snapshot.backfill = { status: plan.status, targetDate: plan.targetDate, nextDate, completedDays, lastError: plan.lastError || null };
  atomicJson(OUTPUT, snapshot);
  atomicJson(CHECKPOINT, plan);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'continue_backfill=' + String(plan.status === 'pending' && Boolean(nextDate)) + '\n');
}
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { nextMissingDay, configurePlan };
