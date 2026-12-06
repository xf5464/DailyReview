'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { NGA_SCHEMA, normalizeSnapshot, toCharts } = require('../scripts/nga-daily');
const { newWindowState, collectWindowBatch, mergeBackfilledDay } = require('../scripts/nga-backfill');
const { configurePlan } = require('../scripts/backfill-nga-daily');
const now = new Date('2026-12-05T02:00:00Z');
const row = (tid, date, replies) => ({ tid: String(tid), created: '26-12-' + date + ' 08:00', replyCount: replies });

test('serialized checkpoint counts each thread once and only publishes passed dates', async () => {
  let state = newWindowState('2026-12-02', now);
  const pages = [[row(1,'05',2),row(2,'04',20)], [row(2,'04',21),row(3,'04',30)],
    [row(4,'03',40),row(5,'02',50)], [row(6,'01',999)]];
  const readBoard = async page => ({ rows: pages[page-1], maxPage:4 });
  let result = await collectWindowBatch({state,readBoard,maxPages:1,now});
  assert.deepEqual(result.days, [], 'page can still bisect today');
  state = JSON.parse(JSON.stringify(state));
  result = await collectWindowBatch({state,readBoard,maxPages:1,now});
  assert.deepEqual(result.days.map(x=>x.date), ['2026-12-05']);
  state = JSON.parse(JSON.stringify(state));
  result = await collectWindowBatch({state,readBoard,maxPages:1,now});
  assert.deepEqual(result.days.map(x=>x.date), ['2026-12-04','2026-12-05']);
  assert.equal(result.days[0].topics,2);
  assert.equal(result.days[0].replies,51);
  result = await collectWindowBatch({state,readBoard,maxPages:1,now});
  assert.equal(result.done,true);
  assert.deepEqual(result.days.map(x=>x.replies), [50,40,51,2]);
  assert.equal(state.totalRequests,4);
});

test('failed or invalid page leaves its checkpoint unchanged and can resume', async () => {
  const state = newWindowState('2026-12-02',now);
  const before = JSON.stringify(state);
  await assert.rejects(collectWindowBatch({state,now,readBoard:async()=>({maxPage:1,rows:[row(1,'04',2),row(2,'03',null)]})}), /字段缺失/);
  assert.equal(JSON.stringify(state),before);
  await assert.rejects(collectWindowBatch({state,now,readBoard:async()=>{throw Error('network');}}), /network/);
  assert.equal(JSON.stringify(state),before);
  const result=await collectWindowBatch({state,now,readBoard:async()=>({maxPage:1,rows:[row(1,'04',2)]})});
  assert.equal(result.done,true);
  assert.equal(result.days[0].date,'2026-12-04','unreadable earlier history is not zero');
});

test('repeated pages pause instead of silently accepting incomplete history', async () => {
  const state=newWindowState('2026-12-02',now);
  await assert.rejects(collectWindowBatch({state,now,readBoard:async()=>({maxPage:5,rows:[row(1,'05',0)]})}),/重复页面/);
  assert.equal(state.boardPage,2);
});

test('old reply scopes are invalidated while same-scope cumulative history remains revisable', () => {
  const previous={schemaVersion:2,updatedAt:now.toISOString(),days:[{date:'2026-12-04',topics:3,replies:99,complete:true}],backfill:{status:'pending'}};
  assert.equal(normalizeSnapshot(previous).days[0].replies,undefined);
  assert.equal(toCharts(previous)[1].items.length,0);
  assert.equal(normalizeSnapshot(previous).backfill,undefined);
  let next=mergeBackfilledDay(previous,{date:'2026-12-04',topics:3,replies:130,complete:true},now);
  next=mergeBackfilledDay(next,{date:'2026-12-04',topics:3,replies:135,complete:true},new Date('2026-12-05T03:00:00Z'));
  assert.equal(next.days[0].replies,135);
  assert.equal(next.updatedAt,previous.updatedAt,'history does not renew today');
  assert.equal(next.days[0].collectedAt,'2026-12-05T03:00:00.000Z');
  assert.match(toCharts(next)[1].activityNote,/累计回复数/);
  assert.match(toCharts(next)[1].activityNote,/后续日期/);
});

test('plans migrate old checkpoints, resume pending scans and refresh historical cohorts each cycle', () => {
  const p=configurePlan({schemaVersion:2,cursor:{stage:'threads'},lookbackDays:999},'',now);
  assert.equal(p.schemaVersion,NGA_SCHEMA);
  assert.equal(p.targetDate,'2026-11-05');
  assert.equal(p.cursor.boardPage,1);
  p.cursor.boardPage=7;
  assert.equal(configurePlan(p,'',now).cursor.boardPage,7);
  p.cursor.done=true;
  assert.equal(configurePlan(p,'',now).cursor.boardPage,1,'later cycles re-read current cumulative reply counters');
  assert.equal(configurePlan(p,'7',now).targetDate,'2026-11-28');
  assert.equal(configurePlan(p,'all',now).targetDate,'2000-01-01');
  assert.throws(()=>configurePlan({},'0',now),/范围/);
});

