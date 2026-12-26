'use strict';
const fs = require('node:fs');
const path = require('node:path');
const rules = require('./data/industry-etf-rules.json').rules;
const OUTPUT = path.join(__dirname, 'data/industry-etf.json');
const EXCLUDED = /联接|连接|增强|港股|恒生|沪港深|海外|全球|纳斯达克|标普|美国|QDII|债券|货币|期货|现金|黄金ETF/i;
const PAGE_SIZE = 100;
const QUOTE_BASE = 'https://push2delay.eastmoney.com/api/qt/clist/get';
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const validDate = value => typeof value==='string' && datePattern.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
function quoteUrl(page) {
  return QUOTE_BASE + '?' + new URLSearchParams({pn:String(page),pz:String(PAGE_SIZE),po:'1',np:'1',fltt:'2',invt:'2',fid:'f12',
    fs:'b:MK0021,b:MK0022,b:MK0023,b:MK0024,b:MK0827',fields:'f12,f13,f14,f20,f124,f297'});
}
async function request(url, fetchImpl, text = false) {
  let last;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetchImpl(url, {headers:{Referer:'https://quote.eastmoney.com/','User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(20000)});
      if (!response.ok) throw Error('HTTP ' + response.status);
      return text ? await response.text() : await response.json();
    } catch (error) { last = error; }
  }
  throw last;
}
function parseQuotes(pages) {
  if (!pages.length || !Number.isInteger(pages[0]?.total) || pages[0].total < 100) throw Error('ETF目录规模异常');
  const total = pages[0].total;
  const records = pages.flatMap(page => {
    if (page?.total !== total || !Array.isArray(page.diff)) throw Error('ETF目录分页不一致');
    return page.diff;
  });
  if (records.length !== total || new Set(records.map(row=>row.f12)).size !== total) throw Error('ETF目录分页缺失或重复');
  return records.filter(row => /^[15]\d{5}$/.test(row.f12) && /ETF/i.test(row.f14) && !EXCLUDED.test(row.f14)).map(row => {
    const rawDate = String(row.f297 || '');
    const date = /^\d{8}$/.test(rawDate) ? rawDate.slice(0,4)+'-'+rawDate.slice(4,6)+'-'+rawDate.slice(6) : null;
    return {code:row.f12,name:row.f14,marketCap:typeof row.f20==='number'&&Number.isFinite(row.f20)&&row.f20>0?row.f20:null,date:validDate(date)?date:null,
      sourceUrl:quoteUrl(1),quoteUrl:`https://quote.eastmoney.com/${row.f13===1?'sh':'sz'}${row.f12}.html`};
  });
}
function plain(value) { return String(value).replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').trim(); }
function parseProfile(html, code, checkedAt) {
  const cell = label => plain(html.match(new RegExp('<th[^>]*>\\s*'+label+'\\s*</th>\\s*<td[^>]*>([\\s\\S]*?)</td>'))?.[1] || '');
  if (!cell('基金代码').startsWith(code)) throw Error('ETF基金详情代码不匹配');
  const indexName = cell('跟踪标的'), fundType = cell('基金类型'), fullName = cell('基金全称');
  if (!indexName || /暂无|未明确|该基金无/.test(indexName) || !fullName) throw Error('ETF实际跟踪指数未披露');
  return {code,indexName,fundType,fullName,checkedAt,sourceUrl:`https://fundf10.eastmoney.com/jbgk_${code}.html`};
}
function candidatesFor(rule, quotes) {
  const name = new RegExp(rule.namePattern);
  const excluded = rule.excludePattern ? new RegExp(rule.excludePattern) : null;
  return quotes.filter(row=>name.test(row.name)&&(!excluded||!excluded.test(row.name)))
    .sort((a,b)=>(b.marketCap??Infinity)-(a.marketCap??Infinity)||a.code.localeCompare(b.code));
}
function profileMatches(rule, profile) {
  return /股票/.test(profile.fundType) && /交易型开放式/.test(profile.fullName) && !/QDII|债券|货币/.test(profile.fundType) && !EXCLUDED.test(profile.fullName) &&
    new RegExp(rule.indexPattern).test(profile.indexName) && !/香港|港股|恒生|沪港深|全球|海外|美国|纳斯达克|标普|增强/.test(profile.indexName) &&
    !(rule.excludePattern && new RegExp(rule.excludePattern).test(profile.indexName));
}
async function collect(previous, boards, {fetchImpl=globalThis.fetch, quotes: suppliedQuotes, now=new Date(), includeSimilarity=true, thsBoards=[]} = {}) {
  const checkedAt = now.toISOString();
  let quotes = suppliedQuotes;
  let total = null;
  if (!quotes) {
    const first = (await request(quoteUrl(1),fetchImpl))?.data;
    if (!first || !Number.isInteger(first.total) || first.total<100) throw Error('ETF目录不可用');
    const pages = [first];
    for (let page=2;page<=Math.ceil(first.total/PAGE_SIZE);page++) pages.push((await request(quoteUrl(page),fetchImpl))?.data);
    quotes = parseQuotes(pages); total=first.total;
  }
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const asOf = quotes.map(row=>row.date).filter(date=>validDate(date)&&date<=today).sort().at(-1);
  if (!asOf) throw Error('ETF行情日期缺失');
  const profiles = {...previous?.profiles};
  const failures = new Map();
  async function getProfile(code) {
    let profile=profiles[code];
    if(!profile || Date.parse(checkedAt)-Date.parse(profile.checkedAt)>30*86400000){
      if(failures.has(code))throw Error(failures.get(code));
      profile=parseProfile(await request(`https://fundf10.eastmoney.com/jbgk_${code}.html`,fetchImpl,true),code,checkedAt);profiles[code]=profile;
    }
    return profile;
  }
  async function collectRows(boardList, resolveRule) {
  const rows=[];
  for (const board of boardList) {
    const rule = resolveRule(board);
    const result={boardCode:board.code,industry:board.name,etf:null,status:'no_verified_match',candidateCount:0};
    if (!rule) { rows.push(result);continue; }
    const candidates=candidatesFor(rule,quotes); result.candidateCount=candidates.length;
    for (const candidate of candidates) {
      try {
        const profile=await getProfile(candidate.code);
        if (!profileMatches(rule,profile)) continue;
        if (!Number.isFinite(candidate.marketCap) || candidate.marketCap<=0 || candidate.date!==asOf) throw Error('候选ETF市值或当期日期缺失');
        result.etf={...candidate,indexName:profile.indexName,profileUrl:profile.sourceUrl,matchKind:'related-industry'};
        result.status='verified';break;
      } catch(error) {
        failures.set(candidate.code,error.message);result.status='unavailable';result.error=error.message;
        // An unverified larger candidate prevents asserting a smaller winner.
        break;
      }
    }
    rows.push(result);
  }
  return rows;
  }
  const rows=await collectRows(boards,board=>rules.find(item=>item.boardCode===board.code));
  const thsRows=thsBoards.length?await collectRows(thsBoards,require('./ths-industry-etf-rules').ruleFor):[];
  const snapshot = {schemaVersion:1,checkedAt,asOf,source:'eastmoney',ranking:'exchange-total-market-cap',catalogueTotal:total||previous?.catalogueTotal||null,
    note:'相关行业ETF，实际跟踪指数不同于东方财富BK板块。按已定义行业候选范围内场内总市值比较，不使用成交额、份额或净资产代替。',rows,profiles,...(thsRows.length?{thsRows,thsBoardVersion:1}:{})};
  return includeSimilarity ? require('./industry-etf-similar').augment(snapshot,previous,{quotes,getProfile,fetchImpl,now}) : snapshot;
}
function readSnapshot(filename=OUTPUT) {
  try { const s=JSON.parse(fs.readFileSync(filename,'utf8'));return s.schemaVersion===1&&s.source==='eastmoney'&&Array.isArray(s.rows)?s:null; } catch { return null; }
}
function attach(chart,snapshot) {
  chart.etfAsOf=snapshot?.asOf||null;chart.etfRanking='exchange-total-market-cap';
  chart.etfMatchedCount=snapshot?.rows.filter(row=>row.status==='verified'&&row.etf).length||0;
  chart.etfSimilarCount=snapshot?.rows.filter(row=>row.etf?.matchKind==='similar-industry').length||0;
  chart.rows=chart.rows.map(row=>{
    const entry=snapshot?.rows.find(item=>item.boardCode===row.code);
    return {...row,etf:entry?.etf||null,etfMarketCap:entry?.etf?.marketCap||null,etfStatus:entry?.similarityError?'unavailable':entry?.status||'unavailable',etfError:entry?.error||entry?.similarityError||null,
      etfStale:Boolean(entry?.etf && (snapshot.refreshError || entry.etf.date<chart.asOf))};
  });
  return chart;
}
async function refresh({fetchImpl=globalThis.fetch,now=new Date(),force=false}={}) {
  const previous=readSnapshot();
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',hourCycle:'h23'}).format(now));
  const weekday=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Shanghai',weekday:'short'}).format(now);
  if (!force && previous && previous.thsBoardVersion===1 && ((previous.asOf===today && previous.similarityVersion===1) || ['Sat','Sun'].includes(weekday) || hour<15 || Date.parse(now)-Date.parse(previous.attemptedAt||previous.checkedAt)<30*60000)) return previous;
  const {createIndustryStore}=require('./industry-board-store');
  let result;
  try {
    const thsBoards=JSON.parse(fs.readFileSync(path.join(__dirname,'data','ths-industry-baseline.json'),'utf8')).rows.map(({code,name})=>({code,name}));
    result=await collect(previous,createIndustryStore().boards,{fetchImpl,now,thsBoards});
  }
  catch(error) { if (!previous) throw error;result={...previous,refreshError:error.message};console.warn('行业ETF沿用历史快照：'+error.message); }
  result.attemptedAt=now.toISOString();fs.writeFileSync(OUTPUT,JSON.stringify(result,null,2)+'\n');return result;
}
if (require.main===module) refresh({force:process.argv.includes('--force')}).then(s=>console.log(`${s.asOf}: ${s.rows.filter(r=>r.etf).length}/${s.rows.length} industries with verified ETF`)).catch(error=>{console.error(error);process.exitCode=1;});
module.exports={quoteUrl,parseQuotes,parseProfile,candidatesFor,profileMatches,collect,readSnapshot,attach,refresh};
