'use strict';
// Explicit one-off rebuild; routine site builds use the compact high/last-date
// checkpoint and reconcile recent rows instead of downloading all years.
const fs=require('node:fs'),path=require('node:path');
const t=require('./ths-industry-drawdown');
const file=path.join(__dirname,'data','ths-industry-baseline.json');
const charts=JSON.parse(fs.readFileSync(file,'utf8'));
const target=process.argv[2]||t.localCutoff();
const temp=process.argv[3]||path.join(__dirname,'../.cache/ths-rebuild-'+target+'.json');
if(!/^\d{4}-\d{2}-\d{2}$/.test(target)||target>t.localCutoff())throw Error('有效的已收盘交易日期必填');
const boardList=charts.rows.map(({code,name})=>({code,name}));
let saved={};
try{saved=JSON.parse(fs.readFileSync(temp,'utf8'));}catch{}
(async()=>{
 let failures=0;
 for(const b of boardList){
  if(saved[b.code]?.date===target&&saved[b.code]?.name===b.name)continue;
  try{
   const response=await fetch('https://d.10jqka.com.cn/v4/line/bk_'+b.code+'/01/last6000.js',{headers:{'User-Agent':'Mozilla/5.0',Referer:t.SOURCE_URL},signal:AbortSignal.timeout(25000)});
   if(!response.ok){const e=Error('HTTP '+response.status);e.status=response.status;throw e;}
   const summary=t.summarize(b,t.parseRecent(await response.text(),b,'last6000'),target);
   if(summary.date!==target)throw Error('目标日未核实');
   saved[b.code]=summary;fs.mkdirSync(path.dirname(temp),{recursive:true});fs.writeFileSync(temp,JSON.stringify(saved));failures=0;
  }catch(e){console.error(b.code,e.message);if(e.status===429||e.status===403||++failures>=3)break;}
  await new Promise(r=>setTimeout(r,2000));
 }
 const complete=boardList.every(b=>saved[b.code]?.date===target&&saved[b.code]?.name===b.name);
 console.log('完整核实：'+Object.keys(saved).length+'/'+boardList.length);
 if(!complete){process.exitCode=1;return;}
 const rows=boardList.map(b=>saved[b.code]);
 fs.writeFileSync(file,JSON.stringify({source:'ths-industry',asOf:target,rows},null,2)+'\n');
})().catch(e=>{console.error(e);process.exitCode=1;});
