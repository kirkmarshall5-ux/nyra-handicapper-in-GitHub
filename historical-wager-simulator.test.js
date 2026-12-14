import test from 'node:test';
import assert from 'node:assert/strict';
import {settleCustomWagers,primePowerHybrid,historicalPP60D15} from './historical-wager-simulator.js';
import {evaluateHistoricalRace} from './historical-results.js';
const field=[{n:'1',name:'Alpha'},{n:'2',name:'Beta'},{n:'3',name:'Gamma'}];
const model={id:'brisResearch',model_id:'v1',available:true,decision:'RATEABLE',rankings:field};
const r={race:{track:'Belmont',date:'2026-11-01',number:1,surface:'Dirt',distance:'6F'},field,models:[model]};
const o={track:'Belmont',date:'2026-11-01',race:1,surface:'Dirt',distance:'6F',field,finish:['1','2','3'],win2:8,place2:{1:4,2:3},exactaPay:12,exactaBase:1,verified:true,sourceRef:'fixture.pdf'};
test('fixed strategies retain identical financial results',()=>{
 for(const [id,c] of [['WIN_EXACTA',{win:2,exacta:1,tickets:[[1,2],[2,1]]}],['WIN_PLACE_EXACTA',{win:2,place:2,exacta:1,tickets:[[1,2],[2,1]]}],['WIN_PLACE',{win:2,place:2}]]){
 const a=evaluateHistoricalRace(r,o,id)[0],b=settleCustomWagers(r,o,model,c);
 for(const k of ['included','stake','returned','net','roi','firstChoiceWinner','exactaHit'])assert.equal(b[k],a[k],id+' '+k);
 }
});
test('one two and five dollar scaling, ordered tickets and duplicates',()=>{
 for(const n of [1,2,5]){
 const x=settleCustomWagers(r,o,model,{win:n,place:n,exacta:n,tickets:[[1,2],[1,3],[1,2]]});
 assert.equal(x.stake,4*n);assert.equal(x.returned,18*n);assert.equal(x.roi,350);assert.equal(x.wagers.length,4);
 }
 const x=settleCustomWagers(r,{...o,exactaBase:2},model,{exacta:5,tickets:[[1,2]]});assert.equal(x.returned,30);
});
test('missing payouts and ranks exclude rather than lose; invalid amounts reject',()=>{
 for(const x of [settleCustomWagers(r,{...o,win2:undefined},model,{win:2}),settleCustomWagers(r,o,model,{exacta:1,tickets:[[1,4]]}),settleCustomWagers(r,o,{...model,available:false},{win:2})]){
 assert.equal(x.included,false);assert.equal(x.stake,0);assert.equal(x.returned,0);
 }
 for(const win of [-1,NaN,0.001,0])assert.throws(()=>settleCustomWagers(r,o,model,{win}));
});

test('hybrid excludes anchor and existing companion, missing PP is unavailable',()=>{
 const pp={...model,id:'primePower',decision:'REFERENCE',rankings:[field[0],field[1],field[2]]};
 const race={...r,models:[model,pp]};
 const c={win:2,exacta:1};
 const hybrid=primePowerHybrid(race,model,c);
 assert.equal(hybrid.available,true);
 assert.deepEqual(hybrid.config.tickets,[[1,2],[1,3]]);
 assert.equal(settleCustomWagers(race,o,model,hybrid.config).returned,20);
 assert.deepEqual(primePowerHybrid(race,model,c,{includeSecond:false}).config.tickets,[[1,2]]);
 assert.equal(primePowerHybrid(r,model,c).available,false);
 assert.equal(primePowerHybrid({...race,models:[model,{...pp,available:false}]},model,c).available,false);
});

test('PP60-D15 requires original anchor evidence and preserves fixed stakes',()=>{
 const pp={...model,id:'primePower',decision:'REFERENCE',rankings:field.map((h,i)=>({...h,score:100-i*5}))};
 const race={...r,models:[model,pp]};
 assert.equal(historicalPP60D15(race,model).available,false);
 const qualified=historicalPP60D15({...race,pp60OriginalAnchorVerified:true},model);
 assert.equal(qualified.available,true);
 assert.deepEqual(qualified.config,{win:2,place:2,exacta:2,tickets:[[1,2],[1,3]]});
 assert.equal(settleCustomWagers(race,o,model,qualified.config).stake,8);
 const weak={...pp,rankings:field.map((h,i)=>({...h,score:[100,80,75][i]}))};
 const fallback=historicalPP60D15({...race,models:[model,weak]},model);
 assert.equal(fallback.available,true);assert.equal(settleCustomWagers(race,o,model,fallback.config).stake,4);
 assert.equal(historicalPP60D15(r,model).available,false);
});

test('custom wagers exclude active FTS even with complete model rankings',()=>{
 for(const config of [{win:5},{place:1},{exacta:2,tickets:[[1,2]]},{win:2,place:2,exacta:1,tickets:[[1,2],[2,1]]}]){
 const x=settleCustomWagers({...r,fts_research:{alpha:{}}},o,model,config);
 assert.equal(x.included,false);assert.equal(x.stake,0);assert.equal(x.returned,0);assert.match(x.reason,/First-time starter/);
 assert.equal(settleCustomWagers({...r,fts_research:{scratchedhorse:{}}},o,model,config).included,true);
 }
});
