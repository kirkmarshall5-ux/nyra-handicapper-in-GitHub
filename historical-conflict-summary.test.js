import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeHistoricalConflicts} from './historical-conflict-summary.js';
test('repeated notices count once per race and category',()=>{
 const input=[{race:'a',type:'MODEL_RANKINGS',model:'RR',version:'1'},{race:'a',type:'MODEL_RANKINGS',model:'RR',version:'1'},{race:'a',type:'OFFICIAL_RESULT'},{race:'b',type:'OFFICIAL_RESULT'}];
 const original=structuredClone(input),s=summarizeHistoricalConflicts(input);
 assert.equal(s.notices,4);assert.equal(s.uniqueRaces,2);
 assert.deepEqual(s.byType,[{type:'MODEL_RANKINGS',races:1},{type:'OFFICIAL_RESULT',races:2}]);
 assert.equal(s.races[0].details[0].occurrences,2);
 assert.deepEqual(input,original);
});
test('empty inventory and separate model versions',()=>{
 assert.deepEqual(summarizeHistoricalConflicts([]),{notices:0,uniqueRaces:0,byType:[],races:[]});
 const s=summarizeHistoricalConflicts(['1','2'].map(version=>({race:'a',type:'MODEL_RANKINGS',model:'RR',version})));
 assert.equal(s.uniqueRaces,1);assert.equal(s.races[0].details.length,2);
});
