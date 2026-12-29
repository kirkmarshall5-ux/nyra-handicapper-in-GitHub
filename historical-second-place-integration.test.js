import test from 'node:test';
import assert from 'node:assert/strict';
import {parseEquibaseResults,matchEquibaseResults} from './equibase-results-parser.js';
import {SECOND_DEAD_HEAT,verifyFinishTiePolicy,officialExactaPayout} from './historical-finish-ties.js';
import {verifyOfficial,evaluateHistoricalCard,evaluateHistoricalRace} from './historical-results.js';
import {settlePaperResult} from './paper-results.js';
import {settleCustomWagers} from './historical-wager-simulator.js';
import {settleKey3,attachKey3Evidence} from './ca2-key3-history.js';
import {mergeEvidence,settleEvidence,exportEvidence,restoreEvidence} from './historical-archive-evidence.js';
import {compactEvidenceBackup,expandEvidenceBackup} from './historical-evidence-storage.js';
import {mergePendingCharts,combineComplementaryCharts} from './historical-pending-charts.js';
import {verifyBrowserSettlement} from './research-browser-settlement.js';
import {verifyBrowserChart} from './research-browser-chart.js';
import {historicalReportHtml} from './historical-results-ui.js';
const field=['2','7','8','9'].map(n=>({n,name:'Demo '+n}));
const race={track:'Test Track',date:'2026-12-27',number:1,surface:'Turf',distance:'1 1/16M'};
const model=order=>({id:'test',label:'Test',model_id:'TEST-v1',available:true,decision:'RATEABLE',rankings:order.map((n,i)=>({...field.find(h=>h.n===n),rank:i+1}))});
function pages(){
 const items=[];let y=780;
 const row=cells=>{for(const [x,str,width=String(str).length*4]of cells)items.push({str:String(str),transform:[1,0,0,1,x,y],width});y-=12;};
 row([[10,'Test Track - December 27, 2026 - Race 1']]);row([[10,'Distance: One And One Sixteenth Miles On The Turf']]);
 row([[10,'Last Raced'],[74,'Pgm Horse Name (Jockey)'],[249,'Wgt M/E'],[430,'Fin'],[468,'Odds'],[494,'Comments']]);
 field.forEach((h,i)=>row([[80,h.n],[96,h.name+' (Smith, John)'],[249,'123'],[430,[1,2,2,4][i]],[475,i?'4.00':'0.80'],[494,'ran']]));
 row([[10,'Fractional Times: 22.00']]);row([[10,'Dead Heats: 2nd place - # 7 Demo 7']]);row([[10,'2nd place - # 8 Demo 8']]);
 row([[10,'Total WPS Pool: 10000']]);
 row([[8,'Pgm Horse'],[134,'Win',15],[162,'Place',21],[195,'Show',21],[228,'Wager Type'],[308,'Winning Numbers'],[411,'Payoff',24],[469,'Pool']]);
 row([[15,'2'],[30,'Demo 2'],[135,'3.60'],[169,'2.20'],[228,'$1.00 Exacta'],[308,'2-7'],[418,'2.90',17]]);
 row([[15,'7'],[30,'Demo 7'],[169,'2.40'],[228,'$1.00 Exacta'],[308,'2-8'],[418,'3.90',17]]);
 row([[15,'8'],[30,'Demo 8'],[169,'2.40']]);row([[10,'Past Performance Running Line Preview']]);row([[10,'Copyright 2026 Equibase Company LLC. All Rights Reserved.']]);
 return [{pageNumber:1,items}];
}
function fixture(order=['2','7','8','9']){
 const p=pages(),parsed=parseEquibaseResults(p,{sourceRef:'second-place-fixture.pdf'});
 assert.deepEqual(parsed.pending,[]);
 const m=model(order),r={race,field,models:[m],fts_research:null};
 const snapshot={schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',track:race.track,date:race.date,capturedAt:'2026-12-28T00:00:00Z',sources:[],races:[r]};
 const match=matchEquibaseResults(snapshot,parsed,'WIN_PLACE_EXACTA');assert.deepEqual(match.pending,[]);
 const o=match.officials[1];
 return {p,parsed,m,r,snapshot,o,record:{snapshot,officials:{1:o}}};
}
test('positioned chart parses both tied placings and both payouts with no scalar',()=>{
 const {o,r}=fixture();assert.equal(o.nonstandardKind,SECOND_DEAD_HEAT);assert.equal(o.officialPositions['7'],2);assert.equal(o.officialPositions['8'],2);assert.equal(o.officialPositions['9'],4);
 assert.deepEqual(o.exactaPayouts,{'2-7':2.90,'2-8':3.90});assert.equal(Object.hasOwn(o,'exactaPay'),false);assert.deepEqual(verifyOfficial(r,o,{win:2,place:2,exacta:2}),['2','7','8','9']);
});
test('classic, independent paper and custom settle the correct separate combination',()=>{
 for(const n of ['7','8']){
  const {m,r,o,snapshot,record,p}=fixture(['2',n,...['7','8','9'].filter(x=>x!==n)]);
  const pay=o.exactaPayouts['2-'+n];
  const row=evaluateHistoricalRace(r,o,'WIN_PLACE_EXACTA')[0];
  assert.equal(row.returned,Math.round((3.6+2.2+pay)*100)/100);assert.equal(row.actualSecond,null);assert.deepEqual(row.actualSeconds,['7','8']);assert.equal(row.orderedTopTwo,true);assert.equal(row.exactSecond,true);
  assert.equal(settlePaperResult({model:m,field:r.field,official:o,race:r.race}).returned,Math.round((3.6+pay)*100)/100);
  assert.equal(verifyBrowserSettlement(snapshot,record.officials,'WIN_PLACE_EXACTA').pass,true);
  assert.equal(verifyBrowserChart(p,{...record,strategyId:'WIN_PLACE_EXACTA'},o.sourceRef).pass,true);
 }
 const {m,r,o}=fixture();const both=settleCustomWagers(r,o,m,{win:2,exacta:2,tickets:[[1,2],[1,3],[1,4]]});assert.equal(both.stake,8);assert.equal(both.returned,17.2);assert.equal(both.exactaHit,true);assert.equal(both.wagers.filter(w=>w.type==='exacta'&&w.hit).length,2);
 assert.equal(officialExactaPayout(o,'7','2'),null);
 const place=fixture(['8','2','7','9']);assert.equal(settleCustomWagers(place.r,place.o,place.m,{place:2}).returned,2.4);
});
test('Key 3 pays both matching tickets; FTS and PASS never add stakes',()=>{
 const {r,o,m}=fixture(),ca2={decision:'RATEABLE',order:['2','7','8','9']};const frozen=attachKey3Evidence(r,{track:race.track,date:race.date,race:1,surface:race.surface,dist:race.distance,activeField:field},ca2);
 const row=settleKey3(frozen,o,frozen.ca2);assert.equal(row.stake,6);assert.equal(row.returned,13.6);assert.equal(row.exactaHit,true);
 const fts={...r,fts_research:{demo9:{}}};assert.equal(evaluateHistoricalRace(fts,o)[0].stake,0);assert.equal(settleCustomWagers(fts,o,m,{win:2}).stake,0);
 assert.equal(settleCustomWagers(r,o,{...m,decision:'PASS'},{win:2}).stake,0);
});
test('duplicate/tied-listing order preserves source records and never doubles ROI',()=>{
 const {record,o,r,snapshot}=fixture();
 const b=structuredClone(record);b.officials[1].finish=['2','8','7','9'];b.officials[1].finishTies=[{place:2,programs:['8','7']}];b.officials[1].field=[field[0],field[2],field[1],field[3]];
 assert.deepEqual(evaluateHistoricalRace(r,o),evaluateHistoricalRace(r,b.officials[1]));
 const restored=restoreEvidence([],expandEvidenceBackup(JSON.parse(JSON.stringify(compactEvidenceBackup(exportEvidence([record,record,b]))))));
 assert.equal(restored.records.length,2);assert.equal(restored.conflicts.length,0);assert.equal(settleEvidence(restored.records).rows.length,1);
 const bad=structuredClone(b);bad.officials[1].exactaPayouts['2-8']=9.9;assert.equal(settleEvidence([record],[bad]).rows.length,0);assert.ok(mergeEvidence([record],[bad]).conflicts.some(c=>c.type==='OFFICIAL_RESULT'));
 const html=historicalReportHtml(snapshot,evaluateHistoricalCard(snapshot,record.officials,'WIN_PLACE_EXACTA'),'WIN_PLACE_EXACTA');assert.match(html,/#7 \/ #8 \(tie\)/);assert.doesNotMatch(html,/#null/);
});
test('same chart fingerprint rejects changed map and preserves prior pending diagnoses',()=>{
 const {parsed}=fixture(),hash='a'.repeat(64),chart={file:'chart.pdf',sha256:hash,parsed};
 const old={...chart,parsed:{...parsed,races:[],pending:[{...parsed.identities[0],reason:'Previously held'}]}};
 const rep=mergePendingCharts([old],[chart]);assert.equal(rep[0].parsed.races.length,1);assert.equal(rep[0].previousParses[0].pending[0].reason,'Previously held');
 const flip=structuredClone(chart);flip.parsed.races[0].finish=['2','8','7','9'];flip.parsed.races[0].finishTies[0].programs.reverse();flip.parsed.races[0].field=[field[0],field[2],field[1],field[3]];
 assert.equal(mergePendingCharts([chart],[flip]).length,1);
 const bad=structuredClone(chart);bad.parsed.races[0].exactaPayouts['2-8']=9.9;
 assert.throws(()=>mergePendingCharts([chart],[bad]),/conflicting verified result/);
 assert.throws(()=>combineComplementaryCharts([chart,{...bad,sha256:'b'.repeat(64)}]),/Overlapping chart evidence/);
});
test('no promotion for incomplete maps, scalar ambiguity, other ties or inconsistent positions',()=>{
 const {r,o}=fixture();for(const x of [{exactaPay:2.9},{exactaPayouts:{'2-7':2.9}}, {exactaPayouts:{'2-7':2.9,'2-8':3.9,'7-2':10}}, {place2:{2:2.2,7:2.4}}, {officialPositions:{2:1,7:2,8:3,9:4}}, {finishTies:[{place:1,programs:['2','7']}]},{verification:'USER_CONFIRMED_CHART'},{reviewScope:'RESEARCH_ONLY'},{refund:true}])assert.throws(()=>verifyOfficial(r,{...o,...x}));
 const bad=pages();bad[0].items.find(i=>i.str==='2-8').str='2-7';assert.equal(parseEquibaseResults(bad).races.length,0);
 const bad2=pages();bad2[0].items.find(i=>i.str==='2-8').str='2-9';assert.equal(parseEquibaseResults(bad2).races.length,0);
 const bad3=pages();const items=bad3[0].items,idx=items.findIndex(i=>i.str==='2-8');items[idx-1].str='$2.00 Exacta';assert.equal(parseEquibaseResults(bad3).races.length,0);
});

test('standalone win and three exacta choices preserve all payout units and do not add other bets',()=>{
 const plans=[
  {id:'win',config:{win:2},stake:2,returned:3.6,winningTickets:1},
  {id:'exacta12',config:{exacta:2,tickets:[[1,2]]},stake:2,returned:5.8,winningTickets:1},
  {id:'exacta123',config:{exacta:2,tickets:[[1,2],[1,3]]},stake:4,returned:13.6,winningTickets:2},
  {id:'exacta1234',config:{exacta:2,tickets:[[1,2],[1,3],[1,4]]},stake:6,returned:13.6,winningTickets:2}
 ];
 const {m,r,o,record}=fixture();
 const {m:alternate}=fixture(['2','8','7','9']);
 const flipped=structuredClone(o);
 flipped.finish=['2','8','7','9'];
 flipped.finishTies=[{place:2,programs:['8','7']}];
 for(const plan of plans){
  const run=settleCustomWagers(r,o,m,plan.config);
  assert.equal(run.included,true,plan.id);
  assert.equal(run.stake,plan.stake);
  assert.equal(run.returned,plan.returned);
  assert.equal(run.wagers.filter(w=>w.hit).length,plan.winningTickets);
  assert.ok(run.wagers.every(w=>w.type===(plan.id==='win'?'win':'exacta')));
  const settled=settleEvidence([record,record],[],'WIN_EXACTA',(r,o,m)=>settleCustomWagers(r,o,m,plan.config));
  assert.equal(settled.rows.length,1);
  assert.equal(settled.rows[0].stake,plan.stake);
  assert.equal(settled.rows[0].returned,plan.returned);
  assert.deepEqual(settleCustomWagers(r,flipped,m,plan.config),run);
  assert.equal(settleCustomWagers({...r,fts_research:{demo9:{}}},o,m,plan.config).stake,0);
  assert.equal(settleCustomWagers(r,o,{...m,decision:'PASS'},plan.config).stake,0);
  assert.equal(settleCustomWagers(r,{...o,exactaPayouts:{'2-7':2.9}},m,plan.config).included,false);
 }
 assert.equal(settleCustomWagers(r,o,alternate,plans[1].config).returned,7.8);
 assert.equal(settleCustomWagers(r,o,alternate,plans[2].config).returned,13.6);
});
