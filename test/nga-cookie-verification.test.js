'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {validateRows,resumePlan}=require('../scripts/verify-nga-cookie');
const {NGA_SCHEMA}=require('../scripts/nga-daily');
test('cookie verification requires readable board fields before resuming the same checkpoint',()=>{
 assert.throws(()=>validateRows({rows:[]}),/为空/);
 assert.throws(()=>validateRows({rows:[{tid:'1',replyCount:null}]}),/无效/);
 validateRows({rows:[{tid:'1',replyCount:2,created:'26-12-05 12:00'}]});
 const plan={schemaVersion:NGA_SCHEMA,status:'cooldown',retryAfter:'2026-12-06T12:00:00Z',lastError:'rate limit',cursor:{boardPage:101,topics:[{tid:'1'}]}};
 const next=resumePlan(plan,new Date('2026-12-06T04:00:00Z'));
 assert.equal(next.status,'pending');assert.equal(next.retryAfter,null);assert.equal(next.lastError,null);
 assert.deepEqual(next.cursor,plan.cursor);assert.equal(plan.status,'cooldown');
 assert.throws(()=>resumePlan({...plan,cursor:{done:true}}),/不适用/);
});
