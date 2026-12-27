const test=require('node:test'),assert=require('node:assert/strict');
const m=require('../scripts/etf-index-drawdown'),g=require('../scripts/etf-theme-groups');
const D='2026-12-25';
const p=(code,cap)=>({provider:'CSI',code,name:code,products:[{code:'6'+code.slice(1),name:code,indexKey:'CSI:'+code,listed:true,date:D,marketCap:cap,scaleBasis:'exchange-total-market-cap'}]});
const a=p('000001',100),b=p('000002',200),c=p('000003',300);
const points=v=>[['2026-06-01',100],[D,v]];
test('group selection uses biggest ETF before drawdown filter and does not substitute smaller eligible history',()=>{
 const map={'CSI:000001':'主题','CSI:000002':'主题','CSI:000003':null},u={complete:true,indices:[a,b,c]};
 const raw=m.buildChart(u,[m.summarize(a,points(40),D),m.summarize(b,points(90),D),m.summarize(c,points(5),D)],{asOf:D});
 const report=g.groupChart(raw,map);assert.equal(report.totalCount,1);assert.equal(report.excludedCompositeCount,1);assert.equal(report.rows[0].representativeIndex.code,b.code);assert.equal(report.rows[0].drawdown,10);assert.deepEqual(m.reportBands(report).map(x=>x.length),[0,0,0]);
 const missing=m.buildChart(u,[m.summarize(a,points(40),D)],{asOf:D});
 assert.equal(g.groupChart(missing,map).rows[0].status,'unavailable');
 assert.equal(g.groupChart(missing,map).rows[0].representativeIndex.code,b.code);
 assert.deepEqual(g.representativeIndices(u,D,map).map(x=>x.code),[b.code]);
});
test('unknown theme and incomplete member market cap prevent full certification',()=>{
 const map={'CSI:000001':'主题','CSI:000002':'主题'};
 const incomplete={...b,products:[{...b.products[0],marketCap:null}]};
 const raw=m.buildChart({complete:true,indices:[a,incomplete,c]},[m.summarize(a,points(40),D)],{asOf:D});
 const d=g.groupChart(raw,map);assert.equal(d.unclassifiedIndexCount,1);assert.equal(d.scopeComplete,false);assert.equal(d.rows[0].representativeIndex,null);assert.equal(d.rows[0].status,'unavailable');
});
test('initial production snapshot has a complete one-representative mapping and 11 qualifying historical-peak themes',()=>{
 const s=require('../scripts/data/etf-index-drawdown.json'),d=g.groupChart(s.chart);
 // Subsequent refreshed raw snapshots can be partial or have updated listings.
 if(s.asOf!=='2026-12-25'||s.chart.verifiedCount!==240)return;
 assert.equal(d.totalCount,51);assert.equal(d.classifiedIndexCount,195);assert.equal(d.excludedCompositeCount,45);assert.equal(d.unclassifiedIndexCount,0);assert.equal(d.verifiedCount,51);assert.equal(d.complete,true);
 assert.deepEqual(m.reportBands(d).map(x=>x.length),[5,3,3]);
 assert.equal(d.rows.find(r=>r.name==='芯片及半导体').etf.code,'588170');
 assert.equal(d.rows.find(r=>r.name==='通信及5G').etf.code,'515880');
});
