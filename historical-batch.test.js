import test from 'node:test';
import assert from 'node:assert/strict';
import {bankrollMetrics,evaluateHistoricalBatch} from './historical-batch.js';
test('batch bankroll measures drawdown from starting balance and excludes PASS',()=>{
 const row=(returned,wagers=[])=>({included:true,stake:4,returned,wagers});
 const m=bankrollMetrics([row(0),{included:false},row(0),row(24,[{type:'exacta12',hit:true,returned:20,cost:1}]),row(0),row(2)]);
 assert.equal(m.maxDrawdown,8);assert.equal(m.longestNoReturn,2);assert.equal(m.longestNetLoss,2);assert.equal(m.medianExacta,20);assert.equal(m.frequency[20],1);
});
test('batch rejects empty input and unknown strategy',()=>{assert.throws(()=>evaluateHistoricalBatch([]));assert.throws(()=>evaluateHistoricalBatch([{}],'invalid'));});

import {historicalSnapshot,evaluateHistoricalCard,summarizeHistorical} from './historical-results.js';
function fixture(date){
 const field=[{n:'1',name:'Alpha'},{n:'2',name:'Beta'},{n:'3',name:'Gamma'}],race={track:'Test Track',date,number:1,surface:'Dirt',distance:'6F'};
 const dashboard={race,field,models:[{id:'drfContender',label:'DRF Contender',model_id:'TEST',available:true,decision:'RATEABLE',rankings:field.map((h,i)=>({...h,rank:i+1,score:3-i}))}]};
 return {snapshot:historicalSnapshot({dashboards:[dashboard],capturedAt:'2026-11-30T00:00:00Z'}),officials:{1:{...race,race:1,verified:true,sourceRef:'fixture.pdf',field,finish:['1','2','3'],win2:8,place2:{1:4,2:3},exactaPay:30,exactaBase:2}}};
}
test('batch settlement matches individual cards, strategy changes and JSON roundtrip',()=>{
 const a=fixture('2025-01-01'),b=fixture('2025-01-02'),before=JSON.stringify([a,b]);
 for(const strategy of ['WIN_EXACTA','WIN_PLACE_EXACTA','WIN_PLACE']){
  const expected=[a,b].flatMap(c=>evaluateHistoricalCard(c.snapshot,c.officials,strategy).rows);
  const actual=evaluateHistoricalBatch([b,a],strategy);
  assert.deepEqual(actual.rows.map(({surface,distance,...r})=>r),expected);
  assert.deepEqual(actual.summary.map(({bankroll,...s})=>s),summarizeHistorical(expected));
  assert.equal(actual.summary.find(s=>s.id==='drfContender').races,2);
  assert.deepEqual(evaluateHistoricalBatch(JSON.parse(JSON.stringify(actual)).cards,strategy),actual);
 }
 assert.equal(JSON.stringify([a,b]),before);
 assert.throws(()=>evaluateHistoricalBatch([a,a]),/Duplicate/);
});
test('unverified official race contributes no stake and remains pending',()=>{
 const a=fixture('2025-01-01'),b=fixture('2025-01-02');b.officials[1].verified=false;
 const out=evaluateHistoricalBatch([a,b]);assert.equal(out.pending.length,1);assert.equal(out.summary.find(s=>s.id==='drfContender').stake,4);
});

test('PP-only batch preserves retained inputs through JSON and strategy changes without settlement',()=>{
 const a=fixture('2025-01-01');a.officials={};a.pendingInputs=[{file:'pending.pdf',card:{track:a.snapshot.track,date:a.snapshot.date,source_sha256:'a'.repeat(64),parser_version:'test-v1',races:{1:{race:1}}}}];
 for(const strategy of ['WIN_EXACTA','WIN_PLACE_EXACTA','WIN_PLACE']){
  const out=evaluateHistoricalBatch([a],strategy);
  assert.equal(out.pending.length,1);assert.ok(out.rows.every(r=>!r.included&&r.stake===0));assert.ok(out.summary.every(s=>s.stake===0&&s.races===0));
  const reopened=evaluateHistoricalBatch(JSON.parse(JSON.stringify(out)).cards,strategy);
  assert.deepEqual(reopened.cards[0].pendingInputs,a.pendingInputs);assert.deepEqual(reopened,out);
 }
});

import {settleEvidence,exportEvidence,restoreEvidence} from './historical-archive-evidence.js';
test('partial card recovery preserves completed races and settles recovered races exactly once in either order',()=>{const complete=fixture('2025-01-01');complete.snapshot.sources=[{provider:'DRF',name:'fixture.pdf',sha256:'a'.repeat(64),parserVersion:'test-v1'}];const second=structuredClone(complete.snapshot.races[0]);second.race.number=2;complete.snapshot.races.push(second);complete.officials[2]={...complete.officials[1],race:2,number:2};const partial=structuredClone(complete);delete partial.officials[2];partial.pendingInputs=[{file:'fixture.pdf',card:{source_format:'DRF',track:partial.snapshot.track,date:partial.snapshot.date,source_sha256:'a'.repeat(64),parser_version:'test-v1',races:{1:{race:1},2:{race:2}}}}];const initial=settleEvidence([partial]);assert.equal(initial.rows.filter(r=>r.included).length,1);assert.equal(initial.issues.length,1);for(const records of [[partial,complete,complete],[complete,partial,complete]]){const restored=restoreEvidence([],JSON.parse(JSON.stringify(exportEvidence(records))));const result=settleEvidence(restored.records);assert.equal(result.quarantinedRaces,0);assert.equal(result.issues.length,0);assert.equal(result.rows.filter(r=>r.included).length,2);assert.equal(result.rows.reduce((s,r)=>s+r.stake,0),8);assert.equal(result.rows.reduce((s,r)=>s+r.returned,0),46);assert.equal(restored.records.length,2);}});

test('complementary partial evidence equals complete card settlement across strategies and import orders',()=>{
 const full=fixture('2025-01-01');
 full.snapshot.sources=[{provider:'DRF',name:'fixture.pdf',sha256:'a'.repeat(64),parserVersion:'test-v1'}];
 const second=structuredClone(full.snapshot.races[0]);second.race.number=2;full.snapshot.races.push(second);
 full.officials[2]={...full.officials[1],race:2,number:2};
 const a=structuredClone(full),b=structuredClone(full);
 delete a.officials[2];delete b.officials[1];
 for(const p of [a,b])p.pendingInputs=[{file:'fixture.pdf',card:{source_format:'DRF',track:full.snapshot.track,date:full.snapshot.date,source_sha256:'a'.repeat(64),parser_version:'test-v1',races:{1:{race:1},2:{race:2}}}}];
 a.officials[1].sourceSha256='b'.repeat(64);b.officials[2].sourceSha256='c'.repeat(64);
 const metrics=r=>({rows:r.rows.filter(x=>x.included).map(x=>[x.race,x.stake,x.returned]).sort(),issues:r.issues.length,quarantined:r.quarantinedRaces});
 for(const strategy of ['WIN_EXACTA','WIN_PLACE_EXACTA','WIN_PLACE']){
  const expected=metrics(settleEvidence([full],[],strategy));
  for(const records of [[a,b],[b,a],[a,b,a,b]]){
   const restored=restoreEvidence([],JSON.parse(JSON.stringify(exportEvidence(records))));
   assert.deepEqual(metrics(settleEvidence(restored.records,[],strategy)),expected);
   assert.equal(restored.records.length,2);
  }
 }
});
