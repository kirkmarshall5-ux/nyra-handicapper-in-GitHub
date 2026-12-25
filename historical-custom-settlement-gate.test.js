import test from 'node:test';
import assert from 'node:assert/strict';
import {settleEvidence} from './historical-archive-evidence.js';
import {settleCustomWagers} from './historical-wager-simulator.js';
import {LOWER_DEAD_HEAT} from './historical-finish-ties.js';
const field=Array.from({length:7},(_,i)=>({n:String(i+1),name:'Runner '+(i+1)}));
const race={race:{track:'Test Track',date:'2026-01-01',number:1,surface:'Turf',distance:'6F'},field,models:[{id:'test',model_id:'v1',decision:'RATEABLE',available:true,rankings:field.map((h,i)=>({...h,rank:i+1}))}]};
const standard={track:race.race.track,date:race.race.date,race:1,field,surface:'Turf',distance:'6F',finish:field.map(h=>h.n),win2:8,place2:{1:4,2:3},exactaBase:1,exactaPay:15,sourceRef:'fixture.pdf',verified:true};
function record(o){return {snapshot:{schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',track:race.race.track,date:race.race.date,capturedAt:'2026-01-02T00:00:00Z',sources:[],races:[race]},officials:{1:o}}}
test('custom adapter must not run on unsupported or manually held official results',()=>{
 const variants=[
  {...standard,nonstandard:true,nonstandardKind:'FIRST_PLACE_DEAD_HEAT_RESEARCH'},
  {...standard,nonstandard:true,nonstandardKind:'THIRD_OR_FOURTH_PLACE_DEAD_HEAT_RESEARCH'},
  {...standard,nonstandard:true,nonstandardKind:'LATER_DISQUALIFICATION_RESEARCH'},
  {...standard,nonstandard:true,nonstandardKind:'COUPLED_ENTRY_RESEARCH'},
  {...standard,nonstandard:true,nonstandardKind:'NONFINISHERS_RACE_DAY_DQ_RESEARCH'},
  {...standard,chartIssue:'Missing place or exacta payout; manual review'},
  {...standard,finish:['1','2']},
  {...standard,date:'2026-01-02'},
  {...standard,field:field.slice(1)},
  {...standard,verified:false}
 ];
 for(const o of variants){
  let calls=0;
  const result=settleEvidence([record(o)],[],'WIN_EXACTA',()=>{calls++;return {included:true,stake:1,returned:999};});
  assert.equal(calls,0);assert.equal(result.rows.length,0);assert.ok(result.issues.length);assert.deepEqual(result.records[0].officials[1],o);
 }
});
test('standard and certified lower tie custom settlement continue to use the normal calculation',()=>{
 for(const official of [standard,{...standard,nonstandard:true,nonstandardKind:LOWER_DEAD_HEAT,finishTies:[{place:5,programs:['5','6']}],officialPositions:{1:1,2:2,3:3,4:4,5:5,6:5,7:7}}]){
  let calls=0;
  const r=settleEvidence([record(official)],[],'WIN_EXACTA',(race,o,model)=>{calls++;return settleCustomWagers(race,o,model,{win:2,exacta:1,tickets:[[1,2],[2,1]]});});
  assert.equal(calls,1);assert.equal(r.rows.length,1);assert.equal(r.rows[0].stake,4);assert.equal(r.rows[0].returned,23);
 }
});
