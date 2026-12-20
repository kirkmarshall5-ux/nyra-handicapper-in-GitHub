import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateCurrentReport,CURRENT_REPORT_MODELS} from './historical-current-report.js';
const models=[...CURRENT_REPORT_MODELS,['brisAdaptive','RR Adaptive'],['brisTapeta','RR-Tapeta'],['drfContender','DRF Contender']];
function card(date,finish,{surface='Synth',distance='6F',payout=40.725,base=2,fieldCount=3,fts=false,pass=false,verified=true,missingExacta=false,track='Test Track'}={}){
 const field=['Alpha','Beta','Gamma'].slice(0,fieldCount).map((name,i)=>({n:String(i+1),name}));
 const race={track,date,number:1,surface,distance};
 const r={race,field,models:models.map(([id,label])=>({id,label,model_id:id,available:true,decision:pass?'PASS':'RATEABLE',rankings:field.map((h,i)=>({...h,rank:i+1}))})),fts_research:fts?{alpha:{}}:null};
 return {snapshot:{track,date,races:[r]},officials:{1:{...race,race:1,verified,sourceRef:'test.pdf',field,finish,win2:8,exactaPay:missingExacta?null:payout,exactaBase:base}}};
}
const first=result=>result.summary[0];
test('fixed model order, straight keys, separate combined stakes, no reverse exactas',()=>{
 const cards=[card('2026-01-01',['1','2','3'],{payout:20,base:1}),card('2026-01-02',['1','3','2'],{payout:30}),card('2026-01-03',['2','1','3'],{payout:100})];
 const before=JSON.stringify(cards),report=evaluateCurrentReport(cards),m=first(report);
 assert.deepEqual(report.summary.map(x=>x.id),CURRENT_REPORT_MODELS.map(x=>x[0]));
 assert.equal(JSON.stringify(cards),before);
 const check=(key,stake,returned,hits)=>{const w=m.wagers[key];assert.equal(w.stake,stake);assert.equal(w.returned,returned);assert.equal(w.hits,hits);assert.equal(w.races,3);assert.ok(Math.abs(w.roi-100*(returned-stake)/stake)<1e-9);};
 check('win',6,16,2);check('exacta12',6,40,1);check('exacta123',12,70,2);check('combined12',12,56,2);check('combined123',18,86,2);
 assert.equal(m.exactaStats.medianExacta,35);
 assert.deepEqual(report.breakdowns.track[0].summary,report.summary);
 assert.deepEqual(evaluateCurrentReport([...cards].reverse()),report);
});
test('excludes PASS, FTS, unverified and missing ranks/payouts without false losses',()=>{
 const report=evaluateCurrentReport([
 card('2026-01-01',['1','2','3'],{pass:true}),card('2026-01-02',['1','2','3'],{fts:true}),
 card('2026-01-03',['1','2','3'],{verified:false}),card('2026-01-04',['1','2'],{fieldCount:2,payout:20}),
 card('2026-01-05',['1','2','3'],{missingExacta:true})]);
 const m=first(report);assert.equal(m.wagers.win.races,2);assert.equal(m.wagers.exacta12.races,1);assert.equal(m.wagers.combined12.races,1);assert.equal(m.wagers.exacta123.races,0);assert.equal(m.wagers.combined123.roi,null);
});
test('surface/distance/track totals and $2 median use same report rules',()=>{
 const cards=[card('2026-01-01',['1','2','3'],{payout:15.68,base:1}),card('2026-01-02',['1','3','2'],{payout:65.77,base:1}),card('2026-01-03',['1','2','3'],{surface:'Dirt',distance:'8F',track:'Other',payout:10})];
 const report=evaluateCurrentReport(cards),native=report.summary.find(m=>m.id==='brisTapetaNative');
 assert.equal(native.wagers.exacta123.races,2);assert.equal(native.exactaStats.medianExacta.toFixed(2),'81.45');assert.equal(native.exactaStats.buckets.reduce((a,b)=>a+b.count,0),2);
 for(const groups of Object.values(report.breakdowns))for(const model of report.summary)for(const key of Object.keys(model.wagers)){
  const subsets=groups.map(g=>g.summary.find(m=>m.id===model.id).wagers[key]);assert.equal(subsets.reduce((a,w)=>a+w.stake,0),model.wagers[key].stake);assert.ok(Math.abs(subsets.reduce((a,w)=>a+w.returned,0)-model.wagers[key].returned)<1e-9);
 }
});

test('DRF V4.4c is last, settles its own rankings and never substitutes retired DRF models',()=>{
 const c=card('2026-01-01',['2','1','3'],{payout:30});
 const model=c.snapshot.races[0].models.find(m=>m.id==='drfV44c');
 model.rankings=[model.rankings[1],model.rankings[0],model.rankings[2]].map((r,i)=>({...r,rank:i+1}));
 const report=evaluateCurrentReport([c]);
 assert.equal(report.summary.at(-1).id,'drfV44c');
 assert.equal(report.summary.at(-1).wagers.combined12.returned,38);
 assert.equal(report.summary[0].wagers.combined12.returned,0);
 c.snapshot.races[0].models=c.snapshot.races[0].models.filter(m=>m.id!=='drfV44c');
 const missing=evaluateCurrentReport([c]).summary.at(-1);
 assert.equal(missing.wagers.win.races,0);assert.equal(missing.wagers.win.roi,null);
});
