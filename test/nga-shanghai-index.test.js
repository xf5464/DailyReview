'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {parseSohuClose,loadShanghaiIndex}=require('../scripts/nga-shanghai-index');
test('Shanghai close parser uses close rather than amount and rejects empty observations',()=>{
 assert.deepEqual(parseSohuClose(JSON.stringify([{hq:[['2026-12-04','3660','3618.69',0,0,0,0,0,'999999']]}])),[{date:'2026-12-04',value:3618.69}]);
 assert.throws(()=>parseSohuClose(JSON.stringify([{hq:[['2026-12-04','3660',null]]}])));
});
test('Shanghai cache merges corrections incrementally and retains history when both sources fail',async()=>{
 const previous={items:[{date:'2026-12-02',value:3600},{date:'2026-12-04',value:3610}],updatedAt:'old'};
 let requested;
 const fresh=await loadShanghaiIndex({previous,now:new Date('2026-12-06'),fetchImpl:async url=>{requested=url;return {ok:true,text:async()=>JSON.stringify([{hq:[['2026-12-04',3600,3618.69]]}])};}});
 assert.match(requested,/start=20261120/);
 assert.equal(fresh.items.length,2);assert.equal(fresh.items[1].value,3618.69);
 const fallback=await loadShanghaiIndex({previous,fetchImpl:async()=>{throw Error('offline');}});
 assert.deepEqual(fallback.items,previous.items);assert.equal(fallback.updatedAt,'old');assert.equal(fallback.dataFallback,true);
});
test('NGA detail groups index by last trading close, clips to visible periods and excludes future closes',()=>{
 const source=require('node:fs').readFileSync('site/app.js','utf8');
 const code=source.slice(source.indexOf('  function aggregateNgaActivity('),source.indexOf('  function formatDate('));
 const detail=new Function('filteredChart',code+';return ngaActivityDetailChart;')(chart=>({...chart,items:chart.items.filter(x=>x.date>='2026-12-01')}));
 const chart={id:'ngaDailyTopics',items:[{date:'2026-11-30',value:1},{date:'2026-12-04',value:2},{date:'2026-12-06',value:3}],comparisonIndexItems:[{date:'2026-11-27',value:3500},{date:'2026-11-30',value:3600},{date:'2026-12-04',value:3618.69},{date:'2026-12-07',value:3900}]};
 const week=detail(chart,'week','month1');
 assert.deepEqual(week.items.map(x=>x.value),[6]);
 assert.deepEqual(week.rightAxisItems,[{date:'2026-11-30',priceDate:'2026-12-04',value:3618.69}]);
 const month=detail(chart,'month','year1');
 assert.deepEqual(month.rightAxisItems,[{date:'2026-12-01',priceDate:'2026-12-04',value:3618.69}]);
 const day=detail(chart,'day','year1');
 assert.deepEqual(day.rightAxisItems.map(x=>x.date),['2026-12-04']);
 assert.equal(day.rightAxisLabel,'上证指数（点）');
});
