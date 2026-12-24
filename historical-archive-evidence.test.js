import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeEvidence,settleEvidence,exportEvidence,restoreEvidence,distanceIdentity} from './historical-archive-evidence.js';
const card=(id='brisResearch',version='v1')=>({snapshot:{schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',track:'Belmont',date:'2026-11-01',capturedAt:'2026-11-02T00:00:00Z',races:[{race:{track:'Belmont',date:'2026-11-01',number:1,surface:'Dirt',distance:'6F'},field:[{n:'1',name:'Alpha'},{n:'2',name:'Beta'}],models:[{id,model_id:version,available:true,rankings:[{n:'1',name:'Alpha'},{n:'2',name:'Beta'}]}]}]},officials:{1:{finish:['1','2'],win2:8}}});
test('identical reimport is idempotent',()=>{const a=card();const x=mergeEvidence([a],[a]);assert.equal(x.records.length,1);assert.equal(x.uniqueRaces,1);assert.equal(x.conflicts.length,0);});
test('complementary providers in either order',()=>{const a=card(),b=card('drfV44c');for(const [x,y] of [[a,b],[b,a]]){const z=mergeEvidence([x],[y]);assert.equal(z.records.length,2);assert.equal(z.uniqueRaces,1);assert.equal(z.uniqueModelVersions,2);assert.deepEqual(z.conflicts,[]);}});
test('versions retained independently',()=>{const z=mergeEvidence([card()],[card('brisResearch','v2')]);assert.equal(z.uniqueModelVersions,2);assert.equal(z.conflicts.length,0);});
test('same version ranking conflict preserves originals',()=>{const a=card(),b=card();b.snapshot.races[0].models[0].rankings.reverse();const z=mergeEvidence([a],[b]);assert.equal(z.records.length,2);assert.equal(z.conflicts[0].type,'MODEL_RANKINGS');assert.deepEqual(z.records[0],a);});
test('verified official disagreement flagged',()=>{const a=verified(),b=verified();b.officials[1].win2=12;assert.equal(mergeEvidence([a],[b]).conflicts[0].type,'OFFICIAL_RESULT');});
test('field conflict flagged',()=>{const a=card(),b=card();b.snapshot.races[0].race.surface='Turf';assert.equal(mergeEvidence([a],[b]).conflicts[0].type,'FIELD_OR_CONDITIONS');});
test('unavailable placeholder cannot replace rankings',()=>{const a=card(),b=card();b.snapshot.races[0].models[0].available=false;b.snapshot.races[0].models[0].rankings=[];const z=mergeEvidence([a],[b]);assert.equal(z.uniqueModelVersions,1);assert.deepEqual(z.conflicts,[]);assert.deepEqual(z.records[0],a);});
test('JSON round trip preserves evidence',()=>{const z=mergeEvidence([card()],[card('drfV44c')]);assert.deepEqual(mergeEvidence([],JSON.parse(JSON.stringify(z.records))),z);});
test('invalid import leaves inputs unchanged',()=>{const a=card(),before=structuredClone(a);assert.throws(()=>mergeEvidence([a],[{}]));assert.deepEqual(a,before);});

const verified=(id='brisResearch',version='v1')=>{
 const c=card(id,version),race=c.snapshot.races[0];
 race.models[0].decision='RATEABLE';
 c.officials[1]={track:'Belmont',date:'2026-11-01',race:1,field:structuredClone(race.field),surface:'Dirt',distance:'6F',finish:['1','2'],win2:8,exactaPay:12,exactaBase:1,verified:true,sourceRef:'fixture.pdf'};
 return c;
};
test('duplicate imports preserve exact stake return and win rate',()=>{
 const a=verified(),b=structuredClone(a);b.snapshot.capturedAt='2026-11-03T00:00:00Z';
 const x=settleEvidence([a]),y=settleEvidence([a],[a,b,b]);
 assert.equal(x.rows.length,1);assert.equal(y.rows.length,1);assert.deepEqual(x.rows,y.rows);
 assert.equal(y.rows[0].included,true);assert.equal(y.rows[0].stake,4);assert.equal(y.rows[0].returned,20);assert.equal(y.rows[0].firstChoiceWinner,true);
});
test('complementary providers and versions settle once each',()=>{
 const a=verified(),b=verified('drfV44c'),c=verified('brisResearch','v2');
 const z=settleEvidence([a,b],[c,a,b]);assert.equal(z.rows.length,3);assert.equal(z.uniqueRaces,1);assert.ok(z.rows.every(x=>x.included));
});
test('disputed official results quarantine whole race without loss',()=>{
 const a=verified(),b=verified();b.officials[1].win2=10;
 const z=settleEvidence([a],[b]);assert.equal(z.quarantinedRaces,1);assert.equal(z.rows.length,0);assert.equal(z.records.length,2);
});
test('missing verified result cannot settle',()=>{
 const a=verified();a.officials={};const z=settleEvidence([a]);assert.equal(z.rows.length,0);assert.equal(z.issues.length,1);
});
test('complementary record supplies missing chart',()=>{
 const a=verified(),b=verified('drfV44c');a.officials={};
 const z=settleEvidence([a],[b]);assert.equal(z.rows.length,2);assert.ok(z.rows.every(x=>x.included));
});

test('full archive export and restore preserves versions and conflicts',()=>{
 const a=verified(),b=verified('drfV44c'),c=verified('brisResearch','v2'),d=verified();d.officials[1].win2=10;
 const original=mergeEvidence([],[a,b,c,d]);
 const backup=JSON.parse(JSON.stringify(exportEvidence(original.records)));
 assert.deepEqual(restoreEvidence([],backup),original);
 assert.deepEqual(restoreEvidence(original.records,backup),original);
});
test('invalid backup cannot mutate existing records',()=>{
 const a=verified(),before=structuredClone(a);
 assert.throws(()=>restoreEvidence([a],{schema:'wrong',records:[]}));
 assert.deepEqual(a,before);
});

for(const count of [250,500,1000])test('archive capacity and backup round trip: '+count+' cards',()=>{
 const cards=Array.from({length:count},(_,i)=>{
  const c=verified(),date=new Date(Date.UTC(2020,0,1+i)).toISOString().slice(0,10);
  c.snapshot.date=date;c.snapshot.capturedAt=date+'T23:00:00Z';
  const base=c.snapshot.races[0],official=c.officials[1];
  c.snapshot.races=Array.from({length:9},(_,j)=>({...structuredClone(base),race:{...base.race,date,number:j+1}}));
  c.officials=Object.fromEntries(c.snapshot.races.map(r=>[r.race.number,{...structuredClone(official),date,race:r.race.number}]));
  return c;
 });
 const merged=mergeEvidence([],cards);
 assert.equal(merged.records.length,count);assert.equal(merged.uniqueRaces,count*9);
 const restored=restoreEvidence([],JSON.parse(JSON.stringify(exportEvidence(merged.records))));
 assert.deepEqual(restored,merged);
 const settled=settleEvidence(restored.records,cards);
 assert.equal(settled.rows.length,count*9);assert.equal(settled.conflicts.length,0);
 assert.ok(settled.rows.every(r=>r.included));
 assert.equal(settled.rows.reduce((s,r)=>s+r.stake,0),count*9*4);
 assert.equal(settled.rows.reduce((s,r)=>s+r.returned,0),count*9*20);
});

test('legacy archive migration preserves records and settlement without mutating source',()=>{
 const legacy=[verified(),verified('drfV44c')],before=structuredClone(legacy);
 const migrated=restoreEvidence([],exportEvidence(legacy));
 assert.deepEqual(migrated.records,legacy);
 assert.deepEqual(legacy,before);
 assert.deepEqual(settleEvidence(migrated.records).rows,settleEvidence(legacy).rows);
 assert.deepEqual(restoreEvidence(migrated.records,exportEvidence(legacy)),migrated);
});
test('legacy archive with invalid record fails without partial mutation',()=>{
 const legacy=[verified(),{}],before=structuredClone(legacy);
 assert.throws(()=>exportEvidence(legacy));
 assert.deepEqual(legacy,before);
});

test('equivalent provider distance notation merges and settles without modifying originals',()=>{
 for(const [a,b] of [['1M','8F'],['1 1/16M','8.5F'],['1 1/8M','9F'],['5 1/2F','5.5F'],['6 1/2F','6.5F'],['7 1/2F','7.5F'],['1 1/2M','12F'],['2M','16F']]){
  assert.equal(distanceIdentity(a),distanceIdentity(b));
  const x=verified(),y=verified('drfV44c');
  x.snapshot.races[0].race.distance=a;x.officials[1].distance=a;
  y.snapshot.races[0].race.distance=b;y.officials[1].distance=b;
  for(const records of [[x,y],[y,x]]){
   const z=settleEvidence(records);assert.equal(z.conflicts.length,0);assert.equal(z.rows.length,2);assert.ok(z.rows.every(r=>r.included));assert.deepEqual(z.records,records);
  }
  x.officials={};assert.equal(settleEvidence([x,y]).rows.filter(r=>r.included).length,2);
 }
});
test('genuine distance differences remain quarantined',()=>{
 const x=verified(),y=verified('drfV44c');x.snapshot.races[0].race.distance='1M';y.snapshot.races[0].race.distance='8.5F';
 assert.equal(settleEvidence([x,y]).quarantinedRaces,1);
 assert.notEqual(distanceIdentity('1 1/16M'),distanceIdentity('1 1/8M'));
 assert.notEqual(distanceIdentity('unknown'),distanceIdentity('8F'));
});

test('verified timing enriches legacy evidence in either import order without changing settlement',()=>{
 const a=verified(),b=structuredClone(a);
 b.officials[1].actualPostTime={verified:true,utc:'2026-11-01T18:00:00.000Z',sourceRef:'fixture.pdf'};
 for(const records of [[a,b],[b,a]]){
  const z=settleEvidence(records);
  assert.equal(z.conflicts.length,0);assert.equal(z.rows.length,1);
  assert.equal(z.rows[0].returned,20);assert.equal(z.rows[0].actualPostTime.utc,b.officials[1].actualPostTime.utc);
 }
 assert.equal(a.officials[1].actualPostTime,undefined);
});
test('contradictory verified actual times quarantine rather than overwrite',()=>{
 const a=verified(),b=structuredClone(a);
 a.officials[1].actualPostTime={verified:true,utc:'2026-11-01T18:00:00Z'};
 b.officials[1].actualPostTime={verified:true,utc:'2026-11-01T19:00:00Z'};
 const z=settleEvidence([a,b]);assert.equal(z.quarantinedRaces,1);assert.equal(z.rows.length,0);assert.equal(z.conflicts[0].type,'ACTUAL_POST_TIME');
});

test('provider-specific mandatory PASS context is independent of import order',()=>{
 const a=verified(),b=verified('drfV44c');
 b.snapshot.races[0].race.unsupported=true;
 for(const records of [[a,b],[b,a]]){
  const z=settleEvidence(records);
  assert.equal(z.conflicts.length,0);
  assert.equal(z.rows.length,2);
  assert.equal(z.rows.find(r=>r.model==='brisResearch').included,true);
  assert.equal(z.rows.find(r=>r.model==='drfV44c').included,false);
 }
});

test('inferred timing survives duplicate imports, reverse order and backup restoration',()=>{
 const a=verified(),b=structuredClone(a);
 b.officials[1].actualPostTime={verified:false,inferred:true,utc:'2026-11-01T18:00:00Z',raw:'1:00',sourceRef:'fixture.pdf',scheduleSourceRef:'schedule.pdf'};
 const baseline=settleEvidence([a]).rows[0];
 for(const records of [[a,b,b],[b,a,a]]){
 const merged=mergeEvidence([],records);
 assert.equal(merged.records.length,2);
 const restored=restoreEvidence([],JSON.parse(JSON.stringify(exportEvidence(merged.records))));
 assert.deepEqual(restored,merged);
 const z=settleEvidence(restored.records,records);
 assert.equal(z.rows.length,1);assert.equal(z.conflicts.length,0);
 assert.deepEqual(z.rows[0].actualPostTime,b.officials[1].actualPostTime);
 assert.deepEqual({...z.rows[0],actualPostTime:null},baseline);
 }
 assert.equal(a.officials[1].actualPostTime,undefined);
});
test('conflicting inferred times downgrade chronology without losing wagers; verified wins',()=>{
 const a=verified(),b=structuredClone(a),c=structuredClone(a);
 a.officials[1].actualPostTime={verified:false,inferred:true,utc:'2026-11-01T18:00:00Z'};
 b.officials[1].actualPostTime={verified:false,inferred:true,utc:'2026-11-01T19:00:00Z'};
 c.officials[1].actualPostTime={verified:true,utc:'2026-11-01T20:00:00Z'};
 for(const records of [[a,b],[b,a]]){
 const z=settleEvidence(records);assert.equal(z.quarantinedRaces,0);assert.equal(z.rows.length,1);assert.equal(z.rows[0].returned,20);assert.equal(z.rows[0].actualPostTime.inferred,false);
 }
 for(const records of [[a,b,c],[c,b,a],[b,c,a]]){
 const z=settleEvidence(records);assert.equal(z.quarantinedRaces,0);assert.equal(z.rows.length,1);assert.equal(z.rows[0].returned,20);assert.deepEqual(z.rows[0].actualPostTime,c.officials[1].actualPostTime);
 }
});

test('unverified payout cannot override verified settlement in either order',()=>{const a=verified(),b=structuredClone(a);b.officials[1].verified=false;b.officials[1].win2=99;for(const [x,y] of [[a,b],[b,a]]){const z=settleEvidence([x],[y]);assert.deepEqual(z.conflicts,[]);assert.deepEqual(z.rows,settleEvidence([a]).rows);}});

function offTurfFixture(){
 const prior=verified();prior.officials={};
 const s=prior.snapshot,r=s.races[0],source={provider:'BRISNET',sha256:'test-pp',parserVersion:'test-parser'};
 s.sources=[source];r.race.surface='Turf';
 const pp={id:'primePower',model_id:'BRISNET-PRIME-POWER-source',decision:'REFERENCE',available:true,rankings:r.field.map((h,i)=>({...h,rank:i+1,score:100-i}))};
 r.models.push(pp);
 const entrant={n:'3',name:'First Timer'};
 prior.pendingInputs=[{card:{track:s.track,date:s.date,source_format:'BRISNET',source_sha256:source.sha256,parser_version:source.parserVersion,races:{1:{horses:[...r.field.map((h,i)=>({...h,ratings:{prime_power:100-i}})),{...entrant,ratings:{prime_power:null},entry_status:'MTO'}]}}}}];
 const revised=structuredClone(prior);delete revised.pendingInputs;const q=revised.snapshot.races[0];q.race.surface='Dirt';q.field=[...q.field,entrant];q.models[0].decision='PASS';q.models[1]={...pp,available:false,reason:'Prime Power missing for active starter(s)',unrated:[entrant]};
 revised.officials[1]={track:s.track,date:s.date,race:1,field:structuredClone(q.field),surface:'Dirt',distance:'6F',finish:['3','1','2'],win2:8,exactaPay:12,exactaBase:1,verified:true,sourceRef:'fixture.pdf'};
 return [prior,revised];
}
test('confirmed admission without printed Prime Power preserves original and supersedes pending field',()=>{
 const [a,b]=offTurfFixture(),result=settleEvidence([a],[b]);
 assert.equal(result.conflicts.length,0);assert.equal(result.records.length,2);assert.deepEqual(result.records[0],a);
 assert.equal(result.uniqueRaces,1);assert.equal(result.rows.some(r=>r.model==='primePower'),false);
 assert.equal(result.rows.some(r=>r.included),false);
 assert.equal(mergeEvidence(result.records,[b]).records.length,2);
});
test('no exception when Prime Power exists, roster is unverified, or another model is lost',()=>{
 for(const mutate of [
  (a,b)=>{a.pendingInputs[0].card.races[1].horses[2].ratings.prime_power=88;},
  (a,b)=>{b.officials[1].verified=false;},
  (a,b)=>{b.snapshot.races[0].models[0].available=false;},
  (a,b)=>{b.snapshot.races[0].models[1].unrated=[];},
  (a,b)=>{b.snapshot.sources[0].sha256='different';},
 ]){const [a,b]=offTurfFixture();mutate(a,b);assert.ok(mergeEvidence([a],[b]).conflicts.some(x=>x.type==='FIELD_OR_CONDITIONS'));}
});

test('transaction-owned merge matches copy-isolated merge; same source fingerprint is not proof of equal PP evidence',()=>{
 const a=card();
 const source={provider:'BRISNET',sha256:'a'.repeat(64),parserVersion:'fixture'};
 a.snapshot.sources=[source];
 a.pendingInputs=[{card:{track:a.snapshot.track,date:a.snapshot.date,source_format:'BRISNET',source_sha256:source.sha256,parser_version:source.parserVersion,races:{1:{horses:[{n:'1',name:'Alpha',ratings:{prime_power:100}}]}}}}];
 const duplicate=structuredClone(a);
 duplicate.pendingInputs[0].card={...Object.fromEntries(Object.entries(duplicate.pendingInputs[0].card).reverse())};
 const different=structuredClone(a);different.pendingInputs[0].card.races[1].horses[0].ratings.prime_power=101;
 const originals=[a,duplicate,different],before=JSON.stringify(originals);
 const isolated=mergeEvidence([],originals),owned=mergeEvidence([],originals,{reuseOwnedRecords:true});
 assert.deepEqual(owned,isolated);
 assert.equal(owned.records.length,2);
 assert.notEqual(owned.records[0].pendingInputs[0],owned.records[1].pendingInputs[0]);
 assert.equal(owned.records[0].snapshot,a.snapshot);
 assert.notEqual(isolated.records[0].snapshot,a.snapshot);
 assert.equal(JSON.stringify(originals),before);
 assert.deepEqual(mergeEvidence(owned.records,[duplicate],{reuseOwnedRecords:true}),owned);
 const bad=structuredClone(a);bad.pendingInputs[0].card.parser_version='bad';
 assert.throws(()=>mergeEvidence(owned.records,[bad],{reuseOwnedRecords:true}),/Invalid pending PP source evidence/);
 assert.equal(JSON.stringify(originals),before);
});
