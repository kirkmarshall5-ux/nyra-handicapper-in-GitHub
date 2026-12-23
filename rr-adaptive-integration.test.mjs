import test from 'node:test';
import assert from 'node:assert/strict';
import {printableRace,picksPdf} from './print-picks.js';
import {historicalSnapshot,importHistoricalSnapshot} from './historical-results.js';
const field=[{n:'1',name:'One'},{n:'2',name:'Two'}];
const rankings=field.map((h,i)=>({...h,rank:i+1,score:1-i}));
const rr={id:'brisResearch',model_id:'RR',available:true,complete:true,decision:'RATEABLE',rankings};
const adaptive={...rr,id:'brisAdaptive',model_id:'BRISNET-RR-ADAPTIVE-BASELINE-v1',adaptive:{configuration:'tapeta:route',applied:'RR_BASELINE',adjustment:null}};
const d={race:{track:'Belmont Park',date:'2026-12-07',number:1,surface:'Synth',distance:'1m'},field,models:[rr,adaptive,{...rr,id:'brisTapeta'},{...rr,id:'brisTapetaNative'},{...rr,id:'brisContender'}],morning_line:{id:'morningLine',rankings},shortlist:field,prime_power:{one:'100 (1)',two:'90 (2)'}};
test('print uses current models, not retired Adaptive or synthetic columns',()=>{
 const p=printableRace(d,{race:1,surface:'Synth',distance_furlongs:8,horses:[]});
 assert.deepEqual(p.columns.map(c=>c.id),['primePower','ca2','combinedValidation','brisResearch','brisContender','morningLine']);
 assert.equal(p.rows[0].ranks.brisResearch,1);assert.equal(p.rows[0].ranks.brisAdaptive,undefined);
 const pdf=new TextDecoder().decode(picksPdf({track:d.race.track,date:d.race.date,generatedAt:'2026-12-07T16:00:00Z',races:[p]}));
 assert.doesNotMatch(pdf,/\(Adaptive\)/);assert.match(pdf,/Combo/);
});
test('freeze JSON round trip preserves Adaptive and RR and legacy snapshots',()=>{
 const frozen={schema:'nyra-local-research-freeze-v1',captured_at_utc:'2026-12-07T16:00:00Z',races:[{dashboard:d}]};
 const restored=importHistoricalSnapshot(JSON.parse(JSON.stringify(frozen)));
 assert.deepEqual(restored.races[0].models.find(m=>m.id==='brisAdaptive'),adaptive);
 assert.deepEqual(restored.races[0].models.find(m=>m.id==='brisResearch'),rr);
 const old=historicalSnapshot({dashboards:[{...d,models:d.models.filter(m=>m.id!=='brisAdaptive')}]});
 assert.deepEqual(importHistoricalSnapshot(JSON.parse(JSON.stringify(old))),old);
 assert.equal(old.races[0].models.some(m=>m.id==='brisAdaptive'),false);
});
