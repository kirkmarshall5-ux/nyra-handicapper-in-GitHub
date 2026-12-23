import test from 'node:test';
import assert from 'node:assert/strict';
import {replayCombinedRace,requirePinnedPdfVersion,officialIndex} from './scripts/combined-backfill.mjs';
import {PREMIUM_CALLS_PARSER_ID} from './brisnet-premium-parser.js';
const track='Turfway Park',date='2026-12-18';
const field=['Alpha','Bravo','Charlie','Delta','Echo'].map((name,i)=>({n:String(i+1),name}));
const race={track,date,race:1,surface:'Synth',dist:'6F',distance_furlongs:6,header:'6 Furlongs',ca2_input_revision:'OPERATOR_CALLS_V1',horses:field.map(h=>({...h,ml:'3/1',entry_status:'REGULAR',life_starts:2,ratings:{provider:'BRISNET',lines:[]}}))};
const card={track,date,source_format:'BRISNET_PREMIUM_PLUS',parser_version:PREMIUM_CALLS_PARSER_ID,sourceName:'fixture.pdf',source_sha256:'a'.repeat(64),races:{1:race}};
const official={verified:true,sourceRef:'fixture-chart.pdf',track,date,race:1,surface:'Synth',distance:'6F',distanceFurlongs:6,field,finish:['1','2','3','4','5'],win2:8,exactaPay:12,exactaBase:1};
test('pinned PDF.js required',()=>{assert.doesNotThrow(()=>requirePinnedPdfVersion('4.10.38'));assert.throws(()=>requirePinnedPdfVersion('5.6.205'),/requires PDF.js/);});
test('replay requires matched verified chart and original operator card',()=>{
 for(const bad of [{...official,verified:false},{...official,date:'2026-12-19'},{...official,track:'Other'},{...official,race:2},{...official,field:field.map(h=>({...h,name:'Wrong'}))}])assert.throws(()=>replayCombinedRace(card,1,bad));
 assert.throws(()=>replayCombinedRace({...card,parser_version:'legacy'},1,official),/operator-captured/);
});
test('PASS preserved; only Combined exported and input stays immutable',()=>{
 const before=structuredClone({card,official});const result=replayCombinedRace(card,1,official);
 const models=result.snapshot.races[0].models;
 assert.equal(models.length,1);assert.equal(models[0].id,'ca2CombinedValidation');assert.equal(models[0].decision,'PASS');assert.deepEqual(models[0].rankings,[]);
 assert.deepEqual({card,official},before);assert.deepEqual(result.officials[1],official);
 const differentFinish={...official,finish:[...official.finish].reverse(),win2:99,exactaPay:100};
 assert.deepEqual(replayCombinedRace(card,1,differentFinish).snapshot.races[0].models,models);
});
test('chart conflicts are quarantined; archive remains unchanged',async()=>{
 const out=replayCombinedRace(card,1,official);const other=structuredClone(out);other.officials[1].win2=99;
 const backup={schema:'nyra-historical-archive-evidence-v1',records:[out,other]},before=structuredClone(backup);
 const result=await officialIndex(backup);assert.equal(result.index.size,0);assert.equal(result.blocked.size,1);assert.deepEqual(backup,before);
});
