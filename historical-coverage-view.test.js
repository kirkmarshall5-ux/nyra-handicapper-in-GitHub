import test from 'node:test';
import assert from 'node:assert/strict';
import {historicalCoverageView} from './historical-coverage-view.js';
const date='2026-12-01';
const record=(track,nums,officials={},extra={})=>({snapshot:{track,date,races:nums.map(number=>({race:{number}})),sources:[{name:'stored-pp.pdf'}]},officials,...extra});
const chart=(track,nums,readable=[],pending=[],file='official.pdf')=>({file,parsed:{identities:nums.map(race=>({track,date,race})),races:readable.map(race=>({race,verified:true})),pending}});
test('normalizes dropdown labels and filters records and charts by the same exact venue identity',()=>{
 const records=[record('Los Alamitos TB',[1],{1:{verified:true}}),record('Los Alamitos Race Course',[2]),record('Belmont Park',[1]),record('Belmont at the Big A',[1])];
 const charts=[chart('LOS ALAMITOS RACE / COURSE',[1,2],[1,2]),chart('BELMONT ? PARK',[1],[1]),chart('BELMONT AT THE BIG A',[1],[1])];
 const before=JSON.stringify([records,charts]);
 const v=historicalCoverageView(records,charts,{selectedTrack:'Los Alamitos Race Course'});
 assert.deepEqual(v.trackOptions.map(o=>o.label),['Belmont at the Big A','Belmont Park','Los Alamitos Race Course']);
 assert.equal(v.storedDays.length,1);assert.equal(v.uniqueRaces,2);assert.equal(v.evidenceRecords,2);assert.equal(v.pendingRaces,1);
 assert.equal(v.resultsNeedingAttention[0].entries[0].action,'Retained official result; reconciliation needed');
 assert.equal(JSON.stringify([records,charts]),before);
});
test('partial cards with retained parser problems are review items, not missing PP requests',()=>{
 const records=[record('Aqueduct',[1,2],{1:{verified:true,sourceRef:'aq-existing.pdf'}})];
 const charts=[chart('AQUEDU < CT',[1,2,3,4],[1,4],[{race:2,reason:'Unreadable disqualification notice'},{race:3,reason:'Ambiguous coupled starter'}])];
 const v=historicalCoverageView(records,charts,{nonRunKeys:new Set([JSON.stringify(['AQUEDUCT',date,4])])});
 assert.equal(v.nonRunCount,1);assert.equal(v.awaitingPP.length,0);assert.equal(v.partialCards.length,1);
 assert.deepEqual(v.partialCards[0].entries.map(e=>e.number),[3]);
 assert.match(v.partialCards[0].entries[0].action,/review before requesting PP/);
 assert.deepEqual(v.partialCards[0].ppFiles,['stored-pp.pdf']);
 assert.match(v.resultsNeedingAttention[0].entries[0].action,/Unreadable disqualification/);
});
test('verified partial race and retained PP are distinguished; chart-only race requests PP only when appropriate',()=>{
 const records=[record('Aqueduct',[1,2],{1:{verified:true,sourceRef:'aq-existing.pdf'}},{pendingInputs:[{card:{track:'Aqueduct',date,races:{3:{}}}}]})];
 const charts=[chart('AQUEDUCT',[3,4],[3,4]),chart('Del Mar',[1,2],[1],[{race:2,reason:'Nonstandard race'}])];
 const v=historicalCoverageView(records,charts);
 assert.deepEqual(v.partialCards[0].entries.map(e=>e.action),['Retained PP and official chart; reconstruct race snapshot','Card already stored; race snapshot absent — check original PP and reconciliation']);
 assert.deepEqual(v.awaitingPP[0].entries.map(e=>e.action),['Locate matching PP PDF','Retained chart; Nonstandard race; no race snapshot — review before requesting PP']);
 assert.match(v.resultsNeedingAttention[0].entries[0].action,/does not cover this race/);
});
test('recorded chart source reference avoids definitive missing-file label even without retained chart',()=>{
 const v=historicalCoverageView([record('Aqueduct',[1,2],{1:{verified:true,sourceRef:'aq-existing.pdf'}})],[]);
 assert.match(v.resultsNeedingAttention[0].entries[0].action,/Chart filename recorded/);
 assert.deepEqual(v.resultsNeedingAttention[0].entries[0].files,[]);
 assert.deepEqual(v.resultsNeedingAttention[0].entries[0].recordedChartFiles,['aq-existing.pdf']);
});
test('confirmed cancelled chart-only race is not a PP request and distinct venues never conflate',()=>{
 const v=historicalCoverageView([record('Belmont Park',[1])],[chart('BELMONT AT THE BIG A',[1,2],[1,2])],{nonRunKeys:new Set([JSON.stringify(['Belmont at the Big A',date,1])])});
 assert.equal(v.awaitingPP.length,1);assert.deepEqual(v.awaitingPP[0].entries.map(e=>e.number),[2]);
 assert.equal(v.nonRunCount,1);assert.equal(v.partialCards.length,0);
});
