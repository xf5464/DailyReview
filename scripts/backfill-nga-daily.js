'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { BOARD_URL, NGA_SCHEMA, normalizeSnapshot, shanghaiDay, shiftDay, readBoardDocument } = require('./nga-daily');
const { newWindowState, collectWindowBatch, mergeBackfilledDay } = require('./nga-backfill');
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
function atomicJson(file, data) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(data) + '\n');
  fs.renameSync(file + '.tmp', file);
}
async function main() {
  const now = new Date();
  let snapshot = normalizeSnapshot(JSON.parse(fs.readFileSync(OUTPUT, 'utf8')));
  const plan = configurePlan(fs.existsSync(CHECKPOINT) ? JSON.parse(fs.readFileSync(CHECKPOINT, 'utf8')) : {}, process.env.NGA_BACKFILL_DAYS, now);
  let browser;
  if (plan.status !== 'paused') {
    try {
      const opened = await openNgaBrowser();
      browser = opened.browser;
      const budget = Number(process.env.NGA_BACKFILL_MAX_PAGES || 120);
      if (!Number.isInteger(budget) || budget < 1 || budget > 500) throw new Error('回填批次页数须为1–500');
      const result = await collectWindowBatch({ state: plan.cursor, maxPages: budget, now,
        readBoard: page => opened.read(BOARD_URL + '&order_by=postdatedesc&page=' + page, readBoardDocument, 'tr.topicrow a.topic'),
        onProgress: progress => { if (progress.requests === 1 || progress.requests % 25 === 0) console.log(JSON.stringify(progress)); },
      });
      for (const day of result.days.filter(row => row.complete)) snapshot = mergeBackfilledDay(snapshot, day, now);
      plan.status = result.done ? 'done' : 'pending';
      plan.lastError = null;
      console.log('新帖累计回复回填：' + JSON.stringify({ status: plan.status, pages: result.requests, nextPage: plan.cursor.boardPage, completedDates: result.days.filter(row => row.complete).length }));
    } catch (error) {
      plan.status = 'paused';
      plan.lastError = error.message;
      console.warn('回填已暂停，保留检查点：' + error.message);
      if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '\nNGA历史回填暂停，已保留进度：' + error.message + '\n');
    } finally { if (browser) await browser.close(); }
  }
  plan.lastAttemptAt = now.toISOString();
  const completedDays = snapshot.days.filter(row => row.complete && Number.isSafeInteger(row.replies) && row.date >= plan.targetDate).length;
  snapshot.backfill = { status: plan.status, targetDate: plan.targetDate, nextDate: plan.cursor.oldest, completedDays, lastError: plan.lastError || null };
  atomicJson(OUTPUT, snapshot);
  atomicJson(CHECKPOINT, plan);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'continue_backfill=' + String(plan.status === 'pending') + '\n');
}
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { configurePlan };
