import test from 'node:test';
import assert from 'node:assert/strict';
import {rankRRAdaptive,adaptiveConfiguration,RR_ADAPTIVE_ID,adaptiveNotice} from './rr-adaptive.js';
import {rankBrisnetResearch} from './brisnet-research.js';
function horse(n,speed,surface,distance){
 return {n:String(n),name:'Horse '+n,life_starts:1,ratings:{provider:'BRISNET',lines:[{date:'2026-11-01',surface,furlongs:distance,speed,e1:85,e2:80,late:90,source:{provider:'BRISNET',text:'fixture',page:1}}]}};
}
function race(surface='Dirt',distance=6){return {ratings_provider:'BRISNET',date:'2026-12-07',surface,distance_furlongs:distance,horses:[horse(1,90,surface,distance),horse(2,80,surface,distance),horse(3,70,surface,distance)]};}
function parity(r,decision){
 const before=structuredClone(r),base=rankBrisnetResearch(r),actual=rankRRAdaptive(r);
 assert.equal(base.decision,decision);
 const {adaptive,model_id,...rest}=actual;
 const {model_id:original,...expected}=base;
 assert.deepEqual(rest,expected);
 assert.equal(model_id,RR_ADAPTIVE_ID);
 assert.notEqual(model_id,original);
 assert.equal(adaptive.applied,'RR_BASELINE');
 assert.equal(adaptive.alert,null);
 assert.deepEqual(r,before);
 return actual;
}
for(const [surface,family] of [['Dirt','dirt'],['Turf','turf'],['Synth','tapeta']]){
 for(const [distance,category] of [[5.5,'short-sprint'],[6,'short-sprint'],[6.5,'extended-sprint'],[7.5,'extended-sprint'],[8,'route'],[8.5,'route']]){
 test(surface+' '+distance+' baseline parity',()=>{const r=race(surface,distance);assert.equal(adaptiveConfiguration(r),family+':'+category);assert.equal(parity(r,'RATEABLE').rankings.length,3);});
 }
}
test('scratch and restore',()=>{const r=race();const initial=parity(r,'RATEABLE');r.horses[0].odds='SCR';assert.equal(parity(r,'RATEABLE').rankings.length,2);delete r.horses[0].odds;assert.deepEqual(parity(r,'RATEABLE'),initial);});
test('first time starter preserves PASS',()=>{const r=race();r.horses[0].life_starts=0;r.horses[0].ratings.lines=[];assert.equal(parity(r,'PASS').unrated.length,1);});
test('source failure preserves HOLD',()=>{const r=race();r.parser_blockers=['unverified'];assert.equal(parity(r,'HOLD').rankings.length,0);});
test('unsupported race preserves HOLD',()=>{const r=race();r.cls='Steeplechase';parity(r,'HOLD');});
test('unknown configuration falls back',()=>{const r=race('Unknown',6);assert.equal(adaptiveConfiguration(r),'unclassified');parity(r,'RATEABLE');assert.equal(adaptiveConfiguration(race('Dirt',null)),'unclassified');});
test('non-Brisnet returns null',()=>{assert.equal(rankRRAdaptive({ratings_provider:'DRF',horses:[]}),null);});
test('surface and distance changes recalculate',()=>{const r=race();parity(r,'RATEABLE');r.surface='Synth';r.distance_furlongs=8.5;assert.equal(parity(r,'RATEABLE').adaptive.configuration,'tapeta:route');});

test('baseline and unapproved disagreement never issue alerts',()=>{
 const rankings=[{n:'1',name:'One'},{n:'2',name:'Two'}];
 const rr={available:true,complete:true,decision:'RATEABLE',rankings};
 const adaptive={...rr,adaptive:{configuration:'tapeta:route',applied:'RR_BASELINE',adjustment:null}};
 assert.equal(adaptiveNotice(rr,adaptive),null);
 const changed={...adaptive,rankings:[...rankings].reverse(),adaptive:{configuration:'tapeta:route',applied:'VALIDATED_ADJUSTMENT',adjustment:'unapproved'}};
 assert.equal(adaptiveNotice(rr,changed),null);
 assert.equal(adaptiveNotice({...rr,complete:false},changed),null);
 assert.equal(adaptiveNotice(rr,{...changed,decision:'PASS'}),null);
 assert.equal(adaptiveNotice(rr,null),null);
});
