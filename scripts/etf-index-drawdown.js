'use strict';
// New universe is actual listed ETF targets, not industry proxies. Only publish
// derived summaries (not the underlying price histories).
const rules = require('../site/industry-drawdown-rules');
const { createHash } = require('node:crypto');
const ID = 'aShareIndustryDrawdown';
const SOURCE_ID = 'etf-tracked-index';
const HSI_FIVE_YEAR = new Set(['HSCAUPG','HSCSSE']);
const BENCHMARKS = [{provider:'CSI',code:'000300',name:'沪深300'}, {provider:'CSI',code:'000688',name:'科创50'}];
const iso = s => typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
const positive = n => typeof n==='number' && Number.isFinite(n) && n>0;
const key = r => r.provider+':'+r.code;
const date = s => String(s).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
function validatePoints(points){
  if(!Array.isArray(points)||!points.length||points.some(([d,v],i)=>!iso(d)||!positive(v)||(i&&d<=points[i-1][0])))throw Error('invalid_history');
  return points;
}
function parseCsi(payload,code,requestedStart){
  if(String(payload?.code)!=='200'||!Array.isArray(payload.data)||payload.data.some(r=>r.indexCode!==code))throw Error('invalid_history_identity');
  const pts=payload.data.map(r=>[date(r.tradeDate),r.close]);
  // CSI adds a synthetic anchor at requested start if before available history.
  const first=payload.data[0],second=payload.data[1];
  const clonedStart=first&&second&&Date.parse(pts[1][0])-Date.parse(pts[0][0])>7*86400000&&
    Object.keys(first).filter(k=>k!=='tradeDate').every(k=>first[k]===second[k])&&
    Object.keys(second).filter(k=>k!=='tradeDate').every(k=>first[k]===second[k]);
  // Certain legacy H-series histories repeat the entire first observation at
  // the requested artificial start, rather than just its close.
  const anchor=pts.length>1&&pts[0][0]===requestedStart&&pts[0][1]===pts[1][1] &&
    ((!first.open&&!first.high&&!first.low)||clonedStart);
  // CSI's legacy H-series isolated transition rows carry volume but contain null
  // OHLC and zero close. The next official observation gives the exact
  // absolute change from that close and independently rounded percentage.
  // Recover only isolated, dated observations with both consistency checks;
  // reject consecutive missing rows, other gaps, and missing ends.
  if(/^H30\d{3}$/.test(code)){
    const gap=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
    const nearby=(a,b)=>gap(a,b)>=1&&gap(a,b)<=4;
    for(let j=1;j+1<pts.length;j++)if(payload.data[j].close===0&&positive(payload.data[j-1].close)&&positive(payload.data[j+1].close)&&
      nearby(pts[j-1][0],pts[j][0])&&nearby(pts[j][0],pts[j+1][0])){
      const r=payload.data[j],n=payload.data[j+1];
      if(r.open==null&&r.high==null&&r.low==null&&positive(r.tradingVol)&&positive(pts[j-1][1])&&
        positive(n.close)&&typeof n.change==='number'&&Number.isFinite(n.change)&&typeof n.changePct==='number'&&Number.isFinite(n.changePct)){
        const cents=Math.round(n.close*100)-Math.round(n.change*100),value=cents/100;
        if(positive(value)&&Math.abs(n.close*100-Math.round(n.close*100))<1e-6&&
           Math.abs(n.change*100-Math.round(n.change*100))<1e-6&&
           Math.abs(100*n.change/value-n.changePct)<=0.005000001)pts[j][1]=value;
      }
    }
  }
  if(anchor)pts.shift();
  return validatePoints(pts);
}
function parseCni(payload,code){
  if(String(payload?.code)!=='200'||payload.data?.indexCode!==code||!Array.isArray(payload.data.data))throw Error('invalid_history_identity');
  return validatePoints(payload.data.data.map(r=>[date(r[0]),r[5]]).reverse());
}
function drawdown(high,close){
  // Published index closes carry at most six decimal places. Use scaled integer
  // arithmetic before dividing to avoid dropping mathematically exact thresholds.
  const h=Math.round(high*1e6),c=Math.round(close*1e6);
  if(!Number.isSafeInteger(h)||!Number.isSafeInteger(c)||h<=0||c<=0||c>h)throw Error('invalid_price');
  return (h-c)*100/h;
}
function summarize(index,points,asOf){
  validatePoints(points);
  if(!iso(asOf)||points.at(-1)[0]!==asOf)throw Error('missing_target_date');
  const [start]=points[0];let high=0,highDate=null;
  for(const [d,v] of points)if(v>=high){high=v;highDate=d;}
  const close=points.at(-1)[1];
  return {provider:index.provider,code:index.code,name:index.name,date:asOf,highDate,coverageStart:start,sampleCount:points.length,
    ...(index.provider==='HSI'&&HSI_FIVE_YEAR.has(index.code)?{historyBasis:'public-five-year'}:{historyBasis:'full-history'}),
    drawdown:drawdown(high,close), // sufficient derived statistic, do not export raw quote history
    closeHash:createHash('sha256').update(String(close)).digest('hex')};
}
function extend(index,previous,points,asOf){
  validatePoints(points);if(!previous||key(index)!==key(previous)||!iso(previous.date)||!iso(previous.highDate)||!iso(asOf))throw Error('invalid_baseline');
  if(points.at(-1)[0]!==asOf)throw Error('missing_target_date');
  const anchor=points.findIndex(p=>p[0]===previous.date);
  if(anchor<0||createHash('sha256').update(String(points[anchor][1])).digest('hex')!==previous.closeHash)throw Error('history_overlap_mismatch');
  const ratio=1-previous.drawdown/100;
  if(!positive(ratio)||ratio>1)throw Error('invalid_baseline');
  let high=Math.round(points[anchor][1]/ratio*1e6)/1e6,highDate=previous.highDate;
  for(const [d,v] of points.slice(anchor+1)) if(v>=high){high=v;highDate=d;}
  const close=points.at(-1)[1];
  return {...previous,name:index.name,date:asOf,highDate,sampleCount:previous.sampleCount+points.length-anchor-1,drawdown:drawdown(high,close),
    closeHash:createHash('sha256').update(String(close)).digest('hex')};
}
function chooseEtf(index,asOf){
  const products=index.products;
  if(!Array.isArray(products)||!products.length||new Set(products.map(p=>p.code)).size!==products.length)return null;
  // Do not select a smaller ETF if a larger candidate's size is not available.
  if(products.some(p=>!/^\d{6}$/.test(p.code)||!p.name||p.indexKey!==key(index)||p.listed!==true||p.date!==asOf||!positive(p.marketCap)||p.scaleBasis!=='exchange-total-market-cap'))return null;
  const winner=products.slice().sort((a,b)=>b.marketCap-a.marketCap||a.code.localeCompare(b.code))[0];
  return {...winner,indexName:index.name,matchKind:'direct-tracker',profileUrl:winner.profileUrl||'https://fundf10.eastmoney.com/jbgk_'+winner.code+'.html'};
}
function validSummary(s,index,asOf){
  return s&&key(s)===key(index)&&s.date===asOf&&iso(s.highDate)&&iso(s.coverageStart)&&s.coverageStart<=s.highDate&&s.highDate<=asOf&&Number.isInteger(s.sampleCount)&&s.sampleCount>0&&typeof s.drawdown==='number'&&Number.isFinite(s.drawdown)&&s.drawdown>=0&&s.drawdown<100;
}
function buildChart(universe,summaries,{asOf}={}){
  if(!iso(asOf)||!universe||!Array.isArray(universe.indices)||new Set(universe.indices.map(key)).size!==universe.indices.length)throw Error('invalid_universe');
  if(universe.indices.some(r=>BENCHMARKS.some(b=>key(b)===key(r))))throw Error('benchmark_in_themes');
  const lookup=new Map(summaries.map(s=>[key(s),s]));
  if(lookup.size!==summaries.length)throw Error('duplicate_history');
  const makeRow=(r,fixed=false)=>{
    const s=lookup.get(key(r)),history=validSummary(s,r,asOf);
    const etf=fixed?null:chooseEtf(r,asOf);
    const status=history&&(fixed||etf)?'verified':s&&s.date!==asOf?'stale':'unavailable';
    return {provider:r.provider,code:r.code,name:r.name,date:history?s.date:null,highDate:history?s.highDate:null,coverageStart:history?s.coverageStart:null,coverageEnd:history?s.date:null,
      sampleCount:history?s.sampleCount:0,drawdown:history?s.drawdown:null,peakAgeDays:history?rules.ageDays(s.highDate,s.date):null,historyBasis:history?s.historyBasis||'full-history':null,
      status,error:!history?'missing_history':!fixed&&!etf?'missing_etf_scale':null,
      ...(fixed?{}:{etf,etfStatus:etf?'verified':'unavailable',etfMarketCap:etf?.marketCap??null})};
  };
  const rows=universe.indices.map(r=>makeRow(r)),benchmarks=BENCHMARKS.map(r=>makeRow(r,true));
  const verified=rows.filter(r=>r.status==='verified'), matched=verified.filter(r=>rules.matches(r,50,12));
  const complete=universe.complete===true&&verified.length===rows.length&&benchmarks.every(r=>r.status==='verified');
  return {id:ID,title:'ETF标的指数高点回撤',chartType:'industryDrawdownTable',sourceIdentity:SOURCE_ID,sourceName:'实际跟踪ETF标的指数（沪深交易所／指数发布机构）', sourceUrl:'https://etf.sse.com.cn/fundlist/',asOf,frequency:'日度',unit:'个',decimals:0,disablePercentile:true,highBasis:'highest-close',threshold:50,windowMonths:12,totalCount:rows.length,
    candidateCount:universe.candidateCount??rows.length,confirmedTargetCount:rows.length,historyVerifiedCount:rows.filter(r=>r.drawdown!==null).length,verifiedCount:verified.length,unavailableCount:rows.length-verified.length,etfMatchedCount:rows.filter(r=>r.etf).length,etfSimilarCount:0,matchedCount:matched.length,scopeComplete:universe.complete===true,complete,partial:!complete,dataFallback:!complete,benchmarks,rows,items:[{date:asOf,value:matched.length}],error:null,historyNote:'指数价格历史最高收盘；用户授权恒生A股电网设备和专精特新企业使用官网公开近5年高点；无ETF或未核实市值、行情不入筛选。'};
}
function reportBands(chart){
  if(chart.sourceIdentity!==SOURCE_ID)throw Error('wrong_source');
  const rows=chart.rows.filter(r=>r.etf?.matchKind==='direct-tracker'&&rules.matches(r,40,12)).sort((a,b)=>b.drawdown-a.drawdown||key(a).localeCompare(key(b)));
  return [rows.filter(r=>r.drawdown>=50),rows.filter(r=>r.drawdown>=45&&r.drawdown<50),rows.filter(r=>r.drawdown>=40&&r.drawdown<45)];
}
module.exports={SOURCE_ID,BENCHMARKS,parseCsi,parseCni,drawdown,summarize,extend,chooseEtf,buildChart,reportBands,key,iso};
