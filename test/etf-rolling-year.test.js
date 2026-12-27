const test=require('node:test'),assert=require('node:assert/strict');
const m=require('../scripts/etf-index-drawdown'),r=require('../scripts/etf-rolling-year');
const i={provider:'CSI',code:'930781',name:'中证影视'};
function dates(a,b){const out=[];for(let t=Date.parse(a);t<=Date.parse(b);t+=86400000){const d=new Date(t);if(d.getUTCDay()!==0&&d.getUTCDay()!==6)out.push([d.toISOString().slice(0,10),90]);}return out;}
test('rolling peak expires as calendar year advances',()=>{
 const pts=dates('2025-12-25','2026-12-28');pts.find(a=>a[0]==='2025-12-25')[1]=200;pts.find(a=>a[0]==='2025-12-29')[1]=150;
 const a=r.summarize(i,pts,'2026-12-25'),b=r.summarize(i,pts,'2026-12-28');
 assert.equal(a.drawdown,55);assert.equal(b.drawdown,40);assert.equal(b.highDate,'2025-12-29');
 assert.equal(r.startDate('2028-02-29'),'2027-02-28');
});
test('same-date historical cache is not a rolling summary; derive only exact covered recent peak',()=>{
 const d='2026-12-25',s=m.summarize(i,[['2015-06-12',100],['2026-02-10',80],[d,60]],d);
 assert.equal(r.valid(s,i,d),false);assert.equal(r.derive(i,s,d),null);
 const a=m.summarize(i,[['2015-06-12',100],['2026-02-10',200],[d,90]],d);const b=r.derive(i,a,d);assert.equal(b.drawdown,55);assert.equal(r.valid(b,i,d),true);assert.equal(r.valid(b,i,'2026-12-28'),false);
 assert.throws(()=>r.summarize(i,[['2026-12-24',100],[d,90]],d),/coverage/);
});
test('missing rolling history never leaks historical decline into a theme row',()=>{
 const s=require('../scripts/data/etf-index-drawdown.json'),c=r.chart(s.chart,[]);
 assert.equal(c.verifiedCount,0);assert.equal(c.complete,false);assert.equal(c.rows.every(x=>x.drawdown===null),true);assert.equal(c.benchmarks.length,2);
});
test('fixed benchmarks have independent rolling three-year basis and expire old peak',()=>{
 const i={provider:'CSI',code:'000300',name:'沪深300'},a=dates('2023-12-25','2026-12-28');
 a.find(p=>p[0]==='2023-12-25')[1]=200;a.find(p=>p[0]==='2024-01-02')[1]=150;
 const x=r.summarize(i,a,'2026-12-25',3),y=r.summarize(i,a,'2026-12-28',3);
 assert.equal(x.drawdown,55);assert.equal(y.drawdown,40);assert.equal(y.historyBasis,r.BENCH_BASIS);assert.equal(r.valid(y,i,'2026-12-28'),false);assert.equal(r.valid(y,i,'2026-12-28',3),true);
 const snapshot=require('../scripts/data/etf-index-drawdown.json'),chart=r.chart(snapshot.chart,snapshot.rollingSummaries);
 if(snapshot.groupedChart.benchmarkHighBasis===r.BENCH_BASIS){assert.equal(chart.benchmarks.every(b=>b.status==='verified'),true);assert.equal(chart.benchmarkLookbackMonths,36);}
});
