import test from 'node:test';
import assert from 'node:assert/strict';
import {SECOND_PLACE_DEAD_HEAT,verifySecondPlaceDeadHeat,settleReviewedSecondPlace} from './historical-second-place-dead-heat.js';
import {verifyOfficial,evaluateHistoricalCard} from './historical-results.js';
import {settleCustomWagers} from './historical-wager-simulator.js';
import {settlePaperResult} from './paper-results.js';
import {settleEvidence} from './historical-archive-evidence.js';
const field=['5','1','11','13'].map(n=>({n,name:'Horse '+n}));
const race={track:'Test',date:'2026-12-27',number:1,surface:'Synth',distance:'6F'};
const model=(order=['5','1','11','13'])=>({id:'test',model_id:'TEST-v1',available:true,decision:'RATEABLE',rankings:order.map((n,i)=>({...field.find(h=>h.n===n),rank:i+1}))});
const r={race,field,models:[model()],fts_research:null};
const o={...race,race:1,field,finish:['5','1','11','13'],finishTies:[{place:2,programs:['1','11']}],officialPositions:{5:1,1:2,11:2,13:4},win2:7.36,place2:{5:3.62,1:7.94,11:2.34},exactaBase:1,exactaPayouts:{'5-1':30.88,'5-11':7.18},verified:true,nonstandard:true,nonstandardKind:SECOND_PLACE_DEAD_HEAT,reviewScope:'RESEARCH_ONLY',sourceRef:'reviewed.pdf',sourceSha256:'a'.repeat(64)};
const config={win:2,place:2,exacta:2,tickets:[[1,2],[1,3],[1,4]]};
test('both winning exactas receive their own payout and only one race-level hit',()=>{
 const row=settleReviewedSecondPlace(r,o,model(),config);
 assert.equal(row.stake,10);assert.equal(row.returned,87.10);assert.equal(row.exactaHit,true);assert.equal(row.exactaWinningTickets,2);assert.equal(row.actualSecond,null);assert.deepEqual(row.actualSeconds,['1','11']);
 assert.deepEqual(row.wagers.map(w=>w.returned),[7.36,3.62,61.76,14.36,0]);
 assert.deepEqual(settleReviewedSecondPlace(r,{...o,finish:['5','11','1','13'],finishTies:[{place:2,programs:['11','1']}]},model(),config),row);
});
test('each tied runner receives its own place return; reverse exacta is not a winner',()=>{
 for(const [n,place] of [['1',7.94],['11',2.34]]){
  const m=model([n,'5',...field.map(h=>h.n).filter(x=>x!==n&&x!=='5')]);
  const row=settleReviewedSecondPlace(r,o,m,{win:2,place:2,exacta:1,tickets:[[1,2],[2,1]]});
  assert.deepEqual(row.wagers.map(x=>x.returned),[0,place,0,o.exactaPayouts['5-'+n]]);
  assert.equal(row.exactaWinningTickets,1);
 }
});
test('payout units, duplicate selections, and zero-return tickets',()=>{
 const row=settleReviewedSecondPlace(r,{...o,exactaBase:2,exactaPayouts:{'5-1':61.76,'5-11':14.36}},model(),{exacta:1,tickets:[[1,2],[1,2],[1,3],[2,1]]});
 assert.equal(row.stake,3);assert.equal(row.returned,38.06);assert.equal(row.exactaWinningTickets,2);
 const miss=settleReviewedSecondPlace(r,o,model(['13','1','11','5']),{win:2,place:2,exacta:1,tickets:[[1,2]]});
 assert.equal(miss.returned,0);assert.equal(miss.exactaHit,false);
});
test('incomplete, ambiguous or mismatched exceptional evidence fails closed',()=>{
 const bad=[{verified:false},{nonstandard:false},{reviewScope:'PRODUCTION'},{sourceSha256:''},{sourceRef:''},{exactaPay:30.88},{exactaBase:0},{exactaPayouts:{'5-1':30.88}},{exactaPayouts:{'5-1':30.88,'5-11':7.18,'1-5':1}},{exactaPayouts:{'5-1':30.88,'5-11':NaN}},{place2:{5:3.62,1:7.94}},{place2:{5:3.62,1:7.94,11:2.34,13:1}},{finish:['5','1','13','11']},{finishTies:[{place:1,programs:['5','1']}]},{finishTies:[{place:2,programs:['1','1']}]},{officialPositions:{5:1,1:2,11:3,13:4}},{officialPositions:{5:1,1:2,11:2,13:3}},{field:field.slice(0,3)},{field:field.map(h=>h.n==='11'?{...h,name:'Different'}:h)},{surface:'Dirt'},{distance:'7F'},{race:2},{refund:true},{coupled:true},{disqualifications:['5']},{chartIssue:'Unclear'}];
 for(const x of bad)assert.throws(()=>verifySecondPlaceDeadHeat(r,{...o,...x}),/Second-place dead-heat research/);
});
test('FTS, PASS, incomplete rankings, unavailable ranks and invalid tickets do not count as losses',()=>{
 const cases=[[{...r,fts_research:{horse13:{}}},model()],[r,{...model(),decision:'PASS'}],[r,{...model(),rankings:model().rankings.slice(0,3)}],[r,{...model(),rankings:model().rankings.map(h=>({...h,rank:1}))}]];
 for(const [race,m] of cases){const row=settleReviewedSecondPlace(race,o,m,config);assert.equal(row.included,false);assert.equal(row.stake,0);}
 assert.equal(settleReviewedSecondPlace(r,o,model(),{exacta:2,tickets:[[1,5]]}).included,false);
 for(const c of [{exacta:1,tickets:[[1,1]]},{win:NaN},{win:1.001},{exacta:1,tickets:[]},{win:2,tickets:[[1,2]]}])assert.throws(()=>settleReviewedSecondPlace(r,o,model(),c));
});
test('production gate, paper, custom, card and archive remain closed to this research record',()=>{
 assert.throws(()=>verifyOfficial(r,o));
 assert.throws(()=>settlePaperResult({model:model(),field,race,official:o}));
 assert.equal(settleCustomWagers(r,o,model(),config).included,false);
 const snapshot={schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',capturedAt:'2026-12-28T00:00:00Z',track:race.track,date:race.date,sources:[],races:[r]};
 assert.equal(evaluateHistoricalCard(snapshot,{1:o}).rows.length,0);
 assert.equal(settleEvidence([{snapshot,officials:{1:o}}]).rows.length,0);
});

test('Gulfstream reviewed payout values: both exactas, one race, no mutation',()=>{
 const gpField=['2','7','8','9'].map(n=>({n,name:'Runner '+n}));
 const gpRace={...race,track:'Test Gulfstream',surface:'Turf',distance:'1 1/16M'};
 const gp={...r,race:gpRace,field:gpField};
 const chart={...o,track:gpRace.track,surface:gpRace.surface,distance:gpRace.distance,field:gpField,finish:['2','7','8','9'],finishTies:[{place:2,programs:['7','8']}],officialPositions:{2:1,7:2,8:2,9:4},win2:3.60,place2:{2:2.20,7:2.40,8:2.40},exactaPayouts:{'2-7':2.90,'2-8':3.90}};
 const m={...model(),rankings:gpField.map((h,i)=>({...h,rank:i+1}))};
 const before=JSON.stringify([gp,chart,m]);
 const row=settleReviewedSecondPlace(gp,chart,m,{win:2,exacta:2,tickets:[[1,2],[1,3],[1,4]]});
 assert.equal(row.stake,8);assert.equal(row.returned,17.20);assert.equal(row.exactaWinningTickets,2);assert.equal(row.exactaHit,true);
 assert.equal(JSON.stringify([gp,chart,m]),before);
});
