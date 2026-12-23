import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareEquibaseCardUpdate} from './equibase-update.js';
import {prepareNyraWithConditions} from './nyra-race-update.js';
import {activeRunner} from './active-field.js';
import {active as brisnetActive} from './brisnet-models.js';
import {eligible} from './pre-race-provider-adapter.js';
import {paceEligible} from './projected-race-setup.js';
import {conditionalFieldSummary} from './conditional-entry-update.js';
const date='2026-12-20', now=Date.parse(date+'T18:00:00Z'), observedAt=new Date(now).toISOString();
const makeHorse=(n,name,status='REGULAR')=>({n:String(n),name,odds:'—',ml:'4/1',entry_status:status,included_in_frozen_field:status==='REGULAR',beyer_figures:[80,75]});
const race=()=>({race:1,track:'Belmont Park',date,surface:'Turf',distance_furlongs:8,conditions:{surface:'Turf',primaryDistanceLine:'8 Furlongs'},horses:[makeHorse(1,'Regular'),makeHorse(2,'Dirt Only','MTO'),makeHorse(3,'Scratched MTO','MAIN_TRACK_ONLY'),makeHorse(4,'AE Runner','AE'),makeHorse(5,'Other AE','ALSO_ELIGIBLE')]});
const cards=()=>({DRF:{id:'d',track:'Belmont Park',date,source_format:'DRF',races:{1:race()}},BRISNET:{id:'b',track:'Belmont Park',date,source_format:'BRISNET_PREMIUM_PLUS',races:{1:race()}}});
const event=(type,data={},seconds=0)=>({race:1,type,postedAt:new Date(now-60000+seconds*1000).toISOString(),...data});
const snapshot=events=>({schemaVersion:1,track:'BEL',date,sourceUrl:'https://www.equibase.com/static/latechanges/rss/BEL-USA.rss',publishedAt:observedAt,fetchedAt:observedAt,events});
const base=[event('surface',{surface:'Dirt'}),event('distance',{furlongs:7}),event('going',{surface:'Dirt',going:'Sloppy'}),event('scratch',{program:'3',name:'Scratched MTO'},10)];
const apply=(c,events)=>prepareEquibaseCardUpdate(c.DRF,c,c.DRF.races[1],snapshot(events),now);
test('off turf to dirt activates only eligible MTO, keeps scratch and unconfirmed AE out of all shared field gates',()=>{
 const c=cards(),before=structuredClone(c),p=apply(c,base);
 for(const card of Object.values(p.cards)){
  const r=card.races[1];assert.equal(r.surface,'Dirt');assert.equal(r.distance_furlongs,7);assert.equal(r.going,'Sloppy');
  for(const gate of [activeRunner,brisnetActive,eligible,paceEligible])assert.deepEqual(r.horses.filter(gate).map(h=>h.n),['1','2']);
  assert.equal(r.horses[1].original_entry_status,'MTO');assert.equal(r.horses[1].field_status_evidence.status,'EQUIBASE_MTO_ELIGIBLE');assert.deepEqual(r.horses[1].beyer_figures,[80,75]);assert.match(conditionalFieldSummary(r),/verify official starters/);
 }
 assert.deepEqual(c,before);assert.deepEqual(apply(p.cards,base).race,p.race);
});
test('wet dirt alone, synthetic transfer, or newer manual surface correction never infer MTO admission',()=>{
 for(const events of [[event('going',{surface:'Dirt',going:'Muddy'})],[event('surface',{surface:'Synth'})]]){
  assert.equal(activeRunner(apply(cards(),events).race.horses[1]),false);
 }
 const c=cards();c.DRF.races[1].manual_conditions={source:'USER_MANUAL_OVERRIDE',observed_at:observedAt};assert.equal(activeRunner(apply(c,base).race.horses[1]),false);
});
test('AE draw-in requires manual confirmation across both sources; scratch wins and turf reversal deactivates MTO',()=>{
 const p=apply(cards(),[...base,event('notice',{text:'# 4 AE Runner Drawn In'},5)]);
 assert.equal(activeRunner(p.race.horses[3]),false);assert.equal(activeRunner(p.race.horses[4]),false);
 const confirmationTime=new Date(now-53000).toISOString();
 const confirmed=correctRaceField(p.cards,'DRF',1,'4','running',confirmationTime);
 for(const card of Object.values(confirmed)){const r=card.races[1];for(const gate of [activeRunner,brisnetActive,eligible,paceEligible])assert.equal(gate(r.horses[3]),true);assert.equal(r.horses[3].field_status_evidence.status,'USER_CONFIRMED');assert.equal(activeRunner(r.horses[4]),false);}
 const later=apply(confirmed,[...base,event('notice',{text:'# 4 AE Runner Drawn In'},5),event('scratch',{program:'4',name:'AE Runner'},15)]);
 assert.equal(activeRunner(later.race.horses[3]),false);
 const scratched=apply(p.cards,[...base,event('scratch',{program:'2',name:'Dirt Only'},15)]);
 assert.equal(activeRunner(scratched.race.horses[1]),false);
 const turf=apply(p.cards,[...base,event('surface',{surface:'Turf'},20)]);
 assert.equal(activeRunner(turf.race.horses[1]),false);
});
test('NYRA combined button updates conditions and both sources even if odds omit inactive entries',()=>{
 const c=cards(),s={schemaVersion:1,track:'belmont',date,race:1,fetchedAt:observedAt,sourceUrl:'https://www.nyra.com/belmont/racing/entries/',runners:[{program:'1',name:'Regular',odds:'3/1'},{program:'2',name:'Dirt Only',odds:'6/1'}]};
 const p=prepareNyraWithConditions(c.DRF,c,c.DRF.races[1],s,snapshot(base),now);
 assert.equal(p.race.horses[1].odds,'6/1');assert.equal(activeRunner(p.race.horses[1]),true);assert.equal(p.cards.BRISNET.races[1].going,'Sloppy');
 const fallback=prepareNyraWithConditions(c.DRF,c,c.DRF.races[1],s,null,now);assert.equal(activeRunner(fallback.race.horses[1]),false);
});

