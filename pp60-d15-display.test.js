import test from 'node:test';
import assert from 'node:assert/strict';
import {pp60D15Plan} from './race-day-dashboard.js';
import {activeRunner} from './active-field.js';
function fixture(changes={}){
 const horses=[130,120,135,125,124,119,118,117].map((rating,i)=>({n:String(i+1),name:'H'+(i+1),rating,...changes[i+1]}));
 const field=horses.filter(activeRunner);
 return {field,models:[{id:'brisResearch',available:true,complete:true,rankings:field}],race:{surface:'Dirt'},prime_power_numeric:Object.fromEntries(field.map(h=>[h.name.toLowerCase(),h.rating]))};
}
test('inclusive 15 point and rounded 60 percent boundary',()=>{const p=pp60D15Plan(fixture());assert.equal(p.total,8);assert.deepEqual(p.tickets.map(t=>t.label),['Win #1','Place #1','Exacta 1 → 2','Exacta 1 → 3']);});
test('deficit above 15 or rank outside cutoff',()=>{assert.equal(pp60D15Plan(fixture({2:{rating:119.9}})).total,4);assert.equal(pp60D15Plan(fixture({2:{rating:120},6:{rating:121}})).total,4);});
test('scratch changes PP leader and exacta extra',()=>{const p=pp60D15Plan(fixture({3:{odds:'SCR'}}));assert.equal(p.total,8);assert.equal(p.tickets[3].label,'Exacta 1 → 4');});
test('also eligible only included when confirmed',()=>{assert.equal(pp60D15Plan(fixture({3:{entry_status:'AE'}})).tickets[3].label,'Exacta 1 → 4');assert.equal(pp60D15Plan(fixture({3:{entry_status:'AE',included_in_frozen_field:true}})).tickets[3].label,'Exacta 1 → 3');});
test('scratched anchor changes win and place',()=>{const p=pp60D15Plan(fixture({1:{odds:'SCR'}}));assert.equal(p.tickets[0].label,'Win #2');});
test('missing PP retains foundation; incomplete RR and cancelled races stop',()=>{const d=fixture();assert.equal(pp60D15Plan({...d,prime_power_numeric:{}}).total,4);assert.equal(pp60D15Plan({...d,models:[{...d.models[0],complete:false}]}).total,0);assert.equal(pp60D15Plan({...d,race:{surface:'Dirt',cancelled:true}}).total,0);assert.equal(pp60D15Plan({...d,race:{surface:'Unknown'}}).total,4);});

test('synthetic display uses identical qualification and tickets as dirt and turf',()=>{for(const changes of [{},{2:{rating:119.9}},{2:{rating:120},6:{rating:121}},{3:{odds:'SCR'}},{3:{entry_status:'AE'}},{3:{entry_status:'AE',included_in_frozen_field:true}},{1:{odds:'SCR'}}]){const d=fixture(changes);const expected=pp60D15Plan(d);for(const surface of ['Synth','Turf'])assert.deepEqual(pp60D15Plan({...d,race:{surface}}),expected);}});
