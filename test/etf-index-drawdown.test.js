const test=require('node:test'),assert=require('node:assert/strict');
const m=require('../scripts/etf-index-drawdown');
const D='2026-12-25', i={provider:'CSI',code:'930781',name:'中证影视主题'};
const p=(code,cap,indexKey='CSI:930781',date=D)=>({code,name:code,indexKey,date,marketCap:cap,scaleBasis:'exchange-total-market-cap',listed:true});
test('exact cross-exchange ETF target dedupe and incomparable size refusal',()=>{
  const u={...i,products:[p('516620',405300000),p('159855',180605146)]};
  assert.equal(m.chooseEtf(u,D).code,'516620');
  assert.equal(m.chooseEtf({...u,products:[p('516620',405300000),p('159855',null)]},D),null);
  assert.equal(m.chooseEtf({...u,products:[p('516620',405300000),p('159855',180605146,'CNI:930781')]},D),null);
});
test('historical maximum ties choose most recent; genuine target day required',()=>{
  const h=[['2025-01-02',50],['2026-01-05',100],['2026-05-05',100],[D,55]];
  const s=m.summarize(i,h,D);assert.equal(s.highDate,'2026-05-05');assert.equal(s.drawdown,45);
  assert.throws(()=>m.summarize(i,h,'2026-12-28'),/missing_target_date/);
  const next=m.extend(i,s,[[D,55],['2026-12-28',110]],'2026-12-28');assert.equal(next.drawdown,0);assert.equal(next.highDate,'2026-12-28');
  assert.throws(()=>m.extend(i,s,[[D,54],['2026-12-28',110]],'2026-12-28'),/overlap/);
});
test('benchmarks fixed outside band totals, non-CSI accepted, missing size not a match',()=>{
 const n={provider:'CNI',code:'970083',name:'创业板算力基础设施',products:[p('158063',296688456,'CNI:970083')]};
 const u={complete:false,indices:[{...i,products:[p('516620',405300000),p('159855',180605146)]},n]};
 const s=[m.summarize(i,[['2026-06-01',100],[D,50]],D),m.summarize(n,[['2026-06-25',100],[D,58]],D)];
 const c=m.buildChart(u,s,{asOf:D});assert.equal(c.verifiedCount,2);assert.equal(c.complete,false);assert.equal(c.benchmarks.length,2);assert.equal(c.benchmarks[0].code,'000300');
 assert.deepEqual(m.reportBands(c).map(x=>x.length),[1,0,1]);assert.equal(c.rows[1].etf.code,'158063');
 assert.throws(()=>m.buildChart({indices:[i,i]},s,{asOf:D}),/invalid_universe/);
});
test('CSI and CNI source identity and dates, synthetic start anchor excluded',()=>{
 const r=m.parseCsi({code:'200',data:[{indexCode:i.code,tradeDate:'19900101',close:100,open:null,high:null,low:null},{indexCode:i.code,tradeDate:'20120101',close:100},{indexCode:i.code,tradeDate:'20261225',close:60}]},i.code,'1990-01-01');
 assert.equal(r[0][0],'2012-01-01');assert.throws(()=>m.parseCsi({code:'200',data:[{indexCode:'wrong'}]},i.code,'1990-01-01'),/identity/);
 const a=m.parseCni({code:200,data:{indexCode:'970083',data:[[D,0,0,0,0,50],['2026-06-01',0,0,0,0,100]]}},'970083');assert.equal(a[0][1],100);
});
test('same-name grid ETFs preserve exact provider and split-adjusted listed shares',()=>{
 const h={provider:'HSI',code:'HSCAUPG',name:'恒生A股电网设备指数',products:[
  p('159320',Math.floor(1412235519*.466),'HSI:HSCAUPG'),p('561380',2854750000,'HSI:HSCAUPG')]};
 const c={provider:'CSI',code:'931994',name:'电网设备主题',products:[p('159326',Math.floor(9476265525*1.282),'CSI:931994')]};
 const chart=m.buildChart({complete:false,indices:[h,c]},[
  m.summarize(h,[['2021-12-24',100],['2026-06-22',16166.85],[D,9015.41]],D),
  m.summarize(c,[['2012-12-31',100],['2026-06-22',1000],[D,561]],D)
 ],{asOf:D});
 assert.equal(chart.rows[0].etf.code,'561380');
 assert.equal(chart.rows[0].historyBasis,'public-five-year');
 assert.equal(chart.rows[1].etf.code,'159326');
 assert.equal(chart.rows[1].historyBasis,'full-history');
 assert.equal(m.chooseEtf({...h,products:[...h.products,c.products[0]]},D),null);
});
test('CSI legacy H-series isolated transition recovered using next published absolute change and percentage',()=>{
 const code='H30015',row=(tradeDate,close,extra={})=>({indexCode:code,tradeDate,close,...extra});
 const first=row('20050104',969.89,{open:996.97,high:996.97,low:966.17,tradingVol:67594123});
 const data=[{...first,tradeDate:'19900101'},first,row('20121206',2665.71),row('20121207',0,{open:null,high:null,low:null,tradingVol:273384090}),row('20121210',2752.28,{change:36.12,changePct:1.33}),row(D.replaceAll('-',''),7308.81)];
 const pts=m.parseCsi({code:200,data},code,'1990-01-01');
 assert.equal(pts[0][0],'2005-01-04');assert.deepEqual(pts[2],['2012-12-07',2716.16]);
 const error=data.map(x=>({...x}));error[4].changePct=2;
 assert.throws(()=>m.parseCsi({code:200,data:error},code,'1990-01-01'),/invalid_history/);
 const other=data.map(x=>({...x}));other[3].tradeDate='20121108';
 assert.throws(()=>m.parseCsi({code:200,data:other},code,'1990-01-01'),/invalid_history/);
});

