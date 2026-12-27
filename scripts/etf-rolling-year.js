'use strict';
const m=require('./etf-index-drawdown'),g=require('./etf-theme-groups'),rules=require('../site/industry-drawdown-rules');
const BASIS='rolling-one-year-highest-close';
function startDate(D){
 if(!m.iso(D))throw Error('invalid target date');
 const [y,mo,d]=D.split('-').map(Number),last=new Date(Date.UTC(y-1,mo,0)).getUTCDate();
 return new Date(Date.UTC(y-1,mo-1,Math.min(d,last))).toISOString().slice(0,10);
}
function summarize(index,points,D){
 const start=startDate(D),window=points.filter(p=>p[0]>=start&&p[0]<=D);
 if(window.length<220||!window[0]||Date.parse(window[0][0])-Date.parse(start)>10*86400000)throw Error('rolling_year_coverage_incomplete');
 const s=m.summarize(index,window,D);
 return {...s,historyBasis:BASIS,windowStart:start,method:'observed-one-year'};
}
function derive(index,old,D){
 const start=startDate(D);
 if(!old||m.key(old)!==m.key(index)||old.date!==D||old.coverageStart>start||old.highDate<start||old.highDate>D||
   !m.iso(old.highDate)||!m.iso(old.coverageStart)||!Number.isFinite(old.drawdown)||old.drawdown<0||old.drawdown>=100||
   !['full-history','public-five-year',undefined].includes(old.historyBasis))return null;
 // If the maximum of the larger covered period occurs inside the window,
 // it must also be the exact maximum of the window. No price estimation.
 return {...old,historyBasis:BASIS,windowStart:start,coverageStart:start,sampleCount:null,method:'verified-longer-period-maximum'};
}
function valid(s,index,D){
 return !!s&&m.key(s)===m.key(index)&&s.date===D&&s.historyBasis===BASIS&&s.windowStart===startDate(D)&&m.iso(s.highDate)&&s.highDate>=s.windowStart&&s.highDate<=D&&Number.isFinite(s.drawdown)&&s.drawdown>=0&&s.drawdown<100&&['observed-one-year','verified-longer-period-maximum'].includes(s.method);
}
function chart(raw,rolling,mapping){
 const base=g.groupChart(raw,mapping),lookup=new Map((rolling||[]).map(s=>[m.key(s),s]));
 const rows=base.rows.map(r=>{
  const s=lookup.get(m.key(r)),ok=r.etf&&valid(s,r,raw.asOf);
  if(!ok)return {...r,date:null,highDate:null,coverageStart:null,coverageEnd:null,sampleCount:0,drawdown:null,peakAgeDays:null,historyBasis:null,status:'unavailable',error:r.etf?'missing_rolling_history':'missing_etf_scale'};
  return {...r,date:s.date,highDate:s.highDate,coverageStart:s.coverageStart,coverageEnd:s.date,sampleCount:s.sampleCount,drawdown:s.drawdown,peakAgeDays:rules.ageDays(s.highDate,s.date),historyBasis:BASIS,windowStart:s.windowStart,status:'verified',error:null};
 });
 const verified=rows.filter(r=>r.status==='verified'),matched=verified.filter(r=>rules.matches(r,50,12)).length,complete=base.scopeComplete&&verified.length===rows.length&&base.benchmarks.every(r=>r.status==='verified');
 return {...base,title:'ETF行业主题近一年高点回撤',highBasis:BASIS,themeLookbackMonths:12,mappingVersion:2,benchmarkHighBasis:'historical-highest-close',
  historyNote:'行业主题按滚动最近一年最高收盘计算；先选每类最大ETF，宽基仍按完整历史。',rows,verifiedCount:verified.length,historyVerifiedCount:verified.length,unavailableCount:rows.length-verified.length,matchedCount:matched,complete,partial:!complete,dataFallback:!complete,items:[{date:raw.asOf,value:matched}]};
}
module.exports={BASIS,startDate,summarize,derive,valid,chart};