test('rate limits cool down before an automatic retry and repeated limits back off', () => {
  const { deferRateLimit, shouldRun } = require('../scripts/backfill-nga-daily');
  const plan={schemaVersion:NGA_SCHEMA,targetDate:'2026-12-02',cursor:newWindowState('2026-12-02',now)};
  plan.cursor.boardPage=101;
  deferRateLimit(plan,Error('(ERROR:2048) 刷新过快 请等候数秒再行访问'),now);
  assert.equal(plan.status,'cooldown');
  assert.equal(plan.retryAfter,'2026-12-05T02:30:00.000Z');
  assert.equal(shouldRun(plan,new Date('2026-12-05T02:29:59Z')),false);
  assert.equal(shouldRun(plan,new Date('2026-12-05T02:30:00Z')),true);
  assert.equal(configurePlan(plan,'',now).cursor.boardPage,101,'resume never starts from page one');
  deferRateLimit(plan,Error('429 rate limit'),new Date('2026-12-05T02:30:00Z'));
  assert.equal(plan.retryAfter,'2026-12-05T03:30:00.000Z');
  for(let n=0;n<10;n++) deferRateLimit(plan,Error('刷新过快'),now);
  assert.equal(plan.retryAfter,'2026-12-05T08:00:00.000Z','cooldown is capped at six hours');
  deferRateLimit(plan,Error('CAPTCHA 验证码'),now);
  assert.equal(plan.status,'paused');
  assert.equal(shouldRun(plan,new Date('2027-01-01')),false,'verification never retries automatically');
  assert.equal(shouldRun({cursor:{done:true}},now,true),false,'half-hour timer does not restart completed scans');
});

test('a late-page failure still publishes already completed dates from the saved cursor', async () => {
  const { recoverCompletedDays } = require('../scripts/backfill-nga-daily');
  const state=newWindowState('2026-12-02',now);
  await assert.rejects(collectWindowBatch({state,now,readBoard:async page=>{
    if(page===3) throw Error('刷新过快');
    return {maxPage:5,rows:page===1?[row(1,'05',1),row(2,'04',20)]:[row(3,'03',30),row(4,'02',40)]};
  }}),/刷新过快/);
  const next=recoverCompletedDays({schemaVersion:NGA_SCHEMA,updatedAt:now.toISOString(),days:[]},{cursor:JSON.parse(JSON.stringify(state))},now);
  assert.deepEqual(next.days.map(x=>[x.date,x.topics,x.replies]),[['2026-12-04',1,20]]);
  assert.equal(next.updatedAt,now.toISOString());
  assert.equal(state.boardPage,3);
});

test('compacted history checkpoints keep boundary deduplication without zeroing published days', async()=>{
 const {compactCheckpoint}=require('../scripts/nga-backfill');
 const state=newWindowState('2026-12-01',now);
 const pages=[[row(1,'05',1),row(2,'04',20)],[row(3,'03',30),row(4,'02',40)],
   [row(4,'02',41),row(5,'02',50)],[row(6,'01',60)],[row(7,'01',70),{tid:'8',created:'26-11-30 12:00',replyCount:100}]];
 const readBoard=async n=>({rows:pages[n-1],maxPage:5});
 let snapshot={schemaVersion:NGA_SCHEMA,days:[]};
 const {recoverCompletedDays}=require('../scripts/backfill-nga-daily');
 for(let n=0;n<5;n++){
  await collectWindowBatch({state,readBoard,now,maxPages:1});
  snapshot=recoverCompletedDays(snapshot,{cursor:state},now);
  compactCheckpoint(state);
  assert.ok(state.signatures.every(value=>/^[a-f0-9]{64}$/.test(value)));
  assert.ok(state.topics.every(x=>x.date<=state.publishThrough));
 }
 assert.deepEqual(snapshot.days.map(x=>[x.date,x.replies]),[
  ['2026-12-01',130],['2026-12-02',91],['2026-12-03',30],['2026-12-04',20]]);
 assert.deepEqual(state.topics,[]);
 assert.deepEqual(require('../scripts/nga-backfill').completedWindowDays(state,now),[]);
});

test('transient network failures back off from five minutes and preserve the failed-page cursor',()=>{
 const {deferCollectionError,retryableNetworkError,shouldRun}=require('../scripts/backfill-nga-daily');
 const plan={schemaVersion:NGA_SCHEMA,cursor:{boardPage:1040,topics:[{tid:'1'}]}};
 const error=Error('page.goto: Timeout 45000ms exceeded.');
 deferCollectionError(plan,error,now);
 assert.equal(plan.status,'cooldown');assert.equal(plan.retryReason,'network');
 assert.equal(plan.retryAfter,'2026-12-05T02:05:00.000Z');
 assert.equal(shouldRun(plan,new Date('2026-12-05T02:04:59Z')),false);
 assert.equal(shouldRun(plan,new Date('2026-12-05T02:05:00Z')),true);
 deferCollectionError(plan,error,now);assert.equal(plan.retryAfter,'2026-12-05T02:10:00.000Z');
 for(let n=0;n<10;n++)deferCollectionError(plan,error,now);
 assert.equal(plan.retryAfter,'2026-12-05T03:00:00.000Z');assert.equal(plan.cursor.boardPage,1040);
 for(const message of ['net::ERR_CONNECTION_RESET','net::ERR_NAME_NOT_RESOLVED','NGA_HTTP_503'])assert.equal(retryableNetworkError(message),true);
 for(const message of ['CAPTCHA page.goto: Timeout','NGA_HTTP_403','字段缺失','NGA_COOKIE 格式无效'])assert.equal(retryableNetworkError(message),false);
 deferCollectionError(plan,Error('验证码 page.goto: Timeout'),now);assert.equal(plan.status,'paused');
 const old={status:'paused',lastError:error.message,lastAttemptAt:now.toISOString(),cursor:{boardPage:1040}};
 assert.equal(shouldRun(old,new Date('2026-12-05T02:04:00Z')),false);
 assert.equal(shouldRun(old,new Date('2026-12-05T02:06:00Z')),true);
 assert.equal(shouldRun({...old,lastError:'缺少登录权限'},new Date('2026-12-05T03:00:00Z')),false);
});