test('official future listings are excluded on D; unverified listings remain unresolved',()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'etf-listing-fixture-'));
 const put=(name,data)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(data));
 try{
  const index={indexCode:'930781',indexName:'影视',region:'境内',indexClassify:'主题'};
  const product=productCode=>({productCode,indexCode:index.indexCode,assetClass:'股票',fundType:'ETF',coverage:'境内'});
  put('csi-indices.json',{data:[index]});
  put('csi-products.json',{data:['159855','158102','158103'].map(product)});
  put('sse-passive-fund-catalog.json',{result:[{FUND_CODE:'588999',LISTING_DATE:'2027-01-04',FUND_EXPANSION_ABBR:'未来ETF'}]});
  put('sse-market-scale.raw',{result:[]});
  const current=['159855','影视ETF','930781','100','基金'];
  const future=['158102','未来ETF','930781','100','基金'];
  put('sz1945-xlsx.raw.json',[[],current,future]);
  const all=[[],['159855','影视ETF','ETF','股票基金',D],['158102','未来ETF','ETF','股票基金','2026-12-28']];
  put('szxlsx.raw.json',all);
  fs.mkdirSync(path.join(dir,'quotes'));
  put('quotes/sz159855.json',{date:'20261225',close:2});
  const compile=()=>{
   cp.execFileSync(process.env.PYTHON||(process.platform==='win32'?'python':'python3'),[path.resolve(__dirname,'../scripts/compile-etf-index-universe.py'),dir,D]);
   return JSON.parse(fs.readFileSync(path.join(dir,'universe-20261225.json')));
  };
  let u=compile();assert.equal(u.complete,true);
  assert.deepEqual(u.indices.flatMap(x=>x.products.map(p=>p.code)),['159855']);
  assert.equal(u.indices[0].products[0].marketCap,200);
  const excluded=JSON.parse(fs.readFileSync(path.join(dir,'excluded-products.json')));
  assert.deepEqual(excluded.map(x=>x.code).sort(),['158102','588999']);
  put('sz1945-xlsx.raw.json',[[],current,future,['158103','未知ETF','930781','100','基金']]);
  u=compile();assert.equal(u.complete,false);
  assert.deepEqual(u.unresolvedProducts.map(x=>x.code),['158103']);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
