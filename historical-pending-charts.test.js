import test from 'node:test';
import assert from 'node:assert/strict';
import {chartIdentity,mergePendingCharts,combineComplementaryCharts} from './historical-pending-charts.js';
const chart=(hash='a',races=[1,2])=>({file:'chart.pdf',sha256:hash.repeat(64),parsed:{identities:races.map(race=>({track:'Belmont at the Big A',date:'2026-12-09',race})),races:[]}});
test('unmatched charts retain evidence, deduplicate and merge independently of order',()=>{
 const a=chart(),b=chart('b',[3]);
 const merged=mergePendingCharts([a],[b,a]);
 assert.equal(merged.length,2);
 assert.deepEqual(merged,mergePendingCharts([b],[a]));
 assert.deepEqual(merged,mergePendingCharts([],JSON.parse(JSON.stringify(merged))));
 assert.notEqual(merged[0],a);
});
test('reject invalid chart identities and fingerprints',()=>{
 for(const c of [chart('a',[]),chart('a',[1,1]),chart('a',[0]),chart('a',[1.5]),{...chart(),sha256:'invalid'}])assert.throws(()=>mergePendingCharts([],[c]));
 const mixed=chart();mixed.parsed.identities[1].date='2026-12-08';assert.throws(()=>chartIdentity(mixed));
});

test('complementary charts preserve provenance and order-independent race coverage',()=>{
 const a=chart('a',[1,2]),b=chart('b',[3,4]);
 const result=combineComplementaryCharts([a,b,a]);
 assert.deepEqual(result.raceNumbers,[1,2,3,4]);
 assert.deepEqual(result,combineComplementaryCharts([b,a]));
 assert.equal(result.charts.length,2);
 assert.deepEqual(result.charts.map(c=>c.sha256),[a.sha256,b.sha256]);
 assert.throws(()=>combineComplementaryCharts([a,chart('c',[2,3])]),/Overlapping/);
 const other=chart('d',[5]);other.parsed.identities[0].date='2026-12-08';
 assert.throws(()=>combineComplementaryCharts([a,other]),/differ/);
 assert.throws(()=>combineComplementaryCharts([]),/No chart/);
});

test('same-hash richer parse recovers a pending race without overriding previously verified results',()=>{
 const a=chart(),o={race:1,verified:true,field:[{n:'1',name:'A'}],finish:['1'],surface:'Dirt',distanceFurlongs:6,win2:6,place2:{1:3},exactaPay:8,exactaBase:1};
 a.parsed.races=[o];a.parsed.pending=[{race:2,reason:'Unparsed'}];a.parsed.parserVersion='v1';
 const b=structuredClone(a);b.parsed.races.push({...o,race:2});b.parsed.pending=[];b.parsed.parserVersion='v2';
 for(const pair of [[a,b],[b,a]]){const z=mergePendingCharts([pair[0]],[pair[1]]);assert.equal(z.length,1);assert.equal(z[0].parsed.races.length,2);assert.deepEqual(z[0].parsed.races[0],o);assert.deepEqual(mergePendingCharts(z,[a,b]),z);}
 assert.deepEqual(mergePendingCharts([a],[b]),mergePendingCharts([b],[a]));
 const conflict=structuredClone(b);conflict.parsed.races[0].win2=99;
 assert.throws(()=>mergePendingCharts([a],[conflict]),/conflicting verified result/);
 assert.equal(a.parsed.races.length,1);assert.equal(a.parsed.races[0].win2,6);
});


const coupledHold=(race=2)=>({track:'Belmont at the Big A',date:'2026-12-09',race,reason:'Coupled starter field extracted; official wagering-interest and payout verification required',coupledStarterEvidence:{schema:'nyra-coupled-starter-hold-v1',status:'REVIEW_ONLY',starterField:[{n:'1A',name:'Alpha'},{n:'2',name:'Beta'}],sourcePages:[2]}});
const heldCharts=()=>{
 const old=chart();old.parsed.pending=[{track:'Belmont at the Big A',date:'2026-12-09',race:2,reason:'Ambiguous or coupled starter program'}];old.parsed.parserVersion='v1';
 const enriched=structuredClone(old);enriched.parsed.pending=[coupledHold()];enriched.parsed.parserVersion='v2';return [old,enriched];
};
test('same-fingerprint pending-only improvement keeps richer evidence even without new verified races',()=>{
 const [old,enriched]=heldCharts();
 for(const [a,b] of [[old,enriched],[enriched,old]]){
  const merged=mergePendingCharts([a],[b]);assert.equal(merged.length,1);assert.equal(merged[0].parsed.races.length,0);
  assert.deepEqual(merged[0].parsed.pending,[coupledHold()]);
  assert.ok(merged[0].previousParses.some(x=>x.pending[0].reason===old.parsed.pending[0].reason));
  const again=mergePendingCharts(merged,[old,enriched]);assert.deepEqual(again,merged);
  assert.deepEqual(mergePendingCharts([],JSON.parse(JSON.stringify(again))),again);
 }
 assert.equal(old.parsed.pending[0].coupledStarterEvidence,undefined);
});
test('verified coverage improvement preserves coupled review evidence from older parser',()=>{
 const [old,enriched]=heldCharts();const better=structuredClone(old);
 better.parsed.races=[{race:1,verified:true,field:[{n:'3',name:'C'}],finish:['3'],surface:'Dirt',distanceFurlongs:6,win2:6,place2:{3:3},exactaPay:8,exactaBase:1}];
 const merged=mergePendingCharts([enriched],[better]);
 assert.equal(merged[0].parsed.races.length,1);assert.deepEqual(merged[0].parsed.pending,[coupledHold()]);
 assert.deepEqual(merged,mergePendingCharts([better],[enriched]));
});
test('conflicting same-hash coupled rosters and automatic promotion are rejected',()=>{
 const [,enriched]=heldCharts(),conflict=structuredClone(enriched);conflict.parsed.pending[0].coupledStarterEvidence.starterField[0].name='Different';
 assert.throws(()=>mergePendingCharts([enriched],[conflict]),/conflicting coupled starter evidence/);
 const promoted=structuredClone(enriched);promoted.parsed.pending=[];promoted.parsed.races=[{race:2,verified:true}];
 assert.throws(()=>mergePendingCharts([enriched],[promoted]),/cannot be promoted automatically/);
});
test('invalid, mismatched, payout-bearing, duplicate or falsely verified holds are rejected on initial import',()=>{
 const [,enriched]=heldCharts();
 for(const mutate of [
  r=>r.coupledStarterEvidence.starterField[0].n='1',
  r=>r.coupledStarterEvidence.starterField[1].n='1A',
  r=>r.coupledStarterEvidence.status='VERIFIED',
  r=>r.coupledStarterEvidence.win2=4,
  r=>r.race=99,r=>r.date='2026-12-10',r=>r.coupledStarterEvidence.sourcePages=[0],r=>r.finish=['1A','2'],
 ]){
  const c=structuredClone(enriched);mutate(c.parsed.pending[0]);assert.throws(()=>mergePendingCharts([],[c]),/Invalid coupled starter hold/);
 }
});
