import test from 'node:test';
import assert from 'node:assert/strict';
import {buildRaceDashboard,combinedValidationForDashboard} from './race-day-dashboard.js';
import {rankCA2,rankCA2Validated} from './ca2-raceday.js';
import {buildPaceDecisionReview} from './pace-decision-review.mjs';
import {predict} from './frozen-combined-review.mjs';
const race=()=>({track:'Test Park',date:'2026-06-01',race:1,surface:'Dirt',dist:'6F',distance_furlongs:6,ratings_provider:'BRISNET',horses:Array.from({length:6},(_,i)=>({n:String(i+1),name:'Test Horse '+i,life_starts:3,odds:'—',ml:(i+2)+'/1',ratings:{provider:'BRISNET',prime_power:120-i,run_style:'P',quirin_points:4,lines:['2026-05-01','2026-04-01','2026-03-01'].map(date=>({date,surface:'Dirt',furlongs:6,e1:84-i,e2:81-i,late:80+i,speed:90-i,source:{provider:'BRISNET',text:'Synthetic test evidence',page:1}}))}}))});
function build(r,opts={}){
 const d=buildRaceDashboard({anchor:r,sources:{BRISNET:{race:r},DRF:{reason:'Not loaded'}},...opts});
 const ca2=rankCA2(r,r.date),validationCA2=rankCA2Validated(r,r.date);
 const combined=combinedValidationForDashboard(d,r,validationCA2);
 return {d,review:buildPaceDecisionReview(d,r,{ca2,validationCA2},combined),combined};
}
test('read-only comparison shares dashboard RR and Contender ranks and reconciles contributions',()=>{
 const r=race(),before=JSON.stringify(r),{d,review,combined}=build(r);
 assert.equal(review.available,true);
 assert.equal(JSON.stringify(r),before);
 for(const [a,b] of [['rr','brisResearch'],['bc','brisContender']])assert.deepEqual(review.models.find(m=>m.id===a).order,d.models.find(m=>m.id===b).rankings.map(h=>h.n));
 assert.deepEqual(review.models.find(m=>m.id==='combo').order,combined.order);
 for(const h of review.rows)for(const id of ['rr','bc'])assert.ok(Math.abs(h.contributions[id].reduce((a,b)=>a+b,0)-h.scores[id])<1e-10);
 assert.equal(review.prediction.status,'WITHHELD');
});
test('scratch, restore, conditional entries and FTS remain read-only; missing calls withhold frozen comparison',()=>{
 const r=race();r.horses[1].odds='SCR';r.horses[2].entry_status='AE';r.horses[3].life_starts=0;r.horses[3].ratings.lines=[];
 const a=build(r).review;
 assert.deepEqual(a.rows.map(h=>h.n),['1','4','5','6']);assert.deepEqual(a.pending.map(h=>h.n),['3']);
 assert.equal(a.prediction.status,'WITHHELD');
 r.horses[1].odds='—';r.horses[2].included_in_frozen_field=true;
 assert.equal(build(r).review.rows.length,6);
});
test('mismatched source or demo withheld; roster mismatch cannot display frozen candidate',()=>{
 const r=race(),d=buildRaceDashboard({anchor:r,sources:{BRISNET:{race:{...r,surface:'Turf'}},DRF:{reason:'Not loaded'}}});
 assert.equal(buildPaceDecisionReview(d,r,{},null).available,false);
 const actual=build(r);assert.equal(buildPaceDecisionReview({...actual.d,demonstration:true},r,{},null).available,false);
 const bad=build(r,{officialStarterRoster:[{program:'99',horse:'Wrong'}],officialStarterSource:'https://example.test/entries'}).review;
 assert.equal(bad.prediction.status,'WITHHELD');assert.match(bad.prediction.reason,/roster/);
});
test('frozen candidate retains exact score-gap rule and withholds mismatched evidence',()=>{
 const i={segment:'Dirt sprint',baselineDecision:'RATEABLE',verifiedField:true,verifiedSource:true,baselineParity:true,field:['1','2','3','4'],baseline:['1','2','3','4'],rr:['1','4','2','3'],contender:['2','4','1','3'],pp:['2','1','3','4'],ppScores:{'2':120,'1':119,'3':118,'4':117.4}};
 const res=predict(i);assert.equal(res.trigger,'PP_CLOSE_RR_CONTENDER');assert.deepEqual(res.candidate,['1','2','4','3']);
 assert.equal(predict({...i,verifiedField:false}).status,'WITHHELD');
 assert.equal(predict({...i,ppScores:{...i.ppScores,'4':117.2}}).trigger,null);
});
test('approved Gap and M/L delta use the four model ranks, not a signed Combo difference',()=>{
 const r=race();r.horses.forEach((h,i)=>h.ml=(8-i)+'/1');const review=build(r).review;
 for(const h of review.rows){
  const ranked=['rr','bc','ca','combo'].map(k=>h.ranks[k]).filter(Number.isFinite);
  assert.equal(h.span,ranked.length>=2?Math.max(...ranked)-Math.min(...ranked):null);
  assert.equal(h.mlDelta,h.ranks.ml!=null&&ranked.length?Math.max(...ranked.map(v=>Math.abs(v-h.ranks.ml))):null);
 }
 assert.ok(review.rows.some(h=>h.mlDelta>0));
 r.horses[0].odds='SCR';r.horses[1].entry_status='AE';
 const after=build(r).review;
 assert.deepEqual(after.scratched.map(h=>h.n),['1']);
 assert.deepEqual(after.pending.map(h=>h.n),['2']);
});
