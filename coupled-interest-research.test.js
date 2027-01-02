import test from 'node:test';
import assert from 'node:assert/strict';
import {simulateInterestWagers,INTEREST_RANK_BASIS,INTEREST_RESEARCH_VERSION} from './coupled-interest-research.js';
import {settleCustomWagers} from './historical-wager-simulator.js';
import {verifyOfficial} from './historical-results.js';
const clone=structuredClone;
const fixture=()=>{
 const field=[{n:'1',name:'Synthetic Alpha'},{n:'1A',name:'Synthetic Bravo'},{n:'2',name:'Synthetic Charlie'},{n:'3',name:'Synthetic Delta'}];
 const r={race:{track:'Synthetic Test Track',date:'2026-01-01',number:1,surface:'Dirt',distance:'6F'},field,models:[]};
 const model={id:'brisResearch',available:true,decision:'RATEABLE',rankings:field.map((h,i)=>({...h,rank:i+1}))};
 const o={schema:'nyra-coupled-paid-result-review-v1',reviewState:'REVIEWED_RESEARCH_ONLY',paidOrderKind:'STANDARD_DISTINCT_TOP_TWO_INTERESTS',verified:false,
 track:r.race.track,date:r.race.date,race:1,surface:'Dirt',distance:'6F',field:clone(field),finish:['1A','2','1','3'],interestMap:{'1':'1','1A':'1','2':'2','3':'3'},paidOrder:['1','2'],exactaPair:['1','2'],win2:8.20,place2:{1:4.60,2:3.80},exactaPay:32.60,exactaBase:2,
 chartProof:{kind:'OFFICIAL_RESULT_CHART',sourceRef:'synthetic-chart.pdf',sha256:'a'.repeat(64),locator:'test chart page 1 (synthetic)'},interestProof:{kind:'OFFICIAL_FINAL_TOTE',sourceRef:'synthetic-tote.pdf',sha256:'b'.repeat(64),locator:'test final mapping (synthetic)'}};
 const id={track:o.track,date:o.date,race:o.race};
 const pendingChart={file:o.chartProof.sourceRef,sha256:o.chartProof.sha256,parsed:{identities:[id],races:[],pending:[{...id,reason:'Coupled starter field extracted',coupledStarterEvidence:{schema:'nyra-coupled-starter-hold-v1',status:'REVIEW_ONLY',starterField:clone(field),sourcePages:[1]}}]}};
 const options={rankBasis:INTEREST_RANK_BASIS,pendingChart};
 return {r,o,model,options};
};
const base={win:2,place:0,exacta:2,tickets:[[1,2],[1,3]]};
const run=(f,c=base,opts=f.options)=>simulateInterestWagers(f.r,f.o,f.model,c,opts);
const withheld=(f,regex,c=base,opts=f.options)=>{const a=run(f,c,opts);assert.equal(a.status,'WITHHELD');assert.match(a.reason,regex);assert.equal(a.stake,0);assert.equal(a.returned,0);assert.deepEqual(a.wagers,[]);return a;};
test('individual first choice can lose while selected coupled interest wins; preserve horse ranks and $6 ticket',()=>{
 const f=fixture(),before=clone(f),x=run(f);
 assert.equal(x.status,'SIMULATED_RESEARCH_ONLY');assert.equal(x.schema,INTEREST_RESEARCH_VERSION);assert.equal(x.researchOnly,true);assert.equal(x.firstChoiceWinner,false);assert.equal(x.winningInterestSelected,true);
 assert.deepEqual(x.horseOrder,['1','1A','2','3']);assert.deepEqual(x.interestProjection,[{interest:'1',representativeProgram:'1',horseRank:1,interestRank:1},{interest:'2',representativeProgram:'2',horseRank:3,interestRank:2},{interest:'3',representativeProgram:'3',horseRank:4,interestRank:3}]);
 assert.equal(x.stake,6);assert.equal(x.returned,40.8);assert.equal(x.net,34.8);assert.deepEqual(x.wagers.map(w=>[w.type,w.cost,w.selection,w.hit,w.returned]),[['win',2,['1'],true,8.2],['exacta',2,['1','2'],true,32.6],['exacta',2,['1','3'],false,0]]);
 assert.deepEqual(f,before);assert.equal(Object.hasOwn(x,'included'),false);
});
test('exacta-only and place-only independent controls, denomination scaling, explicit duplicate ticket handling',()=>{
 const f=fixture();
 for(const [config,stake,returned] of [[{win:0,place:0,exacta:1,tickets:[[2,1],[1,2]]},2,16.3],[{win:0,place:2,exacta:0,tickets:[]},2,4.6],[{win:2,place:2,exacta:0,tickets:[]},4,12.8],[{win:0,place:0,exacta:2,tickets:[[1,2],[1,2]]},2,32.6]]){
  const x=run(f,config);assert.equal(x.stake,stake);assert.equal(x.returned,returned);
 }
});
test('individual winner gets metric credit only if the actual first-ranked horse wins',()=>{
 const f=fixture();f.model.rankings=[f.r.field[1],f.r.field[0],...f.r.field.slice(2)].map((h,i)=>({...h,rank:i+1}));const x=run(f);
 assert.equal(x.firstChoiceWinner,true);assert.equal(x.winningInterestSelected,true);assert.equal(x.returned,40.8);
});
test('scratched partner does not appear in final map or rankings; single remaining suffixed starter still needs paid mapping',()=>{
 const f=fixture();f.r.field=f.r.field.filter(h=>h.n!=='1');f.o.field=clone(f.r.field);f.o.finish=f.o.finish.filter(p=>p!=='1');delete f.o.interestMap['1'];f.model.rankings=f.r.field.map((h,i)=>({...h,rank:i+1}));f.options.pendingChart.parsed.pending[0].coupledStarterEvidence.starterField=clone(f.r.field);
 assert.equal(run(f).stake,6);assert.equal(run(f).firstChoiceWinner,true);delete f.o.interestMap['1A'];withheld(f,/explicit paid wagering-interest mapping/i);
});
test('missing or PP-only map proof, malformed digest, wrong source, and no retained chart fail closed',()=>{
 const cases=[
  [f=>delete f.o.interestProof,/official source reference/i],
  [f=>f.o.interestProof.kind='BRISNET_PP',/official source reference/i],
  [f=>f.o.interestProof.sha256='abc',/fingerprint/i],
  [f=>f.o.interestProof.sha256=f.o.chartProof.sha256,/own source bytes/i],
  [f=>f.o.interestProof.locator='',/locator/i],
  [f=>delete f.options.pendingChart,/matching retained pending chart/i],
  [f=>f.options.pendingChart.sha256='c'.repeat(64),/matching retained pending chart/i],
  [f=>f.options.pendingChart.parsed.pending[0].coupledStarterEvidence.starterField[0].name='Different Horse',/roster/i]
 ];for(const [mutate,regex] of cases){const f=fixture();mutate(f);withheld(f,regex);}
});
test('explicit chart map can only point at same chart proof',()=>{
 const f=fixture();f.o.interestProof={...f.o.chartProof,kind:'OFFICIAL_CHART_EXPLICIT_INTERESTS',locator:'synthetic explicit map on page 2'};
 f.o.finish=['2','1','1A','3'];f.o.paidOrder=['2','1'];f.o.exactaPair=['2','1'];f.o.chartMappingProof={rawWpsRows:[{n:'2',name:'Synthetic Charlie',win2:8.20,place2:3.80,show2:3},{n:'1',name:'Synthetic Alpha',win2:null,place2:4.60,show2:4},{n:'1A',name:'Synthetic Bravo',win2:null,place2:4.60,show2:4}],rawTrifecta:['2','1','3']};
 assert.equal(run(f).stake,6);f.o.interestProof.sha256='d'.repeat(64);withheld(f,/same reviewed chart/i);
});
test('chart-only proof requires both actual pair rows and distinct paid trifecta, never matching odds/suffix alone',()=>{
 const f=fixture();f.o.interestProof={...f.o.chartProof,kind:'OFFICIAL_CHART_EXPLICIT_INTERESTS'};
 f.o.finish=['2','1','1A','3'];f.o.paidOrder=['2','1'];f.o.exactaPair=['2','1'];
 const evidence={rawWpsRows:[{n:'2',name:'Synthetic Charlie',win2:8.20,place2:3.80,show2:3},{n:'1',name:'Synthetic Alpha',win2:null,place2:4.60,show2:4},{n:'1A',name:'Synthetic Bravo',win2:null,place2:4.60,show2:4}],rawTrifecta:['2','1','3']};
 f.o.chartMappingProof=clone(evidence);assert.equal(run(f).status,'SIMULATED_RESEARCH_ONLY');
 for(const [mutate,reason] of [[z=>z.rawWpsRows.pop(),/WPS rows/],[z=>z.rawWpsRows[2].place2=4.2,/single paid place/],[z=>z.rawWpsRows[2].show2=3.9,/single paid place/],[z=>z.rawWpsRows[2].name='Wrong Horse',/WPS rows/],[z=>z.rawTrifecta=['2','1','1'],/trifecta/],[z=>z.rawSuperfecta=['2','1','3','4'],/superfecta/]]){
  f.o.chartMappingProof=clone(evidence);mutate(f.o.chartMappingProof);withheld(f,reason);
 }
 delete f.o.chartMappingProof;withheld(f,/WPS rows/);
});
test('forged or incompatible map, wrong race/roster/conditions, duplicate or incomplete finish failed closed',()=>{
 for(const [mutate,regex] of [
  [f=>delete f.o.interestMap['1A'],/mapping/i],[f=>f.o.interestMap['1A']='2',/conflicting/i],[f=>f.o.interestMap['2']='1',/conflicting/i],[f=>f.o.interestMap['4']='4',/mapping/i],
  [f=>f.o.race=2,/identity/i],[f=>f.o.surface='Turf',/conditions/i],[f=>f.o.field[0].name='Different Horse',/roster/i],
  [f=>f.o.finish=['1A','2','1','1'],/finishing order/i],[f=>f.o.finish=['1A','2','1'],/finishing order/i],
  [f=>f.o.verified=true,/never a verified archive record/i],[f=>f.o.reviewState='PROVISIONAL',/reviewed research/i]
 ]){const f=fixture();mutate(f);withheld(f,regex);}
});
test('top-two coupled partners, dead heats, DQ, refunds, missing/invalid payouts all withheld',()=>{
 for(const [mutate,regex] of [
 [f=>f.o.finish=['1A','1','2','3'],/share an interest/i],[f=>f.o.paidOrder=['2','1'],/paid order/i],[f=>f.o.exactaPair=['1','3'],/exacta combination/i],
 [f=>f.o.finishTies=[],/special paid-order/i],[f=>f.o.disqualifications=['1A'],/special paid-order/i],[f=>f.o.refund=true,/special paid-order/i],[f=>f.o.nonfinishers=['3'],/special paid-order/i],
 [f=>delete f.o.place2['2'],/place payout/i],[f=>f.o.exactaBase=0,/positive/i],[f=>f.o.exactaPay=1.001,/non-cent/i],[f=>f.o.win2=-1,/non-cent/i]
 ]){const f=fixture();mutate(f);withheld(f,regex);}
});
test('missing explicit rank policy, unavailable distinct rank, identical rank, malformed or empty wager holds entire ticket',()=>{
 const f=fixture();withheld(f,/rank basis/i,base,{pendingChart:f.options.pendingChart});
 for(const [c,regex] of [[{win:2,place:0,exacta:2,tickets:[[1,2],[1,4]]},/no partial stake/i],[{win:2,exacta:2,tickets:[[1,1]]},/identical/i],[{win:0,exacta:2,tickets:[[0,2]]},/invalid rank/i],[{win:0,exacta:0,tickets:[]},/no active/i],[{win:0.001},/non-cent/i]])withheld(f,regex,c);
});
test('PASS, active FTS, incomplete or reordered individual ranks and unsupported race types remain excluded',()=>{
 for(const [mutate,regex] of [
 [f=>f.model.decision='PASS',/PASS/i],[f=>f.model.available=false,/source unavailable/i],[f=>f.r.fts_research={syntheticalpha:{}},/first-time starter/i],[f=>f.r.cancelled=true,/cancelled/i],[f=>f.r.race.unsupported=true,/mandatory PASS/i],
 [f=>f.model.rankings.pop(),/complete verified ranked field/i],[f=>f.model.rankings[0].rank=2,/sequential locked/i],[f=>f.model.unrated=[{n:'1',name:'Synthetic Alpha'}],/unranked|ranking evidence/i]
 ]){const f=fixture();mutate(f);withheld(f,regex);}
});
test('ordinary research settlement independently matches current simulator and coupled record cannot enter normal settlement',()=>{
 const f=fixture(),field=[...f.r.field.filter(h=>h.n!=='1A')];f.r.field=field;f.model.rankings=field.map((h,i)=>({...h,rank:i+1}));
 const o={track:f.r.race.track,date:f.r.race.date,race:1,surface:'Dirt',distance:'6F',verified:true,sourceRef:'synthetic ordinary chart.pdf',field:clone(field),finish:['1','2','3'],win2:8.2,place2:{1:4.6,2:3.8},exactaPay:32.6,exactaBase:2};
 for(const c of [base,{win:0,place:2,exacta:0,tickets:[]},{win:0,exacta:1,tickets:[[2,1],[1,2]]}]){
  const a=simulateInterestWagers(f.r,o,f.model,c),b=settleCustomWagers(f.r,o,f.model,c);
  for(const k of ['stake','returned','net','firstChoiceWinner','exactaHit','wagers'])assert.deepEqual(a[k],b[k]);
 }
 const h=fixture();assert.throws(()=>verifyOfficial(h.r,h.o),/confirm the official chart/i);assert.equal(settleCustomWagers(h.r,h.o,h.model,base).included,false);
});
