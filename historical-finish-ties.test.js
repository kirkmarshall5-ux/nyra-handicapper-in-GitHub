import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyFinishTiePolicy,LOWER_DEAD_HEAT} from './historical-finish-ties.js';
import {verifyOfficial,evaluateHistoricalRace,STRATEGIES} from './historical-results.js';
import {settleEvidence,exportEvidence,restoreEvidence} from './historical-archive-evidence.js';
import {settleCustomWagers} from './historical-wager-simulator.js';
import {settlePaperResult} from './paper-results.js';
const field=Array.from({length:8},(_,i)=>({n:String(i+1),name:'Runner '+(i+1)}));
const r={race:{track:'Test Track',date:'2026-01-01',number:1,surface:'Dirt',distance:'6F'},field,models:[{id:'testModel',label:'Test',available:true,decision:'RATEABLE',model_id:'TEST-v1',rankings:field.map((h,i)=>({...h,rank:i+1}))}],fts_research:null,cancelled:false};
const o={track:r.race.track,date:r.race.date,race:1,surface:'Dirt',distance:'6F',field,finish:field.map(h=>h.n),win2:8,place2:{1:4,2:3},exactaBase:1,exactaPay:15,sourceRef:'test.pdf',verified:true,nonstandard:true,nonstandardKind:LOWER_DEAD_HEAT,finishTies:[{place:6,programs:['6','7']}],officialPositions:{1:1,2:2,3:3,4:4,5:5,6:6,7:6,8:8}};
const card=official=>({snapshot:{schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',capturedAt:'2026-01-02T00:00:00Z',track:r.race.track,date:r.race.date,sources:[],races:[r]},officials:{1:official}});
test('explicit lower-place tie preserves positions and ordinary W/P/exacta returns',()=>{
 verifyFinishTiePolicy(o);assert.deepEqual(verifyOfficial(r,o),o.finish);
 const plain={...o};delete plain.nonstandard;delete plain.nonstandardKind;delete plain.finishTies;delete plain.officialPositions;
 for(const s of Object.keys(STRATEGIES))assert.deepEqual(evaluateHistoricalRace(r,o,s),evaluateHistoricalRace(r,plain,s));
 const flipped={...o,finish:['1','2','3','4','5','7','6','8']};
 for(const s of Object.keys(STRATEGIES))assert.deepEqual(evaluateHistoricalRace(r,o,s),evaluateHistoricalRace(r,flipped,s));
 assert.deepEqual(settleCustomWagers(r,o,r.models[0],{win:2,place:2,exacta:1,tickets:[[1,2]]}),settleCustomWagers(r,plain,r.models[0],{win:2,place:2,exacta:1,tickets:[[1,2]]}));
 assert.deepEqual(settlePaperResult({model:r.models[0],field,official:o,race:r.race}),settlePaperResult({model:r.models[0],field,official:plain,race:r.race}));
});
test('unsupported nonstandard evidence remains pending with no ordinary ROI rows',()=>{
 const malformed=[
  {...o,nonstandardKind:undefined},{...o,nonstandard:false},{...o,finishTies:[]},{...o,finishTies:[{place:2,programs:['2','3']}]},{...o,finishTies:[{place:4,programs:['4','5']}]},{...o,finishTies:[{place:6,programs:['6','8']}]},{...o,finishTies:[{place:6,programs:['6','6']}]},{...o,finishTies:[{place:6,programs:['6','7','8']}]},{...o,officialPositions:{...o.officialPositions,7:7}},{...o,officialPositions:{...o.officialPositions,8:7}},{...o,officialPositions:{...o.officialPositions,2:1}},{...o,refund:true},{...o,chartIssue:'Refund'},{...o,exactaPay:null},{...o,place2:{1:4,2:3,3:3}}
 ];
 for(const a of malformed){assert.throws(()=>verifyOfficial(r,a));assert.equal(settleEvidence([card(a)]).rows.length,0);assert.equal(settleCustomWagers(r,a,r.models[0],{win:2}).included,false);assert.throws(()=>settlePaperResult({model:r.models[0],field,official:a,race:r.race}));}
});
test('archive round trip retains tie metadata; duplicate import cannot double-count; tie discrepancy quarantines',()=>{
 const a=card(o),restored=restoreEvidence([],JSON.parse(JSON.stringify(exportEvidence([a,a]))));
 assert.equal(restored.records.length,1);assert.deepEqual(restored.records[0].officials[1].finishTies,o.finishTies);
 const s=settleEvidence(restored.records,[a]);assert.equal(s.rows.length,1);assert.equal(s.rows[0].returned,23);
 const b=card({...o,officialPositions:{...o.officialPositions,7:7}});const bad=settleEvidence([a],[b]);assert.equal(bad.conflicts[0].type,'OFFICIAL_RESULT');assert.equal(bad.rows.length,0);
});