import {rankCA2} from './ca2-raceday.js';
import {rankBrisnetResearch} from './brisnet-research.js';
test('CA-2 and RR rerank using the transferred race and newly eligible MTO with unchanged pace lines',()=>{
 const c=cards();
 for(const card of Object.values(c)){
  const r=card.races[1];
  r.ratings_provider='BRISNET';
  for(const [i,h] of r.horses.entries()){
   h.life_starts=3;h.ratings={provider:'BRISNET',lines:['2026-12-01','2026-11-15','2026-10-30'].map(date=>{
    const speed=80+i,e1=85+i,e2=86+i,late=90+i;
    return {date,speed,e1,e2,late,shape1:1,shape2:2,past_post:3,surface:'Dirt',furlongs:6,source:{provider:'BRISNET',text:`${e1} ${e2}/ ${late} +1 +2 ${speed} 3 2 2 ¨ 2 ¨ 2 ¨ 1 ¨ Winner¨ 8`}};
   })};
  }
  r.horses.push({...structuredClone(r.horses[0]),n:'6',name:'Second Regular'});
 }
 const original=c.DRF.races[1],before=structuredClone(original.horses[1].ratings);
 const out=apply(c,base).race;
 const rr=rankBrisnetResearch(out),ca2=rankCA2(out,date);
 assert.equal(rr.decision,'RATEABLE');
 assert.equal(ca2.decision,'RATEABLE',ca2.reason);
 assert.deepEqual([...ca2.order].sort(),['1','2','6']);
 assert.deepEqual(rr.rankings.map(h=>h.n).sort(),['1','2','6']);
 assert.deepEqual(out.horses[1].ratings,before);
 assert.deepEqual([...rankCA2(original,date).order].sort(),['1','6']);
});

import {correctRaceField} from './race-field-corrections.js';
import {correctRaceConditions} from './manual-race-conditions.js';
test('synthetic admission requires manual confirmation, persists on repeat feed, and is revoked on surface reversal',()=>{
 const transfer=event('surface',{surface:'Synth'});
 const notice=event('notice',{text:'# 2 Dirt Only Drawn In'},5);
 const pending=apply(cards(),[transfer,notice]);assert.equal(activeRunner(pending.race.horses[1]),false);
 const confirmed=correctRaceField(pending.cards,'DRF',1,'2','running',new Date(now-53000).toISOString());
 const p=apply(confirmed,[transfer,notice]);assert.equal(activeRunner(p.race.horses[1]),true);
 assert.equal(p.race.horses[1].field_status_evidence.status,'USER_CONFIRMED');
 assert.deepEqual(apply(p.cards,[transfer,notice]).race,p.race);
 const reversal=apply(p.cards,[transfer,notice,event('surface',{surface:'Turf'},20)]);
 assert.equal(activeRunner(reversal.race.horses[1]),false);
 const returned=apply(reversal.cards,[transfer,notice,event('surface',{surface:'Turf'},20),event('surface',{surface:'Synth'},30)]);
 assert.equal(activeRunner(returned.race.horses[1]),false);
 const scr=apply(p.cards,[transfer,notice,event('scratch',{program:'2',name:'Dirt Only'},12)]);
 assert.equal(activeRunner(scr.race.horses[1]),false);
 const cancelled=apply(cards(),[transfer,notice,event('cancelled',{},10)]);
 assert.equal(activeRunner(cancelled.race.horses[1]),false);
});
test('manual official starter confirmation is permitted on Tapeta, cleared when course changes, and not inferred from wet conditions',()=>{
 const p=apply(cards(),[event('surface',{surface:'Synth'})]);
 assert.equal(activeRunner(p.race.horses[1]),false);
 const confirmed=correctRaceField(p.cards,'DRF',1,'2','running',observedAt);
 assert.equal(activeRunner(confirmed.DRF.races[1].horses[1]),true);
 assert.equal(confirmed.DRF.races[1].horses[1].field_status_evidence.status,'USER_CONFIRMED');
 assert.equal(activeRunner(apply(confirmed,[event('surface',{surface:'Synth'})]).race.horses[1]),true);
 const changed=correctRaceConditions(confirmed,'DRF',1,{surface:'Dirt',furlongs:8},observedAt);
 assert.equal(activeRunner(changed.DRF.races[1].horses[1]),false);
 const provisional=apply(cards(),base);
 const finalized=correctRaceField(provisional.cards,'DRF',1,'2','running',observedAt);
 assert.doesNotMatch(conditionalFieldSummary(finalized.DRF.races[1]),/MTO eligible/);
});

test('draw-in notices alone are non-actionable and preserve verified cards',()=>{
 const c=cards(),before=structuredClone(c);const p=apply(c,[event('notice',{text:'# 4 AE Runner Drawn In'},5)]);
 assert.deepEqual(p.cards,before);assert.deepEqual(p.applied,[]);assert.deepEqual(p.activated,[]);
});
