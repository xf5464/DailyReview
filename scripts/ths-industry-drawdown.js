'use strict';
const fs = require('node:fs');
const path = require('node:path');
const rules = require('../site/industry-drawdown-rules');
const etfs = require('./industry-etf');
const SOURCE_URL = 'https://q.10jqka.com.cn/thshy/';
const SOURCE_NAME = '同花顺行业板块（90个）';
const BASELINE = path.join(__dirname, 'data', 'ths-industry-baseline.json');
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const date = s => String(s).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
const positive = x => typeof x === 'number' && Number.isFinite(x) && x > 0;
const codeOK = s => /^881\d{3}$/.test(s);
function summaryOK(row) {
  return row && codeOK(row.code) && typeof row.name === 'string' && row.name &&
    isDate(row.coverageStart) && isDate(row.date) && isDate(row.highDate) &&
    row.coverageStart <= row.highDate && row.highDate <= row.date &&
    positive(row.close) && positive(row.high) && row.high >= row.close &&
    Number.isInteger(row.sampleCount) && row.sampleCount > 0;
}
function parsePayload(text, board, suffix) {
  const prefix = 'quotebridge_v4_line_bk_' + board.code + '_01_' + suffix + '(';
  const s = text.trim().replace(/;$/, '');
  if (!s.startsWith(prefix) || !s.endsWith(')')) throw Error('同花顺响应身份或格式不匹配');
  const obj = JSON.parse(s.slice(prefix.length, -1));
  if (obj.name !== board.name || !Number.isInteger(Number(obj.total)) || Number(obj.total) <= 0)
    throw Error('同花顺行业名称/历史总数异常');
  return obj;
}
function validatePoints(points) {
  if (!points.length || points.some(([d,p],i) => !isDate(d) || !positive(p) || (i && d <= points[i-1][0])))
    throw Error('同花顺日期、排序、重复或收盘异常');
}
function parseRecent(text, board, suffix='last') {
  const obj = parsePayload(text, board, suffix);
  const points = String(obj.data || '').split(';').filter(Boolean).map(row => {
    const f = row.split(',');
    return [date(f[0]),Number(f[4])];
  });
  validatePoints(points);
  return {points,total:Number(obj.total),start:date(obj.start)};
}
// all.js is the same public chart's compact representation: four integer prices
// per date (low, open-low, high-low, close-low), divided by priceFactor.
function parseAll(text, board) {
  const obj = parsePayload(text, board, 'all');
  const total=Number(obj.total), factor=Number(obj.priceFactor);
  const monthsDays=String(obj.dates||'').split(',');
  const prices=String(obj.price||'').split(',').map(Number);
  const years=Array.isArray(obj.sortYear) ? obj.sortYear.flatMap(([year,n]) =>
    Number.isInteger(year)&&Number.isInteger(n)&&n>0&&n<=366 ? Array(n).fill(year) : []) : [];
  if (!positive(factor)||years.length!==total||monthsDays.length!==total||prices.length!==total*4||
      prices.some(x=>!Number.isSafeInteger(x)||x<0)) throw Error('同花顺完整历史长度或价格编码无效');
  const points=monthsDays.map((md,i)=>{
    const [low,openDelta,highDelta,closeDelta]=prices.slice(i*4,i*4+4);
    if(low<=0||openDelta>highDelta||closeDelta>highDelta)throw Error('同花顺完整K线价格异常');
    return [date(String(years[i])+md),(low+closeDelta)/factor];
  });
  validatePoints(points);
  if(points[0][0]!==date(obj.start))throw Error('同花顺历史起点不一致');
  return {points,total,start:points[0][0]};
}
function summarize(board, history, cutoff) {
  const pts=history.points.filter(p=>p[0]<=cutoff);
  if(history.points.length!==history.total||history.start!==history.points[0]?.[0]||!pts.length)
    throw Error('同花顺完整历史未核实');
  let high=0, highDate=null;
  for(const [d,p] of pts) if(p>=high){high=p;highDate=d;}
  return {code:board.code,name:board.name,coverageStart:pts[0][0],date:pts.at(-1)[0],close:pts.at(-1)[1],high,highDate,sampleCount:pts.length};
}
function extend(previous, recent, cutoff) {
  const pts=recent.points.filter(p=>p[0]<=cutoff);
  const idx=pts.findIndex(p=>p[0]===previous.date);
  const expectedCount=recent.total-(recent.points.length-pts.length);
  if(recent.start!==previous.coverageStart||idx<0||Math.abs(pts[idx][1]-previous.close)>1e-8||
      expectedCount!==previous.sampleCount+pts.length-idx-1)
    throw Error('同花顺增量缺口或历史修订，需重建完整历史');
  let next={...previous};
  for(const [d,p] of pts.slice(idx+1)){
    next.date=d;next.close=p;next.sampleCount++;
    if(p>=next.high){next.high=p;next.highDate=d;}
  }
  return next;
}
function localCutoff(now=new Date()){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
  const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
  const d=new Date(p.year+'-'+p.month+'-'+p.day+'T00:00:00Z');
  if(Number(p.hour)*60+Number(p.minute)<15*60+30)d.setUTCDate(d.getUTCDate()-1);
  while(d.getUTCDay()===0||d.getUTCDay()===6)d.setUTCDate(d.getUTCDate()-1);
  return d.toISOString().slice(0,10);
}
function readBaseline(filename=BASELINE){
  const data=JSON.parse(fs.readFileSync(filename,'utf8'));
  if(data.source!=='ths-industry'||data.rows.length!==90||new Set(data.rows.map(r=>r.code)).size!==90||
      data.rows.some(r=>!summaryOK(r)))throw Error('同花顺90行业基线不完整');
  return data.rows;
}
// Only use old ETF selection for explicitly same industry meanings. Never copy
// a BK member-overlap/weight result into a THS board, or map a wider sector to a split sector.
const aliases={'钢铁':'钢铁行业','电力':'电力行业','物流':'物流行业','贸易':'贸易行业','煤炭开采加工':'煤炭行业','旅游及酒店':'旅游酒店','化学纤维':'化纤行业','公路铁路运输':'铁路公路','港口航运':'航运港口','元件':'电子元件','机场航运':'航空机场'};
function thsEtfSnapshot(snapshot, boards){
  const byName=new Map((snapshot?.rows||[]).map(r=>[r.industry,r]));
  const thsByCode=new Map((snapshot?.thsRows||[]).map(r=>[r.boardCode,r]));
  const rows=boards.map(b=>{
    const own=thsByCode.get(b.code),e=own||byName.get(aliases[b.name]||b.name);
    if(own?.status==='verified'&&own.etf?.matchKind==='similar-industry'&&own.etf?.similarity?.boardSourceUrl?.startsWith(SOURCE_URL+'detail/code/'+b.code+'/'))return own;
    if(!e||e.etf?.matchKind==='similar-industry'||e.etf?.similarity)return {boardCode:b.code,industry:b.name,status:'unavailable',etf:null,error:'同花顺行业ETF尚未核实'};
    if(e.status!=='verified'||!e.etf)return {boardCode:b.code,industry:b.name,status:e.similarityError?'unavailable':e.status,etf:null,error:e.error||e.similarityError};
    return {boardCode:b.code,industry:b.name,status:'verified',etf:{...e.etf,matchKind:'same-industry'}};
  });
  return {asOf:snapshot?.asOf,refreshError:snapshot?.refreshError,rows};
}
function buildChart(summaries, {asOf,etfSnapshot=etfs.readSnapshot(),errors={}}={}){
  const d=asOf||summaries.map(r=>r.date).sort().at(-1)||null;
  const rows=summaries.map(b=> {
    const status=summaryOK(b)&&b.date===d?'verified':summaryOK(b)?'stale':'unavailable';
    return {...b,coverageEnd:b.date||null,peakAgeDays:rules.ageDays(b.highDate,b.date),status,
      drawdown:status==='verified'?(1-b.close/b.high)*100:null,error:status==='verified'?null:errors[b.code]||'missing_target_date'};
  });
  const verified=rows.filter(r=>r.status==='verified');
  const matched=verified.filter(r=>rules.matches(r,50,12));
  const chart={id:'aShareIndustryDrawdown',title:'行业高点回撤',chartType:'industryDrawdownTable',frequency:'日度',unit:'个',decimals:0,disablePercentile:true,
    asOf:d,highBasis:'highest-close',sourceName:SOURCE_NAME,sourceUrl:SOURCE_URL,sourceIdentity:'ths-industry',
    threshold:50,windowMonths:12,totalCount:rows.length,verifiedCount:verified.length,unavailableCount:rows.length-verified.length,matchedCount:matched.length,
    rows,items:d?[{date:d,value:matched.length}]:[],error:d?null:'暂无行业历史数据',partial:verified.length!==rows.length,dataFallback:verified.length!==rows.length,
    historyNote:'同花顺现有完整日线历史最高收盘，实际覆盖起点见明细。未核实日期不参与筛选。'};
  return etfs.attach(chart,thsEtfSnapshot(etfSnapshot,summaries));
}
async function request(board,suffix,fetchImpl){
  const res=await fetchImpl('https://d.10jqka.com.cn/v4/line/bk_'+board.code+'/01/'+suffix+'.js',
    {headers:{'User-Agent':'Mozilla/5.0',Referer:SOURCE_URL},signal:AbortSignal.timeout(18000)});
  if(!res.ok){const e=Error('HTTP '+res.status);e.status=res.status;throw e;}
  return await res.text();
}
async function refresh({previous,baseline=readBaseline(),now=new Date(),fetchImpl=globalThis.fetch,delayMs=1500,etfSnapshot,expectedDate}={}){
  const cutoff=localCutoff(now);
  const old=new Map(previous?.sourceIdentity==='ths-industry'?(previous.rows||[]).filter(summaryOK).map(r=>[r.code,r]):[]);
  const list=baseline.map(b=>{const p=old.get(b.code);return p&&p.name===b.name&&p.date>=b.date&&p.date<=cutoff?{code:p.code,name:p.name,coverageStart:p.coverageStart,date:p.date,close:p.close,high:p.high,highDate:p.highDate,sampleCount:p.sampleCount}:{...b};});
  const errors={};let failures=0;
  for(let i=0;i<list.length;i++){
    const b=list[i];
    if(b.date>=cutoff)continue;
    try{
      const last=parseRecent(await request(b,'last',fetchImpl),b);
      try{list[i]=extend(b,last,cutoff);}
      catch{
        await new Promise(r=>setTimeout(r,delayMs));
        const full=parseRecent(await request(b,'last6000',fetchImpl),b,'last6000');
        if(full.points.length===full.total)list[i]=summarize(b,full,cutoff);
        else{await new Promise(r=>setTimeout(r,delayMs));list[i]=summarize(b,parseAll(await request(b,'all',fetchImpl),b),cutoff);}
      }
      failures=0;
    }catch(e){errors[b.code]=e.message;if(e.status===403||e.status===429||++failures>=3)break;}
    await new Promise(r=>setTimeout(r,delayMs));
  }
  const observed=list.map(r=>r.date).filter(d=>d<=cutoff).sort().at(-1);
  const asOf=isDate(expectedDate)&&expectedDate<=cutoff&&expectedDate>observed?expectedDate:observed;
  return buildChart(list,{asOf,errors,etfSnapshot});
}
module.exports={SOURCE_URL,SOURCE_NAME,parseRecent,parseAll,summarize,extend,localCutoff,readBaseline,thsEtfSnapshot,buildChart,refresh};
