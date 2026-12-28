import test from 'node:test';
import assert from 'node:assert/strict';
import {createPayoutStore} from './research-payout-storage.js';
import {indexExoticEvidence} from './research-exotic-evidence.js';
import {indexHorizontalEvidence} from './research-horizontal-evidence.js';
const storage=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k),map}};
const v={track:'Belmont Park',date:'2026-12-11',race:1,type:'trifecta',finish:['1','8','5'],base:.5,payout:33.42,verified:true,sourceRef:'chart.pdf'};
const h={track:v.track,date:v.date,type:'double',startRace:1,endRace:2,winners:['1','3'],base:1,payout:52.01,verified:true,sourceRef:'chart.pdf'};
test('reload, exact duplicates and conflicting source evidence',()=>{
 const s=storage(),a=createPayoutStore(s,'vertical',indexExoticEvidence);
 assert.equal(a.append([v]).evidence.available,1);
 assert.equal(a.append([{...v}]).rows.length,1);
 const b=createPayoutStore(s,'vertical',indexExoticEvidence);
 assert.equal(b.read().evidence.available,1);
 const c=b.append([{...v,payout:99}]);assert.equal(c.rows.length,2);assert.equal(c.evidence.conflicting,1);assert.equal(c.evidence.get(v),null);
 assert.equal(createPayoutStore(s,'vertical',indexExoticEvidence).read().evidence.conflicting,1);
});
test('failed imports preserve the previous records; storage kinds stay separate',()=>{
 const s=storage(),a=createPayoutStore(s,'vertical',indexExoticEvidence),b=createPayoutStore(s,'horizontal',indexHorizontalEvidence);
 a.append([v]);b.append([h]);
 assert.throws(()=>a.append([{...v,payout:0}]));
 assert.throws(()=>a.append({rows:[v]}));
 assert.equal(a.read().evidence.available,1);
 s.setItem=()=>{throw Error('QuotaExceededError')};
 assert.throws(()=>a.append([{...v,race:2}]),/Quota/);
 assert.equal(a.read().evidence.available,1);
 a.clear();assert.equal(a.read().evidence.available,0);assert.equal(b.read().evidence.available,1);
});
test('corrupted saved data does not get overwritten by import',()=>{
 const s=storage(),a=createPayoutStore(s,'vertical',indexExoticEvidence);
 s.setItem('nyra-roi-payouts-v1:vertical','broken');
 assert.throws(()=>a.read());assert.throws(()=>a.append([v]));
 assert.equal(s.getItem('nyra-roi-payouts-v1:vertical'),'broken');
});
