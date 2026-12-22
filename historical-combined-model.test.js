import test from 'node:test';
import assert from 'node:assert/strict';
import {historicalCombinedModel,historicalDistance,historicalSurfaceDistance,COMBINED_MODEL_ID} from './historical-combined-model.js';
import {evaluateCurrentReport} from './historical-current-report.js';
import {evaluateHistoricalBatch} from './historical-batch.js';
import {historicalSnapshot} from './historical-results.js';
const field=['Alpha','Beta','Gamma','Delta','Epsilon'].map((name,i)=>({n:String(i+1),name}));
const vers={ca2:'CA2-v1.0',brisResearch:'BRISNET-BEST063400-LATE25-EARLY75-20261104',brisContender:'CONTENDER-BRISNET-20261021-input-v2',primePower:'BRISNET-PRIME-POWER-source',morningLine:'MORNING-LINE-source'};
const orders={ca2:[1,2,3,4,5],brisResearch:[4,3,2,1,5],brisContender:[5,3,4,2,1],primePower:[5,2,1,4,3],morningLine:[1,2,3,4,5]};
function fixture(surface='Dirt',distance='6F'){
 const race={track:'Test Track',date:'2026-12-22',number:1,surface,distance};
 const mk=id=>({id,label:id,provider:'BRISNET',model_id:vers[id],decision:id==='primePower'||id==='morningLine'?'REFERENCE':'RATEABLE',available:true,rankings:orders[id].map((n,i)=>({...field[n-1],rank:i+1,score:100-i}))});
 const dashboard={race,field,models:['ca2','brisResearch','brisContender'].map(mk),prime_power:Object.fromEntries(orders.primePower.map((n,i)=>[field[n-1].name.toLowerCase(),100-i])),morning_line:mk('morningLine'),fts_research:{}};
 return {snapshot:historicalSnapshot({dashboards:[dashboard],capturedAt:'2026-12-22T12:00:00Z'}),officials:{1:{...race,race:1,verified:true,sourceRef:'fixture.pdf',field,finish:['4','2','1','3','5'],win2:12,exactaPay:25,exactaBase:1}}};
}
const order=r=>historicalCombinedModel(r)?.rankings.map(h=>h.n);
test('frozen routing for all six surface/distance categories',()=>{
 for(const [s,d,z] of [['Dirt','6F','45213'],['Dirt','8F','34215'],['Turf','6F','12345'],['Turf','8F','45213'],['Synth','6F','12345'],['Synth','8F','12345']])assert.equal(order(fixture(s,d).snapshot.races[0]).join(''),z);
});
test('source versions, no fallback, FTS, invalid conditions, active identity and explicit gates',()=>{
 const cases=[
 r=>r.models.find(m=>m.id==='ca2').decision='PASS',
 r=>r.models.find(m=>m.id==='ca2').model_id='other',
 r=>r.models.find(m=>m.id==='brisResearch').decision='PASS',
 r=>r.models.find(m=>m.id==='primePower').rankings.pop(),
 r=>r.models.find(m=>m.id==='primePower').rankings[0].name='Incorrect name',
 r=>r.models.find(m=>m.id==='ca2').rankings[0].rank=2,
 r=>r.field.pop(),
 r=>r.field.push({n:'6',name:'New eligible runner'}),
 r=>r.fts_research={alpha:{}},
 r=>r.race.distance='unknown',
 r=>r.race.surface='Unknown',
 r=>r.race.unsupported=true,
 r=>r.ca2={decision:'PASS',order:[]},
 r=>r.ca2={decision:'RATEABLE',order:['2','1','3','4','5']},
 r=>r.models=r.models.filter(m=>m.id!=='ca2')
 ];
 for(const change of cases){const c=fixture(),r=c.snapshot.races[0];change(r);assert.equal(historicalCombinedModel(r).decision,'PASS');const report=evaluateCurrentReport([c]);assert.equal(report.summary.find(m=>m.id===COMBINED_MODEL_ID).wagers.win.stake,0);}
 const c=fixture();c.snapshot.races[0].models=[];assert.equal(historicalCombinedModel(c.snapshot.races[0]),null);
});
test('new report includes research model, exacta cost, win%, common sample, and does not rewrite historical archive',()=>{
 const card=fixture(),before=JSON.stringify(card),batch=evaluateHistoricalBatch([card]),report=evaluateCurrentReport(batch.cards),m=report.summary.find(m=>m.id===COMBINED_MODEL_ID);
 assert.equal(m.winPct,100);assert.equal(m.wagers.win.returned,12);
 assert.deepEqual(['exacta12','exacta123','exacta1234'].map(k=>[m.wagers[k].stake,m.wagers[k].returned]),[[2,0],[4,50],[6,50]]);
 assert.deepEqual(report.commonSummary.map(m=>m.wagers.win.races),[1,1,1,1,1,1]);
 assert.equal(report.breakdowns.surfaceDistance[0].value,'Dirt sprint');
 assert.deepEqual(report.combinedEvidence[0].order,['4','5','2','1','3']);
 assert.equal(JSON.stringify(card),before);assert.equal(JSON.stringify(batch.cards[0]),before);
 assert.deepEqual(evaluateCurrentReport(JSON.parse(JSON.stringify(batch.cards))),report);
 const pending=fixture();pending.officials={};const p=evaluateCurrentReport([pending]);assert.equal(p.summary.find(m=>m.id===COMBINED_MODEL_ID).wagers.win.stake,0);assert.equal(p.combinedEvidence[0].settlementIncluded,false);
});
test('historical chart correction changes roles and incomplete inactive inputs remain excluded',()=>{
 const c=fixture('Turf','8F'),r=c.snapshot.races[0];assert.equal(order(r).join(''),'45213');
 r.race.surface='Synth';c.officials[1].surface='Synth';assert.equal(order(r).join(''),'12345');
 r.models=r.models.filter(m=>m.id!=='primePower');assert.equal(order(r).join(''),'12345'); // reference not required here
 r.race.surface='Dirt';c.officials[1].surface='Dirt';assert.equal(order(r).join(''),'34215');
});

test('all compact historical PP/chart distance forms route correctly, including fractions and mile plus yards',()=>{
 for(const [distance,expected,segment] of [['5 1/2F',5.5,'sprint'],['6 1/2F',6.5,'sprint'],['7 1/2F',7.5,'sprint'],['1M',8,'route'],['1 1/16M',8.5,'route'],['1 1/8M',9,'route'],['1M 70Y',8+70/220,'route'],['1M 40Y',8+40/220,'route'],['8.5F',8.5,'route']]){
  const c=fixture('Dirt',distance),r=c.snapshot.races[0];
  assert.equal(historicalDistance(r.race),expected);
  assert.equal(historicalSurfaceDistance(r.race),'Dirt '+segment);
  assert.equal(order(r).join(''),segment==='route'?'34215':'45213');
  assert.equal(evaluateCurrentReport([c]).summary.find(m=>m.id===COMBINED_MODEL_ID).wagers.win.races,1);
 }
 for(const distance of ['1 1/0M','1 9/8M','1M 220Y','1M 70Y extra','5.5 1/2F','unknown','6','1F','33F']){
  const r=fixture('Dirt',distance).snapshot.races[0];
  assert.equal(historicalDistance(r.race),null);assert.equal(historicalCombinedModel(r).decision,'PASS');
 }
});
