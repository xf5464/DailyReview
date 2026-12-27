'use strict';
const m=require('./etf-index-drawdown'),g=require('./etf-theme-groups'),rules=require('../site/industry-drawdown-rules');
const BASIS='rolling-one-year-highest-close',BENCH_BASIS='rolling-three-year-highest-close';
const basis=years=>years===3?BENCH_BASIS:BASIS;
const method=years=>years===3?'observed-three-year':'observed-one-year';
function startDate(D,years=1){
 if(!m.iso(D)||![1,3].includes(years))throw Error('invalid target date/lookback');
 const [y,mo,d]=D.split('-').map(Number),last=new Date(Date.UTC(y-years,mo,0)).getUTCDate();
 return new Date(Date.UTC(y-years,mo-1,Math.min(d,last))).toISOString().slice(0,10);
}
function summarize(index,points,D,years=1){
 const start=startDate(D,years),window=points.filter(p=>p[0]>=start&&p[0]<=D);
 if(window.length<(years===3?690:220)||!window[0]||Date.parse(window[0][0])-Date.parse(start)>10*86400000)throw Error('rolling_year_coverage_incomplete');
 const s=m.summarize(index,window,D);
 return {...s,historyBasis:basis(years),windowStart:start,method:method(years)};
}
function derive(index,old,D,years=1){
 const start=startDate(D,years);
 if(!old||m.key(old)!==m.key(index)||old.date!==D||old.coverageStart>start||old.highDate<start||old.highDate>D||
   !m.iso(old.highDate)||!m.iso(old.coverageStart)||!Number.isFinite(old.drawdown)||old.drawdown<0||old.drawdown>=100||
   !['full-history','public-five-year',undefined].includes(old.historyBasis))return null;
 // If the maximum of the larger covered period occurs inside the window,
 // it must also be the exact maximum of the window. No price estimation.
 return {...old,historyBasis:basis(years),windowStart:start,coverageStart:start,sampleCount:null,method:'verified-longer-period-maximum'};
}
function valid(s,index,D,years=1){
 return !!s&&m.key(s)===m.key(index)&&s.date===D&&s.historyBasis===basis(years)&&s.windowStart===startDate(D,years)&&m.iso(s.highDate)&&s.highDate>=s.windowStart&&s.highDate<=D&&Number.isFinite(s.drawdown)&&s.drawdown>=0&&s.drawdown<100&&[method(years),'verified-longer-period-maximum'].includes(s.method);
}
function chart(raw,rolling,mapping){
 const base=g.groupChart(raw,mapping),lookup=new Map((rolling||[]).map(s=>[m.key(s),s]));
 const rows=base.rows.map(r=>{
  const s=lookup.get(m.key(r)),ok=r.etf&&valid(s,r,raw.asOf);
  if(!ok)return {...r,date:null,highDate:null,coverageStart:null,coverageEnd:null,sampleCount:0,drawdown:null,peakAgeDays:null,historyBasis:null,status:'unavailable',error:r.etf?'missing_rolling_history':'missing_etf_scale'};
  return {...r,date:s.date,highDate:s.highDate,coverageStart:s.coverageStart,coverageEnd:s.date,sampleCount:s.sampleCount,drawdown:s.drawdown,peakAgeDays:rules.ageDays(s.highDate,s.date),historyBasis:BASIS,windowStart:s.windowStart,status:'verified',error:null};
 });
 const benchmarks=base.benchmarks.map(r=>{
  const s=lookup.get(m.key(r)),ok=valid(s,r,raw.asOf,3);
  if(!ok)return {...r,date:null,highDate:null,coverageStart:null,coverageEnd:null,sampleCount:0,drawdown:null,peakAgeDays:null,historyBasis:null,status:'unavailable',error:'missing_rolling_three_year_history'};
  return {...r,date:s.date,highDate:s.highDate,coverageStart:s.coverageStart,coverageEnd:s.date,sampleCount:s.sampleCount,drawdown:s.drawdown,peakAgeDays:rules.ageDays(s.highDate,s.date),historyBasis:BENCH_BASIS,windowStart:s.windowStart,status:'verified',error:null};
 });
 const verified=rows.filter(r=>r.status==='verified'),matched=verified.filter(r=>rules.matches(r,50,12)).length,complete=base.scopeComplete&&verified.length===rows.length&&benchmarks.every(r=>r.status==='verified');
 return {...base,title:'ETF行业主题近一年高点回撤',highBasis:BASIS,themeLookbackMonths:12,mappingVersion:2,benchmarkHighBasis:BENCH_BASIS,benchmarkLookbackMonths:36,benchmarks,
  historyNote:'行业主题按滚动最近一年最高收盘计算；先选每类最大ETF，宽基按滚动近三年最高收盘。',rows,verifiedCount:verified.length,historyVerifiedCount:verified.length,unavailableCount:rows.length-verified.length,matchedCount:matched,complete,partial:!complete,dataFallback:!complete,items:[{date:raw.asOf,value:matched}]};
}
module.exports={BASIS,BENCH_BASIS,startDate,summarize,derive,valid,chart};
