'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {openNgaBrowser}=require('./refresh-nga-daily');
const {BOARD_URL,readBoardDocument,timestamp,NGA_SCHEMA}=require('./nga-daily');
function validateRows(result){
 if(!result.rows?.length) throw Error('NGA 验证页为空');
 for(const row of result.rows){
  if(!/^\d+$/.test(row.tid||'')||!Number.isSafeInteger(row.replyCount)||row.replyCount<0)throw Error('NGA 验证字段无效');
  timestamp(row.created);
 }
}
function resumePlan(plan,now=new Date()){
 if(plan.schemaVersion!==NGA_SCHEMA||!plan.cursor||plan.cursor.done)throw Error('NGA 检查点不适用于续采');
 return {...plan,status:'pending',retryAfter:null,lastError:null,rateLimitStreak:0,authVerifiedAt:now.toISOString()};
}
async function main(){
 if(!process.env.NGA_COOKIE?.trim())throw Error('NGA_COOKIE 未配置');
 const file=path.join(__dirname,'data/nga-backfill-state.json');
 const snapshotFile=path.join(__dirname,'data/nga-daily.json');
 const plan=JSON.parse(fs.readFileSync(file));
 if(plan.schemaVersion!==NGA_SCHEMA||!plan.cursor||plan.cursor.done)throw Error('NGA 没有待验证的续采检查点');
 const page=plan.cursor.boardPage;
 let browser;
 try{
  const opened=await openNgaBrowser();browser=opened.browser;
  const result=await opened.read(BOARD_URL+'&order_by=postdatedesc&page='+page,readBoardDocument,'tr.topicrow a.topic');
  validateRows(result);
  const next=resumePlan(plan);const snapshot=JSON.parse(fs.readFileSync(snapshotFile));
  snapshot.backfill={...snapshot.backfill,status:'pending',lastError:null,retryAfter:null};
  for(const [f,value] of [[file,next],[snapshotFile,snapshot]]){
   fs.writeFileSync(f+'.tmp',JSON.stringify(value)+'\n');fs.renameSync(f+'.tmp',f);
  }
  console.log('NGA_COOKIE 已加载；第 '+page+' 页读取成功，共 '+result.rows.length+' 篇主题；已恢复原检查点。');
 }finally{if(browser)await browser.close();}
}
if(require.main===module)main().catch(error=>{
 // Cookie values must not enter logs, including browser validation errors.
 const message=String(error.message);
 console.error(message==='NGA_COOKIE 未配置'?message:/刷新过快/.test(message)?'NGA 验证失败：来源仍提示刷新过快；保留检查点。':/验证码|CAPTCHA/.test(message)?'NGA 验证失败：需要人工验证；保留检查点。':'NGA Cookie 验证未通过；请检查凭据或访问权限。');
 process.exitCode=1;
});
module.exports={validateRows,resumePlan};
