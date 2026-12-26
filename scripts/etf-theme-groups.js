'use strict';
const m=require('./etf-index-drawdown');
const rules=require('../site/industry-drawdown-rules');
const config=require('./data/etf-theme-groups.json');
const BASIS='broad-theme-largest-etf';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function classify(indices,mapping=config.mapping){
 const groups=new Map(),unclassified=[],excluded=[];
 for(const i of indices){
  const k=m.key(i);
  if(!own(mapping,k)){unclassified.push(i);continue;}
  const theme=mapping[k];
  if(theme===null){excluded.push(i);continue;}
  if(typeof theme!=='string'||!theme.trim())throw Error('invalid theme mapping');
  if(!groups.has(theme))groups.set(theme,[]);
  groups.get(theme).push(i);
 }
 return {groups,unclassified,excluded};
}
const rank=(a,b)=>b.etf.marketCap-a.etf.marketCap||a.etf.code.localeCompare(b.etf.code)||m.key(a).localeCompare(m.key(b));
function chooseThemeWinner(rows,asOf){
 if(!rows.length||rows.some(r=>r.etf?.matchKind!=='direct-tracker'||r.etf.date!==asOf||!Number.isFinite(r.etf.marketCap)||r.etf.marketCap<=0))return null;
 return rows.slice().sort(rank)[0];
}
function representativeIndices(universe,asOf,mapping=config.mapping){
 const g=classify(universe.indices,mapping);
 return [...g.groups.values()].map(indices=>chooseThemeWinner(indices.map(i=>({...i,etf:m.chooseEtf(i,asOf)})),asOf)).filter(Boolean).map(r=>({provider:r.provider,code:r.code,name:r.name}));
}
function groupChart(raw,mapping=config.mapping){
 if(raw.sourceIdentity!==m.SOURCE_ID||!m.iso(raw.asOf))throw Error('wrong raw chart source');
 const g=classify(raw.rows,mapping),rows=[];
 for(const [theme,members] of g.groups){
  const winner=chooseThemeWinner(members,raw.asOf);
  const memberCount=members.length;
  if(!winner){rows.push({name:theme,code:'theme:'+theme,provider:'THEME',theme,memberCount,representativeIndex:null,status:'unavailable',error:'missing_etf_scale',date:null,highDate:null,drawdown:null,peakAgeDays:null,etf:null,etfStatus:'unavailable'});continue;}
  rows.push({...winner,name:theme,theme,memberCount,representativeIndex:{provider:winner.provider,code:winner.code,name:winner.name}});
 }
 const verified=rows.filter(r=>r.status==='verified'),matched=verified.filter(r=>rules.matches(r,50,12)).length;
 const scopeComplete=raw.scopeComplete===true&&g.unclassified.length===0;
 const complete=scopeComplete&&verified.length===rows.length&&raw.benchmarks.every(r=>r.status==='verified');
 return {...raw,title:'ETF大主题高点回撤',sourceName:'大主题去重（同主题场内总市值最大ETF的实际跟踪指数）',groupingBasis:BASIS,
  underlyingIndexCount:raw.totalCount,classifiedIndexCount:raw.totalCount-g.excluded.length-g.unclassified.length,
  excludedCompositeCount:g.excluded.length,unclassifiedIndexCount:g.unclassified.length,confirmedTargetCount:rows.length,
  totalCount:rows.length,candidateCount:rows.length,historyVerifiedCount:rows.filter(r=>r.drawdown!==null).length,verifiedCount:verified.length,
  unavailableCount:rows.length-verified.length,etfMatchedCount:rows.filter(r=>r.etf).length,matchedCount:matched,
  scopeComplete,complete,partial:!complete,dataFallback:!complete,rows,items:[{date:raw.asOf,value:matched}],
  historyNote:'按大主题归类后，先选当日场内总市值最大的实际跟踪ETF，再按该ETF实际指数完整历史最高收盘计算；恒生两个已批准标的若胜出使用官网近5年。综合跨行业、区域、所有制、风格类不重复计入独立主题；新标的未归类时明确标记范围不完整。'};
}
module.exports={BASIS,classify,chooseThemeWinner,representativeIndices,groupChart};
