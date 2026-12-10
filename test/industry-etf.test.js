'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {parseQuotes,parseProfile,collect,attach,candidatesFor,profileMatches}=require('../scripts/industry-etf');
const boards=[{code:'BK1033',name:'电池'},{code:'BK0734',name:'珠宝首饰'}];
const now=new Date('2026-12-10T10:00:00Z');
function profile(code,index='国证新能源车电池指数',extra={}){return {code,indexName:index,fundType:'指数型-股票',fullName:'测试电池交易型开放式指数证券投资基金',checkedAt:now.toISOString(),sourceUrl:'https://fundf10.eastmoney.com/jbgk_'+code+'.html',...extra};}
function quote(code,marketCap,date='2026-12-10'){return {code,name:'电池ETF'+code,marketCap,date,quoteUrl:'https://quote.eastmoney.com/'+code+'.html'};}
const raw=Array.from({length:100},(_,i)=>({f12:String(159000+i),f14:'电池ETF'+i,f20:100+i,f297:20261210,f13:0}));

test('requires a complete unique ETF catalogue before selecting any winner',()=>{
 assert.equal(parseQuotes([{total:100,diff:raw}]).length,100);
 assert.throws(()=>parseQuotes([{total:101,diff:raw}]));
 assert.throws(()=>parseQuotes([{total:100,diff:[...raw.slice(1),raw[1]]}]));
});
test('nonfinite caps and invalid source dates remain missing; fund units are not treated as cap',()=>{
 const data=structuredClone(raw);data[0].f20=Infinity;data[1].f297=20260230;data[2].f20='9000';data[2].f38=10000;
 const rows=parseQuotes([{total:100,diff:data}]);assert.equal(rows[0].marketCap,null);assert.equal(rows[1].date,null);assert.equal(rows[2].marketCap,null);
});
test('verifies actual tracked index and fund identity from the product disclosure table',()=>{
 const html='<th>基金代码</th><td>159755（主代码）</td><th>基金全称</th><td>测试电池交易型开放式指数证券投资基金</td><th>基金类型</th><td>指数型-股票</td><th>跟踪标的</th><td>国证新能源车电池指数</td>';
 assert.equal(parseProfile(html,'159755',now.toISOString()).indexName,'国证新能源车电池指数');assert.throws(()=>parseProfile(html,'159999',now.toISOString()));
 assert.throws(()=>parseProfile(html.replace('国证新能源车电池指数','暂无'),'159755',now.toISOString()));
});
test('largest market cap wins across eligible industry indices, regardless of record order',async()=>{
 const previous={profiles:{159001:profile('159001'),159002:profile('159002')}};
 const result=await collect(previous,boards,{now,includeSimilarity:false,quotes:[quote('159001',20),quote('159002',100)],fetchImpl:()=>{throw Error('metadata should be cached');}});
 assert.equal(result.rows[0].etf.code,'159002');assert.equal(result.rows[0].etf.marketCap,100);assert.equal(result.rows[1].status,'no_verified_match');
});
test('a failed larger candidate prevents claiming a smaller product is the largest',async()=>{
 const result=await collect({profiles:{159001:profile('159001')}},boards,{now,includeSimilarity:false,quotes:[quote('159001',10),quote('159002',100)],fetchImpl:async()=>{throw Error('timeout');}});
 assert.equal(result.rows[0].status,'unavailable');assert.equal(result.rows[0].etf,null);
});
test('a similarly named ETF with a different index or overseas underlying is not a match',async()=>{
 const previous={profiles:{159001:profile('159001','中证银行指数'),159002:profile('159002','恒生电池指数',{fundType:'QDII-股票'}),159003:profile('159003')}};
 const result=await collect(previous,boards,{now,includeSimilarity:false,quotes:[quote('159001',500),quote('159002',400),quote('159003',30)]});
 assert.equal(result.rows[0].etf.code,'159003');
});
test('missing cap sorts before known caps and blocks ranking after index verification',async()=>{
 const result=await collect({profiles:{159001:profile('159001'),159002:profile('159002')}},boards,{now,includeSimilarity:false,quotes:[quote('159001',50),quote('159002',null)]});
 assert.equal(result.rows[0].status,'unavailable');
});
test('future/old quote dates are never relabeled as the latest date',async()=>{
 const result=await collect({profiles:{159001:profile('159001'),159002:profile('159002')}},boards,{now,includeSimilarity:false,quotes:[quote('159001',50),quote('159002',100,'2026-12-11')]});
 assert.equal(result.asOf,'2026-12-10');assert.equal(result.rows[0].status,'unavailable');
});
test('attached ETF dates stay independent of index dates and absence remains explicit',()=>{
 const snapshot={asOf:'2026-12-10',rows:[{boardCode:'BK1033',status:'verified',etf:{code:'159001',marketCap:50,date:'2026-12-10'}}]};
 const chart=attach({asOf:'2026-12-09',rows:[{code:'BK1033'},{code:'BK0734'}]},snapshot);
 assert.equal(chart.rows[0].etfStale,false);assert.equal(chart.rows[0].etfMarketCap,50);assert.equal(chart.rows[1].etfStatus,'unavailable');
 assert.equal(attach({asOf:'2026-12-11',rows:[{code:'BK1033'}]},snapshot).rows[0].etfStale,true);
});
test('gold commodity ETFs cannot stand in for jewellery stocks; building materials and appliance aliases work',()=>{
 const rules=require('../scripts/data/industry-etf-rules.json').rules;
 assert.equal(rules.find(r=>r.boardCode==='BK0734'),undefined);
 const material=rules.find(r=>r.boardCode==='BK0424');assert.equal(profileMatches(material,profile('159001','中证全指建筑材料指数')),true);
 const appliance=rules.find(r=>r.boardCode==='BK0456');assert.equal(profileMatches(appliance,profile('159001','中证全指家用电器指数')),true);
 assert.equal(candidatesFor({namePattern:'电池'},[quote('159001',10),quote('159002',30)])[0].code,'159002');
});
