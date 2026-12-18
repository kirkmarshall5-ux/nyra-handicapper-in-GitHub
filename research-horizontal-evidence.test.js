import test from 'node:test';
import assert from 'node:assert/strict';
import {indexHorizontalEvidence} from './research-horizontal-evidence.js';
const r={track:'Belmont',date:'2026-12-10',type:'pick3',startRace:2,endRace:4,winners:['1','1','3'],payout:120,base:.5,verified:true,sourceRef:'chart.pdf'};
test('horizontal pool duplicate and conflict handling',()=>{
 const a=indexHorizontalEvidence([r,{...r,sourceRef:'copy.pdf'}]);assert.equal(a.available,1);assert.equal(a.records().length,1);
 const b=indexHorizontalEvidence([r,{...r,payout:121}]);assert.equal(b.conflicting,1);assert.equal(b.get(r),null);assert.equal(b.records().length,0);
});
test('reject invalid pool sequences and denominations',()=>{
 for(const x of [{endRace:5},{winners:['1','2']},{base:0},{verified:false},{nonstandard:true}])assert.throws(()=>indexHorizontalEvidence([{...r,...x}]));
});
