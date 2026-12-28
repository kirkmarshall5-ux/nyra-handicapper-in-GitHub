import test from 'node:test';
import assert from 'node:assert/strict';
import {indexExoticEvidence} from './research-exotic-evidence.js';
const r={track:'Belmont',date:'2026-12-10',race:1,type:'trifecta',finish:['1','2','3'],payout:100,base:.5,verified:true,sourceRef:'chart.pdf'};
test('duplicate evidence is counted once; conflicts are quarantined',()=>{
 const a=indexExoticEvidence([r,{...r,sourceRef:'copy.pdf'}]);assert.equal(a.available,1);assert.equal(a.get(r).payout,100);
 const b=indexExoticEvidence([r,{...r,payout:120}]);assert.equal(b.available,0);assert.equal(b.conflicting,1);assert.equal(b.get(r),null);
});
test('unverified or incomplete evidence rejected',()=>{
 for(const x of [{verified:false},{base:0},{finish:['1','1','3']},{sourceRef:''}])assert.throws(()=>indexExoticEvidence([{...r,...x}]));
});
