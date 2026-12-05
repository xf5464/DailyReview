'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const source=fs.readFileSync('cloudflare/dailyreview-cron-hot-news.js','utf8').replaceAll('export async function','async function').replace('export default','const worker =');
function harness(ok=true){
  const calls=[];
  const value=new Function('fetch','Response',source+';return {worker,dispatchNga};')(async(url,options)=>{calls.push({url,...options});return {ok,status:ok?204:403};},Response);
  return {...value,calls};
}
test('external clocks dispatch normal collection, daily NGA and resume-only NGA independently',async()=>{
 const h=harness();const pending=[];const env={GITHUB_TOKEN:'test'};const ctx={waitUntil:p=>pending.push(p)};
 for(const cron of ['17 1,4,7,10,13,16,19,22 * * *','27 1,7,13,19 * * *','17,47 * * * *']) await h.worker.scheduled({cron},env,ctx);
 await Promise.all(pending);
 assert.equal(h.calls.length,3);
 assert.match(h.calls[0].url,/collect-dailyreview/);
 assert.match(h.calls[1].url,/refresh-nga-daily/);
 assert.equal(JSON.parse(h.calls[1].body).inputs.backfill_resume,false);
 assert.equal(JSON.parse(h.calls[2].body).inputs.backfill_resume,true);
 const health=await (await h.worker.fetch()).json();
 const configuration=fs.readFileSync('scripts/configure-cloudflare-cron.py','utf8');
 for(const cron of [health.collectionCron,health.ngaDailyCron,health.ngaResumeCron]) assert.ok(configuration.includes(cron));
});
test('failed workflow dispatch is observable and unknown cron makes no requests',async()=>{
 const h=harness(false);
 await assert.rejects(h.dispatchNga({GITHUB_TOKEN:'test'}),/HTTP 403/);
 await h.worker.scheduled({cron:'unknown'}, {}, {waitUntil:()=>assert.fail()});
 assert.equal(h.calls.length,1);
});
