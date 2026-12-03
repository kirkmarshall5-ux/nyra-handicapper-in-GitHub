import test from 'node:test';
import assert from 'node:assert/strict';
import {scratchPP60} from './scripts/scratch-pp60-research.mjs';
import {pp60D15Plan} from './race-day-dashboard.js';
const horses=Array.from({length:8},(_,i)=>({n:String(i+1),name:'Horse '+(i+1)}));
function dashboard(field=horses,rankings=field){
 return {race:{track:'Belmont',date:'2026-11-01',number:1,surface:'Dirt',distance:'6F'},field,models:[{id:'brisResearch',available:true,complete:true,rankings}],prime_power_numeric:Object.fromEntries(horses.map((h,i)=>['horse'+h.n,130-i*5]))};
}
test('unchanged anchor preserves existing strategy',()=>{const d=dashboard();assert.equal(pp60D15Plan(d).total,8);assert.deepEqual(scratchPP60(d,d),pp60D15Plan(d));});
test('promoted weak anchor cannot unlock exacta exposure',()=>{
 const original=dashboard(horses,[horses[0],horses[5],horses[1],horses[2],horses[3],horses[4],horses[6],horses[7]]);
 const current=dashboard(horses.slice(1),original.models[0].rankings.slice(1));
 assert.equal(pp60D15Plan(current).total,8);
 assert.equal(scratchPP60(original,current).total,4);
});
test('qualified promoted anchor preserves exactas',()=>{const original=dashboard(),current=dashboard(horses.slice(1));assert.equal(scratchPP60(original,current).total,8);});
test('missing original or mismatched race fails closed',()=>{const d=dashboard();assert.equal(scratchPP60(null,d).total,4);assert.equal(scratchPP60({...d,race:{...d.race,number:2}},d).total,4);});
test('synthetic and incomplete fields never gain exposure',()=>{const d=dashboard();d.race.surface='Synth';assert.equal(scratchPP60(null,d).total,4);d.models[0].complete=false;assert.equal(scratchPP60(null,d).total,0);});
test('anchor reorder without scratch cannot unlock exactas',()=>{const d=dashboard(),c=dashboard(horses,[horses[1],horses[0],...horses.slice(2)]);assert.equal(scratchPP60(d,c).total,4);});
