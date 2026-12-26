'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const t=require('../scripts/ths-industry-drawdown');
const {ruleFor}=require('../scripts/ths-industry-etf-rules');
const b={code:'881267',name:'能源金属'};
function jsonp(suffix,o){return 'quotebridge_v4_line_bk_'+b.code+'_01_'+suffix+'('+JSON.stringify(o)+')';}
const all={name:b.name,total:'3',start:'20250102',sortYear:[[2025,1],[2026,2]],priceFactor:1000,dates:'0102,0506,1225',price:'100000,0,100000,100000,350000,0,50000,50000,190000,0,10000,10000'};
const recent={name:b.name,total:'3',start:'20250102',data:'20260506,350,400,350,400,1,1;20261225,190,200,190,200,1,1'};
test('compressed full THS data and recent daily K line agree on date/close',()=>{
 const a=t.parseAll(jsonp('all',all),b),r=t.parseRecent(jsonp('last',recent),b);
 assert.deepEqual(a.points.slice(1),r.points);
 const s=t.summarize(b,a,'2026-12-25');assert.equal(s.high,400);assert.equal(s.highDate,'2026-05-06');assert.equal(s.close,200);assert.equal(s.sampleCount,3);
 const chart=t.buildChart([s],{etfSnapshot:null});assert.equal(chart.matchedCount,1);assert.equal(chart.verifiedCount,1);assert.equal(chart.rows[0].drawdown,50);assert.equal(chart.sourceIdentity,'ths-industry');
});
test('full response must match identity and count, dates cannot repeat',()=>{
 assert.throws(()=>t.parseAll(jsonp('all',{...all,total:4}),b));
 assert.throws(()=>t.parseAll(jsonp('all',{...all,dates:'0102,0506,0506'}),b));
 assert.throws(()=>t.parseRecent(jsonp('last',{...recent,name:'银行'}),b));
});
test('actual data dates, not requested dates, control verification',()=>{
 const old=t.summarize(b,t.parseAll(jsonp('all',all),b),'2026-05-06');
 const r=t.parseRecent(jsonp('last',recent),b);
 const upgraded=t.extend(old,r,'2026-12-25');
 assert.equal(upgraded.date,'2026-12-25');assert.equal(upgraded.sampleCount,3);assert.equal(upgraded.high,400);
 assert.throws(()=>t.extend({...old,sampleCount:1},r,'2026-12-25'));
 assert.throws(()=>t.extend({...old,close:399},r,'2026-12-25'));
 const chart=t.buildChart([old],{asOf:'2026-12-25',etfSnapshot:null});
 assert.equal(chart.verifiedCount,0);assert.equal(chart.unavailableCount,1);assert.equal(chart.rows[0].drawdown,null);
});
test('exclude intraday and use Beijing day cutoffs including weekend',()=>{
 assert.equal(t.localCutoff(new Date('2026-12-25T06:30:00Z')),'2026-12-24');
 assert.equal(t.localCutoff(new Date('2026-12-25T07:30:00Z')),'2026-12-25');
 assert.equal(t.localCutoff(new Date('2026-12-26T03:00:00Z')),'2026-12-25');
 assert.equal(t.localCutoff(new Date('2026-12-28T00:00:00Z')),'2026-12-25');
 const full=t.parseAll(jsonp('all',all),b);
 assert.equal(t.summarize(b,full,'2026-05-06').date,'2026-05-06');
});
test('provider-specific ETF mapping never reuses BK similarity proof',()=>{
 const old={asOf:'2026-12-25',rows:[{industry:b.name,status:'verified',etf:{code:'123456',marketCap:1,date:'2026-12-25',matchKind:'similar-industry',similarity:{boardSourceUrl:'https://eastmoney.com'}}}]};
 assert.equal(t.thsEtfSnapshot(old,[b]).rows[0].etf,null);
 const direct={asOf:'2026-12-25',rows:[{industry:b.name,status:'verified',etf:{code:'562790',marketCap:1,date:'2026-12-25',matchKind:'same-industry'}}]};
 assert.equal(t.thsEtfSnapshot(direct,[b]).rows[0].etf.code,'562790');
 assert.equal(ruleFor({code:'881274',name:'影视院线'}).indexPattern,'影视');
});
test('source error leaves verified date unchanged and retries next run',async()=>{
 const old=t.summarize(b,t.parseAll(jsonp('all',all),b),'2026-05-06');
 const bad=await t.refresh({baseline:[old],now:new Date('2026-12-26T03:00:00Z'),expectedDate:'2026-12-25',delayMs:0,etfSnapshot:null,fetchImpl:async()=>({ok:false,status:503})});
 assert.equal(bad.verifiedCount,0);assert.equal(bad.rows[0].date,'2026-05-06');
 const next=await t.refresh({baseline:[old],previous:bad,now:new Date('2026-12-26T03:00:00Z'),expectedDate:'2026-12-25',delayMs:0,etfSnapshot:null,fetchImpl:async()=>({ok:true,text:async()=>jsonp('last',recent)})});
 assert.equal(next.verifiedCount,1);assert.equal(next.rows[0].date,'2026-12-25');
});
test('historical high outside selected window is not silently truncated',()=>{
 const h={points:[['2020-01-03',120],['2026-01-05',100],['2026-12-25',48]],total:3,start:'2020-01-03'};
 const s=t.summarize(b,h,'2026-12-25');
 const c=t.buildChart([s],{etfSnapshot:null});
 assert.equal(c.rows[0].drawdown,60);assert.equal(c.matchedCount,0);assert.equal(c.rows[0].highDate,'2020-01-03');
});
test('THS single-page membership proof checks board identity and stock ranks',async()=>{
 const {fetchBoard}=require('../scripts/industry-etf-similar');
 const d=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const html='<input type="hidden" id="clid" value=\'881267\'><table class="m-table m-pager-table"><tbody><tr><td>1</td><td><a>603799</a></td></tr><tr><td>2</td><td><a>002460</a></td></tr></tbody></table>';
 const fake=async()=>new Response(html);
 const row=await fetchBoard('881267',d,fake);
 assert.deepEqual(row.codes,['603799','002460']);assert.equal(row.complete,true);
 await assert.rejects(fetchBoard('881274',d,fake));
 await assert.rejects(fetchBoard('881267',d,async()=>new Response(html.replace('<td>2</td>','<td>3</td>'))));
});
test('production baseline uses the frozen 90 THS industries and complete verified source dates',()=>{
 const rows=t.readBaseline();
 assert.equal(rows.length,90);
 const chart=t.buildChart(rows,{etfSnapshot:null});
 assert.equal(chart.verifiedCount,90);assert.equal(chart.unavailableCount,0);
 assert.equal(chart.rows.filter(r=>r.name==='影视院线').length,1);
 assert.equal(chart.rows.filter(r=>r.name==='游戏').length,1);
 const later=new Date(chart.asOf);later.setUTCDate(later.getUTCDate()+1);
 const stale=t.buildChart(rows,{asOf:later.toISOString().slice(0,10),etfSnapshot:null});
 assert.equal(stale.verifiedCount,0);assert.equal(stale.unavailableCount,90);
});
