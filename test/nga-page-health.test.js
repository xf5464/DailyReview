'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {navigationOnlyBoard}=require('../scripts/nga-page-health');
const {deferCollectionError,inspectNeighbors}=require('../scripts/backfill-nga-daily');
const url='https://bbs.nga.cn/thread.php?fid=510567&page=1159';
test('only correct, unobstructed navigation pages qualify as empty pages',()=>{
 const health={board:true,page:1159,navigation:true,topicRows:0,topicLinks:0,denied:false};
 assert.equal(navigationOnlyBoard(health,url),true);
 for(const change of [{board:false},{page:1},{navigation:false},{topicRows:1},{topicLinks:1},{denied:true}])assert.equal(navigationOnlyBoard({...health,...change},url),false);
});
test('empty pages retain their cursor and get bounded cooldowns, never zero counts or page skipping',()=>{
 const plan={cursor:{boardPage:1159}};const now=new Date('2026-12-06T12:00:00Z');
 for(const minutes of [15,30,60]){deferCollectionError(plan,Error('NGA_EMPTY_BOARD_PAGE:1159'),now);assert.equal(plan.status,'cooldown');assert.equal(Date.parse(plan.retryAfter)-now,minutes*60000);}
 deferCollectionError(plan,Error('NGA_EMPTY_BOARD_PAGE:1159'),now);assert.equal(plan.status,'paused');assert.equal(plan.cursor.boardPage,1159);
});
test('adjacent page diagnostics store only counts and dates',async()=>{
 const calls=[];const result=await inspectNeighbors(1159,async url=>{calls.push(url);return {rows:[{created:'26-07-18 10:00',tid:'123',username:'not-retained'}]};});
 assert.equal(calls.length,2);assert.deepEqual(result,[{page:1158,topics:1,oldest:'2026-07-18',newest:'2026-07-18'},{page:1160,topics:1,oldest:'2026-07-18',newest:'2026-07-18'}]);
});
