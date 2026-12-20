import test from 'node:test';
import assert from 'node:assert/strict';
import {settleHorizontal} from './research-horizontal-exotics.js';
const leg=(race,ranks=[1,2],winner='7')=>({race,track:'Belmont',date:'2026-12-10',verified:true,rankings:['7','4','2'],ranks,winner});
const run=legs=>settleHorizontal({legs,base:.5,payout:120,payoutBase:1});
test('horizontal pools from double to pick six',()=>{
 for(let n=2;n<=6;n++){const result=run(Array.from({length:n},(_,i)=>leg(i+1)));assert.equal(result.tickets,2**n);assert.equal(result.stake,2**n*.5);assert.equal(result.returned,60);assert.equal(result.hit,true);}
});
test('pick four mixed selections and losing leg',()=>{
 const legs=[leg(1,[1]),leg(2,[1,2]),leg(3,[1,2,3]),leg(4,[1,2])];
 assert.deepEqual(run(legs),{tickets:12,stake:6,returned:60,net:54,hit:true});
 assert.deepEqual(run([...legs.slice(0,3),leg(4,[1,2],'2')]),{tickets:12,stake:6,returned:0,net:-6,hit:false});
});
test('reject missing ranks, nonstandard, gaps and cross-card legs',()=>{
 for(const bad of [leg(3),{...leg(2),track:'Other'},{...leg(2),verified:false},{...leg(2),nonstandard:true},leg(2,[4])])assert.throws(()=>run([leg(1),bad]));
 assert.equal(run([leg(1,[1,1]),leg(2,[1])]).tickets,1);
 assert.throws(()=>settleHorizontal({legs:[leg(1),leg(2)],base:.5,payoutBase:1}));
});
