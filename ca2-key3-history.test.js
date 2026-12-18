import test from 'node:test';
import assert from 'node:assert/strict';
import {attachKey3Evidence,evaluateKey3Card} from './ca2-key3-history.js';
const field=['1','2','3','4'].map(n=>({n,name:'Horse '+n}));
const race={track:'Aqueduct',date:'2026-12-17',number:1,surface:'Synth',distance:'1 1/16 M'};
const base={race,field,models:[],fts_research:{}};
const bris={track:race.track,date:race.date,race:1,surface:race.surface,dist:'8.5 F',activeField:field};
const ranked={decision:'RATEABLE',order:['1','2','3','4']};
const official={verified:true,sourceRef:'synthetic test chart',track:race.track,date:race.date,race:1,surface:race.surface,distance:'8.5 F',field,finish:['1','3','2','4'],exactaPay:25,exactaBase:1};
const evaluate=(r,o=official)=>evaluateKey3Card({races:[r]},{1:o});
test('real verifier settles equivalent distance and full exacta payout',()=>{
 const r=attachKey3Evidence(base,bris,ranked);
 const x=evaluate(r);
 assert.equal(x.pending.length,0);
 assert.equal(x.summary.stake,6);
 assert.equal(x.summary.returned,50);
 assert.equal(x.summary.hits,1);
});
test('real verifier rejects changed distance and unverified results',()=>{
 const r=attachKey3Evidence(base,bris,ranked);
 for(const o of [{...official,distance:'8 F'},{...official,verified:false},{...official,finish:['1','3','2','2']}]) {
  const x=evaluate(r,o);assert.equal(x.pending.length,1);assert.equal(x.summary.stake,0);
 }
});
test('frozen field identity mismatch is pending',()=>{
 const r=attachKey3Evidence(base,bris,ranked);
 const x=evaluate({...r,field:field.map(h=>h.n==='4'?{...h,name:'Replacement'}:h)});
 assert.equal(x.pending.length,1);assert.equal(x.summary.stake,0);
});
test('first-time starter is excluded',()=>{
 const r=attachKey3Evidence({...base,fts_research:{horse4:{}}},bris,ranked);
 const x=evaluate(r);assert.equal(x.summary.excluded,1);assert.equal(x.summary.stake,0);
});
