import test from 'node:test';
import assert from 'node:assert/strict';
import {historicalSnapshot,importHistoricalSnapshot,evaluateHistoricalRace,evaluateHistoricalCard,summarizeHistorical} from './historical-results.js';
import {historicalReportHtml,historicalStarterSelection} from './historical-results-ui.js';
const d={"schema":"nyra-race-dashboard-v1","race":{"track":"Synthetic Test Track","date":"2024-08-31","number":1,"surface":"Dirt","distance":"6F"},"field":[{"n":"1","name":"Demo Alpha"},{"n":"2","name":"Demo Beta"},{"n":"3","name":"Demo Gamma"}],"models":[{"id":"brisResearch","label":"Brisnet-RR","model_id":"SYNTHETIC-brisResearch","validation_status":"PENDING","available":true,"decision":"RATEABLE","rankings":[{"n":"1","name":"Demo Alpha","rank":1,"score":3},{"n":"3","name":"Demo Gamma","rank":2,"score":2},{"n":"2","name":"Demo Beta","rank":3,"score":1}]},{"id":"brisRRV2","label":"RR-V2","model_id":"SYNTHETIC-brisRRV2","validation_status":"PENDING","available":true,"decision":"RATEABLE","rankings":[{"n":"1","name":"Demo Alpha","rank":1,"score":3},{"n":"2","name":"Demo Beta","rank":2,"score":2},{"n":"3","name":"Demo Gamma","rank":3,"score":1}]},{"id":"brisContender","label":"Brisnet Contender","model_id":"SYNTHETIC-brisContender","validation_status":"PENDING","available":true,"decision":"RATEABLE","rankings":[{"n":"2","name":"Demo Beta","rank":1,"score":3},{"n":"1","name":"Demo Alpha","rank":2,"score":2},{"n":"3","name":"Demo Gamma","rank":3,"score":1}]},{"id":"drfContender","label":"DRF Contender Late +50%","model_id":"SYNTHETIC-drfContender","validation_status":"PENDING","available":true,"decision":"RATEABLE","rankings":[{"n":"3","name":"Demo Gamma","rank":1,"score":3},{"n":"2","name":"Demo Beta","rank":2,"score":2},{"n":"1","name":"Demo Alpha","rank":3,"score":1}]}],"prime_power":{"demoalpha":"120.3 (1)","demobeta":"118.2 (2)","demogamma":"110.4 (3)"},"morning_line":{"id":"morningLine","label":"Morning Line","available":true,"rankings":[{"n":"1","name":"Demo Alpha","rank":1},{"n":"2","name":"Demo Beta","rank":2},{"n":"3","name":"Demo Gamma","rank":3}]}};
const clone=x=>structuredClone(x);
const snapshot=()=>historicalSnapshot({dashboards:[clone(d)],capturedAt:'2026-11-16T23:00:00Z'});
const official=()=>({track:d.race.track,date:d.race.date,race:1,surface:'Dirt',distance:'6F',verified:true,sourceRef:'synthetic-fixture-only.pdf',field:clone(d.field),finish:['1','2','3'],win2:8,place2:{1:4,2:3},exactaPay:30,exactaBase:2});
test('historical capture accepts a past card and preserves original data and model versions',()=>{
 const before=JSON.stringify(d),s=snapshot();s.races[0].models[1].rankings[0].name='changed';
 assert.equal(JSON.stringify(d),before);assert.equal(s.kind,'RETROSPECTIVE');assert.match(s.notice,/Not verified pre-race/);
 assert.equal(snapshot().races[0].models[1].model_id,'SYNTHETIC-brisResearch');
});
test('source Prime Power numbers, not printed ranks, determine the active-field order',()=>{
 const s=snapshot(),pp=s.races[0].models[0];assert.equal(pp.id,'primePower');assert.deepEqual(pp.rankings.map(h=>h.n),['1','2','3']);
 const changed=clone(d);changed.prime_power.demoalpha=null;
 const r=historicalSnapshot({dashboards:[changed]}).races[0];const row=evaluateHistoricalRace(r,official())[0];
 assert.equal(row.included,false);assert.equal(row.eligibility.unrated[0].name,'Demo Alpha');assert.equal(row.stake,0);
});
test('place and exacta denominations settle independently; pending validation does not exclude',()=>{
 const rows=evaluateHistoricalRace(snapshot().races[0],official(),'WIN_PLACE_EXACTA'),rr=rows.find(r=>r.model==='brisResearch'),fin=rows.find(r=>r.model==='primePower');
 assert.equal(rr.included,true);assert.equal(rr.stake,6);assert.equal(rr.returned,12);assert.equal(rr.runnerUpRank,3);assert.equal(rr.rrCompanionMiss,true);
 assert.equal(fin.returned,27);assert.equal(fin.exactSecond,true);assert.equal(fin.exactaHit,true);
 assert.equal(summarizeHistorical(rows).find(s=>s.id==='primePower').winning,3);
 assert.equal(summarizeHistorical(rows).find(s=>s.id==='primePower').bets,4);
});
test('both exacta directions are independent bets and the box costs $2 total',()=>{
 const row=evaluateHistoricalRace(snapshot().races[0],official(),'WIN_EXACTA').find(r=>r.model==='brisContender');
 assert.equal(row.stake,4);assert.equal(row.returned,15);assert.equal(row.wagers.length,3);
 assert.equal(row.wagers.find(w=>w.type==='exacta12').returned,0);assert.equal(row.wagers.find(w=>w.type==='exacta21').returned,15);
});
test('win/place strategy does not charge exacta combinations',()=>{
 const r=evaluateHistoricalRace(snapshot().races[0],official(),'WIN_PLACE').find(r=>r.model==='brisResearch');assert.equal(r.stake,4);assert.equal(r.returned,12);assert.equal(r.wagers.length,2);
});
test('PASS and an unranked active runner retain exact reasons and contribute no stake',()=>{
 const s=snapshot(),m=s.races[0].models.find(m=>m.id==='brisResearch');
 m.decision='PASS';m.reason='Latest speed unavailable';m.rankings=m.rankings.filter(h=>h.n!=='2');m.unrated=[{n:'2',name:'Demo Beta',reasons:['Latest verified speed missing']}];
 const r=evaluateHistoricalRace(s.races[0],official()).find(r=>r.model===m.id);assert.equal(r.included,false);assert.equal(r.stake,0);assert.equal(r.eligibility.unrated[0].reasons[0],'Latest verified speed missing');
});
test('unsettled or invalid result remains pending, never a losing bet',()=>{
 const s=snapshot();
 assert.equal(evaluateHistoricalCard(s,{},'WIN_EXACTA').rows.length,0);
 for(const patch of [{verified:false},{track:'Wrong Track'},{date:'2024-09-01'},{surface:'Turf'},{finish:['1','2']},{finish:['1','1','3']},{exactaBase:0},{exactaPay:null},{nonstandard:true},{field:d.field.slice(0,2)}]){
  const out=evaluateHistoricalCard(s,{1:{...official(),...patch}},'WIN_EXACTA');assert.equal(out.rows.length,0);assert.equal(out.pending.length,1);
 }
});
test('place payouts cannot silently become zero and failed races do not affect totals',()=>{
 const o=official();delete o.place2['2'];
 const out=evaluateHistoricalCard(snapshot(),{1:o},'WIN_PLACE_EXACTA');assert.equal(out.summary.length,0);assert.match(out.pending[0].reason,/place payouts/);
 assert.equal(evaluateHistoricalCard(snapshot(),{1:o},'WIN_EXACTA').pending.length,0);
});
test('duplicate races, mixed cards, unknown schemas and coupled entries are rejected',()=>{
 assert.throws(()=>historicalSnapshot({dashboards:[d,d]}),/duplicate/);
 const b=clone(d);b.race.date='2024-09-01';assert.throws(()=>historicalSnapshot({dashboards:[d,b]}),/Mixed/);
 assert.throws(()=>importHistoricalSnapshot({schema:'unknown'}));
 const c=clone(d);c.field[0].n='1A';assert.throws(()=>historicalSnapshot({dashboards:[c]}),/uncoupled/);
});
test('Freeze All Models import retains its capture time and does not certify pre-race evidence',()=>{
 const s=importHistoricalSnapshot({schema:'nyra-local-research-freeze-v1',captured_at_utc:'2026-11-16T21:36:33.250Z',races:[{dashboard:d}]});
 assert.equal(s.capturedAt,'2026-11-16T21:36:33.250Z');assert.match(s.notice,/not certified/);assert.equal(s.races[0].models.length,5);
});
test('PDF/HTML report escapes source text and presents companion misses and wager counts',()=>{
 const s=snapshot();s.track='<script>alert(1)</script>';
 const report=historicalReportHtml(s,evaluateHistoricalCard(s,{1:official()},'WIN_PLACE_EXACTA'),'WIN_PLACE_EXACTA');
 assert.ok(!report.includes('<script>'));assert.match(report,/&lt;script&gt;/);assert.match(report,/Runner-up at #2/);assert.match(report,/RR found the winner/);assert.match(report,/3\/4/);
});

test('historical actual-starter review handles activated AE/MTO runners without changing the live card',()=>{
 const race={...d.race,race:1,horses:[{n:'1',name:'Demo Alpha',odds:'3/1',entry_status:'REGULAR'},{n:'2',name:'Demo Beta',odds:'SCR',entry_status:'MTO',included_in_frozen_field:false}]};
 const cards={BRISNET:{date:d.race.date,track:d.race.track,races:{1:race}}},before=JSON.stringify(cards);
 const out=historicalStarterSelection(cards,'BRISNET',1,['2']);
 assert.equal(out.BRISNET.races[1].horses[0].odds,'SCR');
 assert.equal(out.BRISNET.races[1].horses[1].entry_status,'REGULAR');
 assert.equal(out.BRISNET.races[1].horses[1].included_in_frozen_field,true);
 assert.equal(JSON.stringify(cards),before);
 assert.throws(()=>historicalStarterSelection(cards,'BRISNET',1,['9']),/unique PP/);
});
test('recovery cohort survives freeze and JSON roundtrip; old records stay unknown',()=>{const x=clone(d);x.models[0].recovery_status='RECOVERED';x.models[0].recovery_reasons=[{n:'1',name:'Demo Alpha',reasons:['Missing latest speed']}];const s=importHistoricalSnapshot({schema:'nyra-local-research-freeze-v1',captured_at_utc:'2026-11-16T21:36:33.250Z',races:[{dashboard:x}]});const out=evaluateHistoricalCard(importHistoricalSnapshot(JSON.parse(JSON.stringify(s))),{1:official()});const rr=out.rows.find(r=>r.model==='brisResearch');assert.deepEqual(rr.recovery_reasons,x.models[0].recovery_reasons);assert.equal(out.rrRecoverySummary.find(r=>r.status==='RECOVERED').stake,rr.stake);assert.equal(evaluateHistoricalCard(snapshot(),{1:official()}).rrRecoverySummary.find(r=>r.status==='UNKNOWN').races,1);});

test('legacy freeze remains immutable and never fabricates RR-V2 rankings',()=>{
 const old=clone(d);const retired=old.models.find(m=>m.id==='brisRRV2');retired.id='brisFinisher';retired.label='Brisnet Finisher';retired.model_id='LEGACY-FINISHER';
 const input={schema:'nyra-local-research-freeze-v1',captured_at_utc:'2026-11-16T21:36:33.250Z',races:[{dashboard:old}]};const before=JSON.stringify(input);
 const s=importHistoricalSnapshot(input);assert.equal(JSON.stringify(input),before);assert.equal(s.races[0].models.some(m=>m.id==='brisRRV2'||m.id==='brisFinisher'),false);
 const rows=evaluateHistoricalRace(s.races[0],official(),'WIN_PLACE_EXACTA');assert.equal(rows.find(r=>r.model==='brisResearch').returned,12);assert.equal(rows.some(r=>r.model==='brisRRV2'),false);
});

test('win/place-only settlement neither requires exacta payouts nor credits an unwagered exacta',()=>{const o=official();delete o.exactaPay;delete o.exactaBase;const result=evaluateHistoricalCard(snapshot(),{1:o},'WIN_PLACE');assert.deepEqual(result.pending,[]);const rr=result.summary.find(s=>s.id==='primePower');assert.equal(rr.stake,4);assert.equal(rr.returned,12);assert.equal(rr.exactSecond,1);assert.equal(rr.exactaHits,0);assert.equal(rr.byWager.exacta12.bets,0);assert.equal(evaluateHistoricalCard(snapshot(),{1:o},'WIN_EXACTA').pending.length,1);});

test('historical starter reconciliation rejects cross-source name mismatch atomically',()=>{const race={...d.race,race:1,horses:clone(d.field)};const cards={BRISNET:{date:d.race.date,track:d.race.track,races:{1:race}},DRF:{date:d.race.date,track:d.race.track,races:{1:clone(race)}}};cards.DRF.races[1].horses[0].name='Wrong horse';const before=JSON.stringify(cards);assert.throws(()=>historicalStarterSelection(cards,'BRISNET',1,['1','2']),/source starter mismatch/);assert.equal(JSON.stringify(cards),before);});

test('validation pending and stale scratched-runner exclusions do not remove a complete rateable field from ROI',()=>{const s=snapshot(),m=s.races[0].models.find(m=>m.id==='brisResearch');m.unrated=[{n:'9',name:'Scratched runner',reasons:['Missing speed']}];const row=evaluateHistoricalRace(s.races[0],official()).find(r=>r.model===m.id);assert.equal(row.included,true);assert.equal(row.stake,4);assert.deepEqual(row.eligibility.unrated,[]);m.unrated.push({n:'2',name:'Demo Beta',reasons:['Unverified speed']});assert.equal(evaluateHistoricalRace(s.races[0],official()).find(r=>r.model===m.id).included,false);});

test('ranking accuracy is independent of purchased exacta tickets',()=>{const result=evaluateHistoricalCard(snapshot(),{1:official()},'WIN_PLACE');const rr=result.summary.find(s=>s.id==='brisResearch'),v2=result.summary.find(s=>s.id==='primePower'),contender=result.summary.find(s=>s.id==='brisContender');assert.equal(rr.winnerTopFour,1);assert.equal(rr.orderedTopTwo,0);assert.equal(v2.orderedTopTwo,1);assert.equal(v2.reverseTopTwo,0);assert.equal(v2.exactaHits,0);assert.equal(contender.reverseTopTwo,1);assert.equal(contender.winners,0);assert.equal(contender.winnerTopFour,1);});

test('conditional companion accuracy uses winner count and wager ROI reconciles to rounded ticket returns',()=>{const o={...official(),exactaPay:30.05};const rows=evaluateHistoricalRace(snapshot().races[0],o,'WIN_EXACTA');const s=summarizeHistorical(rows),rr=s.find(x=>x.id==='brisResearch'),v2=s.find(x=>x.id==='primePower'),bc=s.find(x=>x.id==='brisContender');assert.equal(rr.companionWhenWinner,0);assert.equal(v2.companionWhenWinner,100);assert.equal(bc.companionWhenWinner,null);assert.equal(v2.returned,23.03);assert.equal(v2.net,19.03);assert.equal(v2.byWager.exacta12.returned,15.03);assert.equal(v2.byWager.exacta12.hitRate,100);assert.equal(v2.byWager.place.hitRate,null);assert.equal(v2.returned,rows.find(x=>x.model==='primePower').returned);});

test('FTS evidence is preserved and active FTS excludes every model from ROI',()=>{const x=clone(d);x.fts_research={demoalpha:{birth_month:'MAR',pedigree:105}};x.models[0].decision='PASS';x.models[0].rankings.shift();x.models[0].unrated=[{n:'1',name:'Demo Alpha',reasons:['No prior start']}];const s=historicalSnapshot({dashboards:[x]});const out=evaluateHistoricalCard(s,{1:official()},'WIN_EXACTA');const research=out.research[0];assert.equal(research.ftsCount,1);assert.equal(research.fts[0].finish,1);assert.deepEqual(research.excludedModels.find(m=>m.label==='Brisnet-RR').ftsUnranked,['1']);assert.deepEqual(research.eligibleModels,[]);assert.ok(out.rows.every(row=>!row.included&&row.stake===0&&row.returned===0&&row.wagers.length===0&&row.eligibility.reasons.includes('First-time starter race: research only')));assert.ok(out.summary.every(m=>m.stake===0&&m.races===0));assert.equal(out.summary.find(m=>m.id==='brisResearch').stake,0);assert.equal(evaluateHistoricalCard(snapshot(),{1:official()}).research[0].ftsCount,null);assert.match(historicalReportHtml(s,out,'WIN_EXACTA'),/First-time starter research/);});

import {immutableHistoricalSnapshot} from './historical-results.js';
test('immutable historical session preserves original rankings through strategy and payout corrections',()=>{const original=snapshot(),sealed=immutableHistoricalSnapshot(original),before=JSON.stringify(sealed);assert.throws(()=>sealed.races[0].models[0].rankings.reverse(),TypeError);assert.throws(()=>{sealed.races[0].field[0].name='Changed';},TypeError);for(const strategy of ['WIN_EXACTA','WIN_PLACE','WIN_PLACE_EXACTA']){evaluateHistoricalCard(sealed,{1:official()},strategy);evaluateHistoricalCard(sealed,{1:{...official(),win2:12}},strategy);}assert.equal(JSON.stringify(sealed),before);original.races[0].field[0].name='External change';assert.equal(JSON.stringify(sealed),before);});

test('duplicate races and model results cannot inflate ROI while separate dates remain distinct',()=>{const s=snapshot(),o=official(),rows=evaluateHistoricalCard(s,{1:o},'WIN_EXACTA').rows;assert.throws(()=>summarizeHistorical([...rows,...rows]),/Duplicate race\/model/);const next=rows.map(r=>({...r,date:'2024-09-01'}));assert.equal(summarizeHistorical([...rows,...next]).find(m=>m.id==='primePower').races,2);const dup=clone(s);dup.races.push(clone(dup.races[0]));assert.throws(()=>evaluateHistoricalCard(dup,{1:o}),/Duplicate race/);const models=clone(s);models.races[0].models.push(clone(models.races[0].models[0]));assert.throws(()=>evaluateHistoricalCard(models,{1:o}),/Duplicate model/);const dashboard=clone(d);dashboard.models.push(clone(dashboard.models[0]));assert.throws(()=>historicalSnapshot({dashboards:[dashboard]}),/duplicate model identity/);});

import {summarizeCommonRaces} from './historical-results.js';
test('common race comparisons require all selected models and equal stakes',()=>{const s=snapshot(),out=evaluateHistoricalCard(s,{1:official()},'WIN_EXACTA'),rows=out.rows;assert.equal(out.commonComparisons[0].races,1);assert.equal(out.commonComparisons.length,1);const extra=rows.map(r=>({...r,race:2,included:r.model==='primePower'?false:r.included}));const both=[...rows,...extra];assert.equal(summarizeCommonRaces(both,['brisResearch','brisContender']).races,2);const five=summarizeCommonRaces(both,['brisResearch','brisContender','primePower','morningLine']);assert.equal(five.races,1);assert.ok(five.summary.every(m=>m.stake===4));assert.equal(summarizeCommonRaces(rows,['brisResearch','absent']).races,0);assert.throws(()=>summarizeCommonRaces([...rows,...rows],['brisResearch','brisContender']),/Duplicate/);assert.throws(()=>summarizeCommonRaces(rows.map(r=>r.model==='brisContender'?{...r,stake:8}:r),['brisResearch','brisContender']),/equal stake/);assert.match(historicalReportHtml(s,out,'WIN_EXACTA'),/Common-race comparisons/);});

test('DRF blend snapshot round trip and common-race settlement require complete component evidence',()=>{
 const x=clone(d);x.field.push({n:'4',name:'Demo Delta'},{n:'5',name:'Demo Epsilon'});
 const full=x.field.map((h,i)=>({...h,rank:i+1,score:10-i}));
 x.models.find(m=>m.id==='drfContender').rankings=full;
 x.drf_blend={model_id:'DRF-V44C-FINISHER-2TO1-v1',decision:'RESEARCH',rankings:full.slice(0,4),coverage:{control:full,finisher:full}};
 const s=importHistoricalSnapshot(JSON.parse(JSON.stringify(historicalSnapshot({dashboards:[x]}))));
 const b=s.races[0].models.find(m=>m.id==='drfBlend');
 assert.deepEqual(b.rankings,x.drf_blend.rankings);
 const o={...official(),field:x.field,finish:['1','2','3','4','5']};
 const evaluate=()=>evaluateHistoricalCard(s,{1:o},'WIN_EXACTA');
 const out=evaluate(),row=out.rows.find(r=>r.model==='drfBlend');
 assert.equal(row.included,true);assert.equal(row.stake,4);assert.equal(row.returned,23);
 assert.equal(out.commonComparisons.find(g=>g.modelIds.includes('drfBlend')).races,1);
 assert.match(historicalReportHtml(s,out,'WIN_EXACTA'),/DRF Contender vs V4.4c Blend/);
 b.coverage.finisher.pop();assert.equal(evaluate().rows.find(r=>r.model==='drfBlend').included,false);
 b.coverage.finisher=full;b.decision='PASS';assert.equal(evaluate().rows.find(r=>r.model==='drfBlend').included,false);
});

test('dual-provider snapshot preserves sources and compares equal-stake common races',()=>{
 const x=clone(d),full=x.field.map((h,i)=>({...h,rank:i+1,score:10-i}));
 x.drf_blend={model_id:'DRF-V44C-FINISHER-2TO1-v1',decision:'RESEARCH',rankings:full,coverage:{control:full,finisher:full}};
 const sources=[{provider:'BRISNET',name:'bris-fixture.pdf'},{provider:'DRF',name:'drf-fixture.pdf'}];
 const s=importHistoricalSnapshot(JSON.parse(JSON.stringify(historicalSnapshot({dashboards:[x],sources}))));
 assert.deepEqual(s.sources,sources);
 const out=evaluateHistoricalCard(s,{1:official()},'WIN_EXACTA');
 const pair=out.commonComparisons.find(g=>g.modelIds.includes('brisResearch')&&g.modelIds.includes('drfBlend')&&g.modelIds.length===2);
 const all=out.commonComparisons.find(g=>g.modelIds.length===6);
 assert.equal(pair.races,1);assert.equal(all.races,1);
 assert.ok(all.summary.every(m=>m.stake===4));
 assert.match(historicalReportHtml(s,out,'WIN_EXACTA'),/Brisnet RR vs V4.4c Blend/);
 assert.match(historicalReportHtml(s,out,'WIN_EXACTA'),/All Brisnet and DRF models/);
 s.races[0].models.find(m=>m.id==='drfBlend').coverage.finisher.pop();
 const excluded=evaluateHistoricalCard(s,{1:official()},'WIN_EXACTA');
 assert.equal(excluded.commonComparisons.find(g=>g.modelIds.length===6).races,0);
 assert.equal(excluded.rows.find(r=>r.model==='brisResearch').included,true);
});

test('FTS research accepts missing wager payouts but ordinary races and invalid finishes remain protected',()=>{const x=clone(d);x.fts_research={demoalpha:{birth_month:'MAR',pedigree:105}};const s=historicalSnapshot({dashboards:[x]});const o={...official(),place2:{},exactaPay:null,exactaBase:null};for(const strategy of ['WIN_EXACTA','WIN_PLACE_EXACTA','WIN_PLACE']){const out=evaluateHistoricalCard(s,{1:o},strategy);assert.equal(out.pending.length,0);assert.ok(out.rows.length>0&&out.rows.every(row=>!row.included&&row.stake===0&&row.returned===0));assert.equal(evaluateHistoricalCard(snapshot(),{1:o},strategy).pending.length,1);assert.equal(evaluateHistoricalCard(s,{1:{...o,finish:[]}},strategy).pending.length,1);}});
