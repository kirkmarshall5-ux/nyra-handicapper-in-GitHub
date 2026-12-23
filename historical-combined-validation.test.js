import test from 'node:test';
import assert from 'node:assert/strict';
import {captureCombinedValidation,historicalValidationModel,VALIDATION_MODEL_KEY} from './historical-combined-validation.js';
import {historicalSnapshot} from './historical-results.js';
import {evaluateCurrentReport,evaluateSavedValidation} from './historical-current-report.js';
import {historicalStarterSelection} from './historical-starter-selection.js';
import {correctRaceConditions} from './manual-race-conditions.js';
import {activeRunner} from './active-field.js';
const field=['Alpha','Beta','Gamma','Delta','Epsilon'].map((name,i)=>({n:String(i+1),name}));
const rr={id:'brisResearch',label:'Brisnet RR',decision:'RATEABLE',model_id:'BRISNET-BEST063400-LATE25-EARLY75-20261104',available:true,complete:true,rankings:[field[3],field[2],field[1],field[0],field[4]].map((h,i)=>({...h,rank:i+1}))};
const ca={decision:'RATEABLE',model_id:'CA2-v1.0-input-v4',order:field.map(h=>h.n)};
function fixture(){
 const race={track:'Test Track',date:'2026-12-22',number:1,surface:'Dirt',distance:'6F'};
 const bris={...race,race:1,distance_furlongs:6,horses:field.map(h=>({...h,life_starts:3,ratings:{prime_power:Number(h.n)}}))};
 const d={race,field,models:[rr],fts_research:{},prime_power:Object.fromEntries(field.map(h=>[h.name.toLowerCase(),Number(h.n)]))};
 const m=captureCombinedValidation(d,bris,ca);
 assert.equal(m.decision,'RATEABLE');
 const snapshot=historicalSnapshot({dashboards:[{...d,models:[rr,m]}],capturedAt:'2026-12-22T12:00:00Z'});
 return {snapshot,officials:{1:{...race,race:1,verified:true,sourceRef:'chart.pdf',field,finish:['4','5','3','2','1'],win2:12,exactaPay:25,exactaBase:1}}};
}
test('new capture preserves original rankings and distinct version, exacta cost, archive and repeat import',()=>{
 const c=fixture(),before=JSON.stringify(c),r=evaluateCurrentReport([c]),m=r.summary.find(x=>x.id===VALIDATION_MODEL_KEY);
 assert.deepEqual(r.validationEvidence[0].order,['4','5','3','2','1']);
 assert.equal(m.winPct,100);
 assert.deepEqual(['win','exacta12','exacta123','exacta1234'].map(k=>[m.wagers[k].stake,m.wagers[k].returned]),[[2,12],[2,50],[4,50],[6,50]]);
 assert.equal(m.bothTopFour,1);
 assert.deepEqual(evaluateSavedValidation([c,c]).summary,m);
 assert.equal(JSON.stringify(c),before);
 const pending=structuredClone(c);pending.officials={};assert.equal(evaluateCurrentReport([pending]).summary.find(x=>x.id===VALIDATION_MODEL_KEY).wagers.win.stake,0);
 const old=structuredClone(c);old.snapshot.races[0].models=old.snapshot.races[0].models.filter(x=>x.id!==VALIDATION_MODEL_KEY);
 assert.equal(evaluateCurrentReport([old]).validationEvidence.length,0);
 assert.equal(evaluateSavedValidation([old]).summary.wagers.win.races,0);
});
test('unknown version and tampered surface cannot settle as the new model',()=>{
 const c=fixture(),r=c.snapshot.races[0],m=r.models.find(x=>x.id===VALIDATION_MODEL_KEY);
 m.model_id='old';assert.equal(historicalValidationModel(r).decision,'PASS');m.model_id='CA2-COMBINED-VALIDATION-v2-shadow';r.race.surface='Turf';assert.equal(historicalValidationModel(r).decision,'PASS');
});
test('official roster reapplied after off-turf correction restores the MTO but not scratched runners',()=>{
 const race={track:'Test Track',date:'2026-12-22',race:1,surface:'Turf',distance_furlongs:6,horses:field.map(h=>({...h,entry_status:h.n==='5'?'MTO':h.n==='4'?'AE':'REGULAR'}))};
 const slots={BRISNET:{track:race.track,date:race.date,races:{1:race}}};
 const starters=['1','2','4','5'];
 let prep=historicalStarterSelection(slots,'BRISNET',1,starters);
 prep=correctRaceConditions(prep,'BRISNET',1,{surface:'Dirt',furlongs:6});
 assert.equal(prep.BRISNET.races[1].horses.filter(activeRunner).some(h=>h.n==='5'),false);
 prep=historicalStarterSelection(prep,'BRISNET',1,starters);
 assert.deepEqual(prep.BRISNET.races[1].horses.filter(activeRunner).map(h=>h.n),starters);
 assert.equal(prep.BRISNET.races[1].surface,'Dirt');
});
