import test from 'node:test';
import assert from 'node:assert/strict';
import {historicalComparison} from './historical-comparison.js';
const models=['brisResearch','primePower'].map(model=>({model,modelVersion:'v1'}));
function card(track,date,surface,distance,available=true,official=true){
 const field=[{n:'1',name:'Alpha'},{n:'2',name:'Beta'}];
 const race={track,date,number:1,surface,distance};
 return {snapshot:{schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',track,date,capturedAt:date+'T23:00:00Z',races:[{race,field,models:models.map((m,i)=>({id:m.model,model_id:m.modelVersion,available:i===0||available,decision:'RATEABLE',rankings:i===0||available?field:[]}))}]},officials:official?{1:{track,date,race:1,surface,distance,field,finish:['1','2'],win2:8,place2:{1:4,2:3},exactaPay:12,exactaBase:1,verified:true,sourceRef:'fixture.pdf'}}:{}};
}
const cards=[card('Belmont','2026-11-01','Dirt','6F'),card('Belmont','2026-11-02','Turf','1M',false),card('Turfway Park','2026-11-03','Synthetic','8F'),card('Belmont','2026-11-04','Dirt','6F',true,false)];
test('common default and all eligible samples preserve independent coverage',()=>{
 const a=historicalComparison(cards,models),b=historicalComparison(cards,models,{mode:'ALL'});
 assert.equal(a.mode,'COMMON');assert.equal(a.matchingRaces,4);assert.equal(a.unsettledRaces,1);
 assert.deepEqual(a.models.map(m=>m.races),[2,2]);assert.deepEqual(b.models.map(m=>m.races),[3,2]);assert.equal(a.equalSpend,true);assert.equal(b.equalSpend,false);
});
test('track surface distance and inclusive dates filter before comparison',()=>{
 for(const [filters,count] of [[{track:'Belmont'},3],[{surface:'Synthetic'},1],[{distance:'1M'},2],[{from:'2026-11-02',to:'2026-11-03'},2],[{track:'Belmont',surface:'Dirt',distance:'6F',from:'2026-11-01',to:'2026-11-01'},1]]){
 assert.equal(historicalComparison(cards,models,filters).matchingRaces,count);
 }
 const empty=historicalComparison(cards,models,{track:'Unknown'});assert.equal(empty.matchingRaces,0);assert.ok(empty.models.every(m=>m.roi===null));
});
test('filter and strategy changes do not mutate original evidence',()=>{
 const before=structuredClone(cards);
 for(const strategy of ['WIN_EXACTA','WIN_PLACE_EXACTA','WIN_PLACE'])historicalComparison(cards,models,{strategy});
 assert.deepEqual(cards,before);
});

test('every filtered race is accounted for in each selected model',()=>{
 for(const mode of ['COMMON','ALL']){
 const s=historicalComparison(cards,models,{mode});
 for(const m of s.models)assert.equal(m.races+m.excluded.length,s.matchingRaces);
 assert.ok(s.models.every(m=>m.excluded.some(e=>e.race[1]==='2026-11-04')));
 }
});
