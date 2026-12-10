import test from 'node:test';
import assert from 'node:assert/strict';
import {selectHistoricalSample} from './historical-common-sample.js';
const m=(model,modelVersion='v1')=>({model,modelVersion});
const row=(model,race,included=true,modelVersion='v1')=>({...m(model,modelVersion),track:'Belmont',date:'2026-12-05',race,included,stake:included?4:0,returned:included?8:0});
const rows=[row('RR',1),row('RR',2),row('RR',3,false),row('ML',1),row('ML',2),row('ML',3),row('ML',4),row('DRF',2),row('DRF',3),row('RR',4,true,'v2')];
test('default pairwise comparison uses identical eligible races',()=>{
 const s=selectHistoricalSample(rows,[m('RR'),m('ML')]);
 assert.deepEqual(s.models.map(x=>[x.races,x.stake,x.returned]),[[2,8,16],[2,8,16]]);
 assert.equal(s.commonRaceKeys.length,2);
});
test('all eligible mode retains unequal coverage',()=>{
 const s=selectHistoricalSample(rows,[m('RR'),m('ML')],'ALL');
 assert.deepEqual(s.models.map(x=>x.races),[2,4]);
 assert.equal(s.models[0].excluded.length,2);
});
test('three-way intersection excludes PASS and unavailable',()=>{
 const s=selectHistoricalSample(rows,[m('RR'),m('ML'),m('DRF')]);
 assert.deepEqual(s.models.map(x=>x.races),[1,1,1]);assert.equal(s.commonRaceKeys[0][2],2);
});
test('explicit versions remain separate and empty intersection is valid',()=>{
 const s=selectHistoricalSample(rows,[m('RR'),m('RR','v2')]);
 assert.equal(s.commonRaceKeys.length,0);assert.ok(s.models.every(x=>x.stake===0));
});
test('duplicate settlement and ambiguous model version rejected',()=>{
 assert.throws(()=>selectHistoricalSample([...rows,rows[0]],[m('RR')]),/Duplicate/);
 assert.throws(()=>selectHistoricalSample(rows,[{model:'RR'}]),/versions/);
});
