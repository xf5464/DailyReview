'use strict';
// This runner updates only derived summaries. It must never use older dates as
// target date. It backs off on forbidden/limited responses and keeps existing
// verified summaries so the next scheduled collector can continue.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const m=require('./etf-index-drawdown'),g=require('./etf-theme-groups'),rolling=require('./etf-rolling-year');
const asOf=process.argv[2],input=process.argv[3],output=process.argv[4];
const seed=process.argv[5];
const date=s=>String(s).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
const HSI={HSCAUPG:'02155.00',HSCSSE:'02199.00'};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const interval=Number(process.env.ETF_INDEX_INTERVAL_MS||7000);
if(!Number.isFinite(interval)||interval<3500)throw Error('ETF index interval too short');
const limit=Number(process.env.ETF_INDEX_MAX_REQUESTS||Infinity);
if(!(limit>0))throw Error('invalid request budget');
let requests=0;
function load(f){return JSON.parse(fs.readFileSync(f,'utf8'));}
function writeAtomic(f,obj){const temp=f+'.tmp';fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(temp,JSON.stringify(obj,null,2)+'\n');fs.renameSync(temp,f);}
function importSeed(dir,universe){
 const out=[];
 for(const provider of ['CSI','CNI']){
  const dirPath=path.join(dir,provider.toLowerCase()+'-history-summary');
  if(!fs.existsSync(dirPath))continue;
  for(const f of fs.readdirSync(dirPath).filter(f=>f.endsWith('.json'))){
   const s=load(path.join(dirPath,f));const i=[...universe.indices,...m.BENCHMARKS].find(i=>i.provider===provider&&i.code===s.code);
   if(!i||!m.iso(date(s.date))||!m.iso(date(s.highDate))||!m.iso(date(s.coverageStart))||date(s.coverageStart)>date(s.highDate)||date(s.highDate)>date(s.date)||!Number.isInteger(s.sampleCount)||s.sampleCount<1)continue;
   out.push({provider,code:s.code,name:i.name,date:date(s.date),highDate:date(s.highDate),coverageStart:date(s.coverageStart),sampleCount:s.sampleCount,
    drawdown:m.drawdown(s.high,s.close),closeHash:crypto.createHash('sha256').update(String(s.close)).digest('hex')});
  }
 }
 return out;
}
async function fetchJson(url,ref){
 if(requests>=limit){const e=Error('request_budget_exhausted');e.budget=true;throw e;}
 requests++;
 const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0',Referer:ref,'Accept-Encoding':'gzip'},signal:AbortSignal.timeout(40000)});
 if(!r.ok){let e=Error('HTTP '+r.status);e.status=r.status;throw e;}return r.json();
}
async function history(index,start,D){
 if(index.provider==='CSI'){
  const s=(start||'1990-01-01').replaceAll('-','');
  const url='https://www.csindex.com.cn/csindex-home/perf/index-perf?'+new URLSearchParams({indexCode:index.code,startDate:s,endDate:D.replaceAll('-','')});
  const payload=await fetchJson(url,'https://www.csindex.com.cn/');
  try{return m.parseCsi(payload,index.code,start||'1990-01-01');}
  catch(e){
   // Diagnostic only: save denied-by-validation responses locally (never as
   // published raw data). Not a retry, and no HTTP errors are bypassed.
   if(seed&&process.env.ETF_INDEX_DIAGNOSTIC==='1'&&e.message==='invalid_history'){
    writeAtomic(path.join(seed,'csi-invalid-history',D,index.code+'-'+s+'.json'),payload);
    e.sourceValidation=true;
   }
   throw e;
  }
 }
 if(index.provider==='CNI'){
  const url='https://www.cnindex.com.cn/market/market/getIndexDailyDataWithDataFormat?'+new URLSearchParams({indexCode:index.code,startDate:start||'',endDate:D,frequency:'day'});
  return m.parseCni(await fetchJson(url,'https://www.cnindex.com.cn/'),index.code);
 }
 if(index.provider==='HSI'){
  const code=HSI[index.code];if(!code)throw Error('unknown HSI index');
  const url='https://www.hsi.com.hk/api/wsit-hsi-ddoc-ea-public-website-proxy/v1/product-data/pub/indexes/metadata/v2?'+new URLSearchParams({data:'valueHistoryPub',language:'eng',indexCodes:code});
  const j=await fetchJson(url,'https://www.hsi.com.hk/');
  const r=j?.data?.find(x=>x.indexCode===code);if(j.code!=='0'||!r||!Array.isArray(r.valueHistory))throw Error('invalid HSI history');
  const pts=r.valueHistory.filter(x=>x.date<=D).map(x=>[x.date,Number(x.close)]);
  // User explicitly approved these two rolling-five-year public histories.
  // Always recompute, because old peaks can leave the rolling window.
  const fiveYears=new Date(D+'T00:00:00Z');fiveYears.setUTCFullYear(fiveYears.getUTCFullYear()-5);
  if(!pts.length||Math.abs(new Date(pts[0][0]+'T00:00:00Z')-fiveYears)>7*86400000)throw Error('HSI five-year coverage incomplete');
  return pts;
 }
 throw Error('unsupported_provider');
}
async function run(){
 if(!m.iso(asOf)||!input||!output)throw Error('usage: node refresh-etf-index-history.js YYYY-MM-DD universe.json output.json [private-seed-dir]');
 const universe=load(input);if(universe.sourceDate!==asOf)throw Error('universe date mismatch');
 const previous=fs.existsSync(output)?load(output):null;
 const reps=g.representativeIndices(universe,asOf),all=[...m.BENCHMARKS,...reps],old=new Map((previous?.summaries||[]).map(s=>[m.key(s),s])),year=new Map((previous?.rollingSummaries||[]).map(s=>[m.key(s),s]));
 if(seed)for(const r of importSeed(seed,universe))if(!old.has(m.key(r)))old.set(m.key(r),r);
 // Bootstrap exact rolling values from same-date larger-period maxima, when
 // the maximum lies within the year and the source covers the full window.
 for(const i of reps){const k=m.key(i);if(!rolling.valid(year.get(k),i,asOf)){const v=rolling.derive(i,old.get(k),asOf);if(v)year.set(k,v);}}
 // Private raw diagnostic responses and the previously verified film query
 // are reused without a new network request. Never publish these raw prices.
 if(seed)for(const i of reps){const k=m.key(i);if(rolling.valid(year.get(k),i,asOf)||i.provider!=='CSI')continue;
  const file=i.code==='930781'?path.join(seed,'csi-film-1yr-20261225.raw'):path.join(seed,'csi-invalid-history',asOf,i.code+'-19900101.json');
  if(!fs.existsSync(file))continue;
  try{const pts=m.parseCsi(load(file),i.code,i.code==='930781'?'2025-12-25':'1990-01-01');year.set(k,rolling.summarize(i,pts,asOf));}catch(e){console.log('seed not applicable',k,e.message)}
 }
 let errors={},forbidden=new Set(),failures={};
 const checkpoint=()=>{const summaries=[...old.values()],chart=m.buildChart(universe,summaries,{asOf});const rollingSummaries=[...year.values()],groupedChart=rolling.chart(chart,rollingSummaries);writeAtomic(output,{asOf,universe,summaries,rollingSummaries,chart,groupedChart,errors});return groupedChart;};
 checkpoint();
 // Deliberate serial rate limit; stop a provider rather than retry a denied URL.
 for(const index of all){
  const k=m.key(index),prev=old.get(k),fixed=m.BENCHMARKS.some(b=>m.key(b)===k);if(requests>=limit)break;if((fixed?prev?.date===asOf:rolling.valid(year.get(k),index,asOf))||forbidden.has(index.provider))continue;
  try{
   let next;
   if(!fixed){next=rolling.summarize(index,await history(index,rolling.startDate(asOf),asOf),asOf);year.set(k,next);}
   else if(prev?.date<asOf&&index.provider!=='HSI'){
    const start=new Date(prev.date+'T00:00:00Z');start.setUTCDate(start.getUTCDate()-7);
    const points=await history(index,start.toISOString().slice(0,10),asOf);
    try{next=m.extend(index,prev,points,asOf);}catch(e){await wait(interval);next=m.summarize(index,await history(index,null,asOf),asOf);}
   }else next=m.summarize(index,await history(index,null,asOf),asOf);
   if(fixed)old.set(k,next);failures[index.provider]=0;checkpoint();
   console.log('verified',k,next.date);
  }catch(e){
   if(e.budget)break;
   errors[k]=e.message;if(!e.sourceValidation)failures[index.provider]=(failures[index.provider]||0)+1;
   if([403,429].includes(e.status)||failures[index.provider]>=3)forbidden.add(index.provider);
   console.log('unavailable',k,e.message);checkpoint();
  }
  await wait(interval);
 }
 const final=checkpoint();console.log(final.verifiedCount+'/'+final.totalCount,'benchmarks:',final.benchmarks.filter(x=>x.status==='verified').length,'complete:',final.complete);
}
run().catch(e=>{console.error(e);process.exitCode=1});
