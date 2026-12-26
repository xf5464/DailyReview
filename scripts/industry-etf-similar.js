'use strict';
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const config=require('./data/industry-etf-similar-indices.json');
const day=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const age=(date,asOf)=>day(date)&&day(asOf)?(Date.parse(asOf)-Date.parse(date))/86400000:Infinity;
function constituentsUrl(board,page=1){return 'https://push2delay.eastmoney.com/api/qt/clist/get?'+new URLSearchParams({pn:String(page),pz:'100',po:'1',np:'1',fltt:'2',invt:'2',fid:'f12',fs:'b:'+board,fields:'f12,f13,f14'});}
async function fetchThsBoard(board,asOf,fetchImpl){
 const base='https://q.10jqka.com.cn/thshy/detail/code/'+board+'/';
 const observed=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 if(observed!==asOf)throw Error('同花顺成分查询日期与ETF行情日期不一致');
 const records=[];let totalPages;
 for(let page=1;page<=100;page++){
  const response=await fetchImpl(base+(page===1?'':'page/'+page+'/'),{headers:{'User-Agent':'Mozilla/5.0',Referer:base},signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('同花顺成分HTTP '+response.status);
  const html=new TextDecoder('gb18030').decode(await response.arrayBuffer());
  if(!new RegExp('id="clid"[^>]*value=[\'" ]+'+board+'[\'"]').test(html))throw Error('同花顺成分板块身份不匹配');
  const table=html.match(/<table[^>]*class="m-table m-pager-table"[^>]*>[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/i)?.[1];
  if(!table)throw Error('同花顺成分表缺失');
  const rows=[...table.matchAll(/<tr>\s*<td>(\d+)<\/td>\s*<td><a[^>]*>(\d{6})<\/a>/g)].map(m=>({rank:Number(m[1]),code:m[2]}));
  if(!rows.length)throw Error('同花顺成分行缺失');
  const pager=html.match(/class="page_info">\s*(\d+)\/(\d+)/);
  const current=pager?Number(pager[1]):1,n=pager?Number(pager[2]):1;
  if(totalPages===undefined)totalPages=n;
  if(current!==page||n!==totalPages||!Number.isInteger(n)||n<1||n>100||rows.some((r,i)=>r.rank!==records.length+i+1))throw Error('同花顺成分页码/排名异常');
  records.push(...rows);
  if(page===totalPages)break;
  if(rows.length!==20)throw Error('同花顺成分非末页不完整');
  await new Promise(r=>setTimeout(r,1500));
 }
 const codes=records.map(r=>r.code);
 if(!codes.length||new Set(codes).size!==codes.length)throw Error('同花顺成分重复');
 return {boardCode:board,asOf:observed,codes,checkedAt:new Date().toISOString(),sourceUrl:base,complete:true};
}
async function fetchBoard(board,asOf,fetchImpl){
 if(/^881\d{3}$/.test(board))return fetchThsBoard(board,asOf,fetchImpl);
 if(!/^BK\d{4}$/.test(board))throw Error('板块代码无效');
 const pages=[];let total;
 for(let page=1;page<=100;page++){
  const response=await fetchImpl(constituentsUrl(board,page),{signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('板块成分HTTP '+response.status);
  const data=(await response.json()).data;
  if(!Number.isInteger(data?.total)||data.total<1||!Array.isArray(data.diff))throw Error('板块完整成分不可用');
  if(total===undefined)total=data.total;if(data.total!==total)throw Error('板块分页总数变化');
  pages.push(...data.diff);if(pages.length>=total)break;
 }
 const codes=pages.map(row=>String(row.f12));
 if(codes.length!==total||new Set(codes).size!==total||codes.some(code=>!/^\d{6}$/.test(code)))throw Error('板块成分分页缺失/重复');
 return {boardCode:board,asOf,codes,checkedAt:new Date().toISOString(),sourceUrl:constituentsUrl(board),complete:true};
}
function validateIndex(index,asOf){
 if(!index||!index.complete||age(index.date,asOf)<0||age(index.date,asOf)>config.maxAgeDays||age(index.membersDate,asOf)<0||age(index.membersDate,asOf)>config.maxAgeDays||!Array.isArray(index.members)||index.members.length<3)throw Error('指数成分权重过期或不完整');
 const seen=new Set();let total=0;
 for(const row of index.members){if(!/^\d{6}$/.test(row.code)||seen.has(row.code)||typeof row.weight!=='number'||!Number.isFinite(row.weight)||row.weight<0)throw Error('指数权重明细无效');seen.add(row.code);total+=row.weight;}
 if(total<99||total>101)throw Error('指数权重必须覆盖完整指数');
 return index;
}
function decode(buffer,indexCode){
 const result=spawnSync('python3',[path.join(__dirname,'parse-csi-constituents.py'),indexCode],{input:Buffer.from(buffer),encoding:'utf8',maxBuffer:4*1024*1024,timeout:20000});
 if(result.status!==0)throw Error('CSI文件解析失败：'+String(result.stderr).slice(0,180));
 return JSON.parse(result.stdout);
}
async function fetchIndex(registry,asOf,fetchImpl){
 const output=[];const urls=[];
 for(const kind of ['cons','closeweight']){
  const url=`https://oss-ch.csindex.com.cn/static/html/csindex/public/uploads/file/autofile/${kind}/${registry.code}${kind}.xls`;
  const response=await fetchImpl(url,{signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error('CSI成分HTTP '+response.status);
  output.push(decode(await response.arrayBuffer(),registry.code));urls.push(url);
 }
 const [cons,weights]=output;
 if(cons.indexCode!==registry.code||weights.indexCode!==registry.code)throw Error('指数身份不匹配');
 const dates=new Set(weights.rows.map(row=>row.date)),membersDates=new Set(cons.rows.map(row=>row.date));
 const codes=cons.rows.map(row=>row.code),weightCodes=weights.rows.map(row=>row.code);
 if(dates.size!==1||membersDates.size!==1||codes.length!==new Set(codes).size||codes.length!==weightCodes.length||codes.some(code=>!weightCodes.includes(code)))throw Error('成分名单与权重名单不一致');
 return validateIndex({indexCode:registry.code,indexName:registry.name,date:[...dates][0],membersDate:[...membersDates][0],members:weights.rows.map(({code,weight})=>({code,weight})),complete:true,checkedAt:new Date().toISOString(),sourceUrl:urls[1],membersSourceUrl:urls[0]},asOf);
}
function overlap(board,index,asOf){
 validateIndex(index,asOf);
 if(!board?.complete||!Array.isArray(board.codes)||!board.codes.length||new Set(board.codes).size!==board.codes.length||board.codes.some(code=>!/^\d{6}$/.test(code))||age(board.asOf,asOf)<0||age(board.asOf,asOf)>config.maxAgeDays)throw Error('板块完整成分过期或无效');
 const wanted=new Set(board.codes),matched=index.members.filter(row=>wanted.has(row.code));
 const boardCoverage=matched.length/board.codes.length,weightCoverage=matched.reduce((n,row)=>n+row.weight,0)/index.members.reduce((n,row)=>n+row.weight,0);
 const jaccard=matched.length/(board.codes.length+index.members.length-matched.length);
 return {overlapCount:matched.length,boardCount:board.codes.length,indexCount:index.members.length,boardCoverage,weightCoverage,jaccard,
  score:boardCoverage+weightCoverage?2*boardCoverage*weightCoverage/(boardCoverage+weightCoverage):0,
  eligible:matched.length>=config.minimumStockCount&&boardCoverage>=config.minimumBoardCoverage&&weightCoverage>=config.minimumWeightCoverage,
  boardDate:board.asOf,indexDate:index.date,indexMembersDate:index.membersDate,boardSourceUrl:board.sourceUrl,indexSourceUrl:index.sourceUrl,
  matchedCodes:matched.map(row=>row.code)};
}
function selectSimilar(board,indices,asOf){
 return indices.map(candidate=>({...candidate,evidence:overlap(board,candidate.index,asOf)})).filter(candidate=>candidate.evidence.eligible)
  .sort((a,b)=>b.evidence.score-a.evidence.score||b.evidence.jaccard-a.evidence.jaccard||a.index.indexCode.localeCompare(b.index.indexCode))[0]||null;
}
async function mapLimited(values, limit, callback) {
 const output=new Array(values.length);let next=0;
 await Promise.all(Array.from({length:Math.min(limit,values.length)},async()=>{while(next<values.length){const i=next++;output[i]=await callback(values[i]);}}));
 return output;
}
async function augment(snapshot,previous,{quotes,getProfile,fetchImpl,now=new Date()}={}){
 const asOf=snapshot.asOf;const prior=previous?.similarityEvidence||{};
 const evidence={indices:{},boards:{},failures:[],candidateIndices:config.indices.length,method:'harmonic-board-and-index-weight-coverage',minimumBoardCoverage:config.minimumBoardCoverage,minimumWeightCoverage:config.minimumWeightCoverage};
 const eligible=[];
 await mapLimited(config.indices,2,async registry=>{
  try{
   const {candidatesFor}=require('./industry-etf');
   const products=candidatesFor({namePattern:registry.namePattern},quotes);let etf;
   for(const candidate of products){
    const profile=await getProfile(candidate.code);
    if(!registry.aliases.includes(profile.indexName)||!/股票/.test(profile.fundType)||/QDII/.test(profile.fundType)||!/交易型开放式/.test(profile.fullName)||/QDII|港股|恒生|联接|增强/.test(profile.fullName))continue;
    if(!Number.isFinite(candidate.marketCap)||candidate.marketCap<=0||candidate.date!==asOf)throw Error('同指数ETF市值不可比');
    etf={...candidate,indexName:profile.indexName,profileUrl:profile.sourceUrl,matchKind:'similar-industry'};break;
   }
   if(!etf)return;
   let index=prior.indices?.[registry.code];
   if(!index||age(index.checkedAt?.slice(0,10),asOf)>7){index=await fetchIndex(registry,asOf,fetchImpl);}
   validateIndex(index,asOf);evidence.indices[registry.code]=index;eligible.push({index,etf});
  }catch(error){evidence.failures.push({indexCode:registry.code,error:error.message});}
 });
 const matchRow=async row=>{
  if(row.etf){row.etf.matchKind='same-industry';return;}
  if(row.status!=='no_verified_match')return;
  try{
   let board=prior.boards?.[row.boardCode];
   if(!board||age(board.asOf,asOf)>7)board=await fetchBoard(row.boardCode,asOf,fetchImpl);
   evidence.boards[row.boardCode]=board;
   const best=selectSimilar(board,eligible,asOf);
   if(best){row.etf={...best.etf,similarity:best.evidence,indexCode:best.index.indexCode,comparisonScope:eligible.length,comparisonPartial:evidence.failures.length>0};row.status='verified';}
  }catch(error){row.similarityError=error.message;}
 };
 await mapLimited(snapshot.rows,3,matchRow);
 // THS has a different classification; never reuse BK membership evidence.
 // When no valid fallback index exists, skip all THS constituent requests.
 const thsRows=snapshot.thsRows||[];
 for(const row of thsRows)if(row.etf)row.etf.matchKind='same-industry';
 if(eligible.length){
  const pending=thsRows.filter(row=>!row.etf&&row.status==='no_verified_match');
  const cached=pending.filter(row=>prior.boards?.[row.boardCode]&&age(prior.boards[row.boardCode].asOf,asOf)<=7);
  // Reuse current constituent proofs; cap new THS pagination to avoid delaying
  // other data collection. Rotate unfinished rows by last attempted date.
  const attempts={...(prior.thsAttempts||{})};evidence.thsAttempts=attempts;
  const missing=pending.filter(row=>!cached.includes(row)).sort((a,b)=>(attempts[a.boardCode]||'').localeCompare(attempts[b.boardCode]||'')||a.boardCode.localeCompare(b.boardCode));
  await mapLimited(cached,1,matchRow);
  for(const row of missing.slice(0,5)){attempts[row.boardCode]=asOf;await matchRow(row);}
  for(const row of missing.slice(5))row.similarityError='同花顺相近行业成分待核实';
 } else if(evidence.failures.length)for(const row of thsRows)if(!row.etf&&row.status==='no_verified_match')row.similarityError='相近行业候选指数待核实';
 snapshot.similarityVersion=1;snapshot.similarityEvidence=evidence;
 snapshot.note+=' 相近行业兜底基于完整成分/权重，先选覆盖率综合分最高指数，再选同指数市值最大ETF；数据日期独立披露。';
 return snapshot;
}
module.exports={fetchBoard,validateIndex,fetchIndex,overlap,selectSimilar,augment,constituentsUrl};
