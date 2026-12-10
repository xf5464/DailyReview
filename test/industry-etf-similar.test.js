'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {overlap,selectSimilar,fetchBoard,validateIndex,augment}=require('../scripts/industry-etf-similar');
const asOf='2026-12-10';
const board={boardCode:'BK1015',asOf,codes:['000001','000002','000003','000004'],complete:true,sourceUrl:'https://example.test/board'};
function index(code,members){return {indexCode:code,indexName:'测试指数',date:'2026-11-30',membersDate:asOf,checkedAt:asOf+'T00:00:00Z',members:members.map(([code,weight])=>({code,weight})),complete:true,sourceUrl:'https://example.test/weights'};}
const close=index('930632',[['000001',30],['000002',30],['000003',20],['000004',10],['000005',10]]);

test('reports board recall, full-index weight allocation and Jaccard with real denominators',()=>{
 const e=overlap(board,close,asOf);assert.equal(e.overlapCount,4);assert.equal(e.boardCoverage,1);assert.equal(e.weightCoverage,.9);assert.equal(e.jaccard,.8);assert.equal(e.eligible,true);
});
test('chooses similarity before fund size, never the largest unrelated fund',()=>{
 const weak=index('000813',[['000001',10],['000002',10],['000003',10],['000005',70]]);
 const best=selectSimilar(board,[{index:weak,etf:{marketCap:1e12}},{index:close,etf:{marketCap:10}}],asOf);
 assert.equal(best.index.indexCode,'930632');
});
test('low coverage, a single coincidental stock and zero overlap do not produce a fallback',()=>{
 const low=index('000813',[['000001',1],['000002',1],['000003',1],['000005',97]]);
 assert.equal(selectSimilar(board,[{index:low,etf:{}}],asOf),null);
 assert.equal(overlap({...board,codes:['000001','000006','000007']},close,asOf).eligible,false);
 assert.equal(overlap({...board,codes:['000011','000012','000013']},close,asOf).eligible,false);
});
test('partial, duplicate, future, stale or negative constituent weights fail closed',()=>{
 for(const mutate of [x=>x.members.pop(),x=>x.members[0].weight=-1,x=>x.members[1].code='000001',x=>x.date='2026-12-11',x=>x.date='2026-10-01',x=>x.complete=false]){
  const x=structuredClone(close);mutate(x);assert.throws(()=>validateIndex(x,asOf));
 }
 assert.throws(()=>overlap({...board,codes:['000001','000001']},close,asOf));
 assert.throws(()=>overlap({...board,asOf:'2026-09-01'},close,asOf));
});
test('complete board pagination checks totals and rejects duplicated constituent codes',async()=>{
 const value=await fetchBoard('BK1015',asOf,async()=>({ok:true,json:async()=>({data:{total:3,diff:[{f12:'000001'},{f12:'000002'},{f12:'000003'}]}})}));
 assert.equal(value.codes.length,3);
 await assert.rejects(fetchBoard('BK1015',asOf,async()=>({ok:true,json:async()=>({data:{total:2,diff:[{f12:'000001'},{f12:'000001'}]}})})));
 await assert.rejects(fetchBoard('SH.LIST0001',asOf,()=>{}));
});
test('existing industry products are always retained, and unavailable larger products are not masked',async()=>{
 const snapshot={asOf,note:'',rows:[{boardCode:'BK1015',status:'verified',etf:{code:'159001'}},{boardCode:'BK0001',status:'unavailable',etf:null}]};
 const result=await augment(snapshot,{}, {quotes:[],getProfile:()=>{throw Error('unexpected')},fetchImpl:()=>{throw Error('unexpected')},now:new Date(asOf)});
 assert.equal(result.rows[0].etf.code,'159001');assert.equal(result.rows[0].etf.matchKind,'same-industry');assert.equal(result.rows[1].status,'unavailable');
});
