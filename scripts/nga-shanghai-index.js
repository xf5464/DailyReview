'use strict';
const {buildSohuIndexHistoryUrl}=require('./macro-outlook');
function normalize(items){
 return [...new Map(items.filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&Number.isFinite(x.value)&&x.value>0).map(x=>[x.date,x])).values()].sort((a,b)=>a.date.localeCompare(b.date));
}
function parseSohuClose(text){
 const rows=JSON.parse(text)?.[0]?.hq;
 if(!Array.isArray(rows))throw Error('上证指数历史字段缺失');
 const items=normalize(rows.map(r=>({date:r[0],value:r[2]==null||r[2]===''?NaN:Number(r[2])})));
 if(!items.length)throw Error('上证指数收盘价为空');
 return items;
}
async function loadShanghaiIndex({previous={},fetchImpl=fetch,now=new Date()}={}){
 const cached=normalize(previous.items||[]);const end=new Date(now).toISOString().slice(0,10);
 const start=cached.length?new Date(Date.parse(cached.at(-1).date)-14*86400000).toISOString().slice(0,10):`${new Date(now).getUTCFullYear()-3}-01-01`;
 async function read(url){const r=await fetchImpl(url,{signal:AbortSignal.timeout(12000),headers:{'User-Agent':'Mozilla/5.0'}});if(!r.ok)throw Error('上证指数请求失败');return r.text();}
 try{
  let fresh,sourceUrl;
  try{sourceUrl=buildSohuIndexHistoryUrl('zs_000001',start,end);fresh=parseSohuClose(await read(sourceUrl));}
  catch{
   sourceUrl='https://finance.yahoo.com/quote/000001.SS/history/';
   const url=`https://query1.finance.yahoo.com/v8/finance/chart/000001.SS?period1=${Math.floor(Date.parse(start)/1000)}&period2=${Math.floor(Date.parse(end)/1000)+86400}&interval=1d`;
   const data=JSON.parse(await read(url)).chart?.result?.[0];const closes=data?.indicators?.quote?.[0]?.close||[];
   fresh=normalize((data?.timestamp||[]).map((t,i)=>({date:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t*1000)),value:closes[i]===null?NaN:Number(closes[i])})));
   if(!fresh.length)throw Error('上证指数历史为空');
  }
  return {items:normalize([...cached,...fresh]).filter(x=>x.date<=end),sourceUrl,updatedAt:new Date(now).toISOString(),dataFallback:false};
 }catch{return {...previous,items:cached,dataFallback:true};}
}
module.exports={parseSohuClose,loadShanghaiIndex};
