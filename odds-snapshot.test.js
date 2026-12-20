import test from 'node:test';import assert from 'node:assert/strict';import{applyOddsSnapshot}from './odds-snapshot.js';
const race={track:'Belmont Park',date:'2026-10-08',race:1,horses:[{n:'1',name:'Hedge Book',ml:'3/1',odds:'—'}]};
const snapshot={schemaVersion:1,track:'belmont',date:race.date,race:1,fetchedAt:'2026-10-08T16:28:00Z',sourceUrl:'https://www.nyra.com/belmont/racing/entries/',upstreamAgeSeconds:224,runners:[{program:'1',name:'Hedge Book',odds:'9/2'}]},now=Date.parse(snapshot.fetchedAt);
test('snapshot replacement preserves ML and records source age without betting eligibility',()=>{const a=applyOddsSnapshot(race,snapshot,now);assert.equal(a.horses[0].odds,'9/2');assert.equal(a.horses[0].ml,'3/1');assert.equal(a.horses[0].pre_race_evidence.upstreamAgeSeconds,224);assert.equal(a.horses[0].pre_race_evidence.bettingEligible,false);const b=applyOddsSnapshot(a,{...snapshot,runners:[{...snapshot.runners[0],odds:'5/1'}]},now);assert.equal(b.horses[0].odds,'5/1');assert.equal(a.horses[0].odds,'9/2');});
test('identity, stale timestamp, partial field and bad prices reject atomically',()=>{for(const patch of [{race:2},{fetchedAt:'2020-01-01T00:00:00Z'},{runners:[]},{runners:[{program:'1',name:'Wrong horse',odds:'3/1'}]},{runners:[{program:'1',name:'Hedge Book',odds:'3/0'}]}])assert.throws(()=>applyOddsSnapshot(race,{...snapshot,...patch},now));assert.equal(race.horses[0].odds,'—');});

test('recognized country suffix matches while genuine different name rejects',()=>{const r={...race,horses:[{n:'1',name:'Majority Interest',odds:'—'}]},s={...snapshot,runners:[{program:'1',name:'Majority Interest (Gb)',odds:'4/1'}]};assert.equal(applyOddsSnapshot(r,s,now).horses[0].odds,'4/1');assert.throws(()=>applyOddsSnapshot(r,{...s,runners:[{program:'1',name:'Majority Interest Other',odds:'4/1'}]},now));});
test('scratch rows update atomically without erasing PP or allowing reactivation',()=>{const s={...snapshot,runners:[{program:'1',name:'Hedge Book',odds:'SCR'}]},r=applyOddsSnapshot(race,s,now);assert.equal(r.horses[0].odds,'SCR');assert.equal(r.horses[0].ml,'3/1');assert.throws(()=>applyOddsSnapshot(r,snapshot,now));});

test('NYRA snapshot rejects non-NYRA tracks rather than falling back to Belmont',()=>{assert.throws(()=>applyOddsSnapshot({...race,track:'Churchill Downs'},snapshot,now),/No NYRA odds adapter/);assert.throws(()=>applyOddsSnapshot({...race,track:'Keeneland'},snapshot,now),/No NYRA odds adapter/);});
test('name-only odds and scratches match by unique name without copying snapshot programs',()=>{
 const r={...race,horses:[{n:'',name:'First Horse',odds:'—'},{n:'',name:'Hedge Book',odds:'—'}]},before=structuredClone(r);
 const s={...snapshot,runners:[{program:'7',name:'Hedge Book',odds:'SCR'},{program:'3',name:'First Horse',odds:'5/1'}]};
 const out=applyOddsSnapshot(r,s,now);assert.deepEqual(out.horses.map(h=>[h.n,h.name,h.odds]),[['','First Horse','5/1'],['','Hedge Book','SCR']]);assert.deepEqual(r,before);
 for(const runners of [[s.runners[0],s.runners[0]],[{...s.runners[0],program:'3'},s.runners[1]],[{...s.runners[0],name:'Unknown'},s.runners[1]]])assert.throws(()=>applyOddsSnapshot(r,{...s,runners},now));
 const numbered={...race,horses:[{n:'8',name:'Hedge Book',odds:'—'}]};assert.throws(()=>applyOddsSnapshot(numbered,snapshot,now),/identity/);
});


test('explicit source scratches excluded from PP and omitted already scratched runners reconcile safely',()=>{
 const r={...race,horses:[...race.horses,{n:'2',name:'Previous Scratch',odds:'SCR'}],predeclared_scratches:[{program:'3',name:'Printed Scratch'}]};
 const s={...snapshot,runners:[...snapshot.runners,{program:'3',name:'Printed Scratch',odds:'SCR'}]};
 const out=applyOddsSnapshot(r,s,now,{preserveScratches:true});
 assert.equal(out.horses[0].odds,'9/2');assert.equal(out.horses[1].odds,'SCR');assert.equal(out.horses.length,2);assert.deepEqual(out.predeclared_scratches,r.predeclared_scratches);
 for(const runners of [[{...s.runners[0],name:'Wrong'},s.runners[1]],[s.runners[0],{...s.runners[1],odds:'5/1'}],[s.runners[0],{...s.runners[1],name:'Unknown Scratch'}],[s.runners[1]]])assert.throws(()=>applyOddsSnapshot(r,{...s,runners},now,{preserveScratches:true}));
 assert.throws(()=>applyOddsSnapshot({...r,horses:r.horses.map(h=>({...h,odds:'—'}))},s,now,{preserveScratches:true}),/Incomplete field/);
 assert.equal(r.horses[0].odds,'—');
});
