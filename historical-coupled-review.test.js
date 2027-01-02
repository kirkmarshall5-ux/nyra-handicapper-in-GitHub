import test from 'node:test';import assert from 'node:assert/strict';
import {mergeCoupledReviews,simulateCoupledArchive,coupledReviewsFromBackup,COUPLED_REVIEW_SCHEMA} from './historical-coupled-review.js';
import {INTEREST_RANK_BASIS} from './coupled-interest-research.js';
import {compactEvidenceBackup,expandEvidenceBackup,importEvidenceData,downloadEvidenceData,appendPendingCharts,appendEvidence} from './historical-evidence-storage.js';
const clone=structuredClone;
function fixture(){
 const field=[{n:'1',name:'Synthetic Alpha'},{n:'1A',name:'Synthetic Bravo'},{n:'2',name:'Synthetic Charlie'},{n:'3',name:'Synthetic Delta'}];
 const id={track:'Synthetic Test Track',date:'2026-01-01',race:1};
 const review={...id,schema:'nyra-coupled-paid-result-review-v1',reviewState:'REVIEWED_RESEARCH_ONLY',paidOrderKind:'STANDARD_DISTINCT_TOP_TWO_INTERESTS',verified:false,surface:'Dirt',distance:'6F',field,finish:['2','1','1A','3'],interestMap:{'1':'1','1A':'1','2':'2','3':'3'},paidOrder:['2','1'],exactaPair:['2','1'],win2:8.2,place2:{1:4.6,2:3.8},exactaPay:32.6,exactaBase:1,chartProof:{kind:'OFFICIAL_RESULT_CHART',sourceRef:'chart.pdf',sha256:'a'.repeat(64),locator:'synthetic page 1'},interestProof:{kind:'OFFICIAL_FINAL_TOTE',sourceRef:'tote.pdf',sha256:'b'.repeat(64),locator:'synthetic final-tote proof'}};
 const chart={file:'chart.pdf',sha256:'a'.repeat(64),parsed:{identities:[id],races:[],pending:[{...id,reason:'Coupled starter hold',coupledStarterEvidence:{schema:'nyra-coupled-starter-hold-v1',status:'REVIEW_ONLY',starterField:field,sourcePages:[1]}}]}};
 const model={id:'testModel',model_id:'locked-test-v1',available:true,decision:'RATEABLE',rankings:[field[1],field[0],field[2],field[3]].map((h,i)=>({...h,rank:i+1}))};
 const race={race:{track:id.track,date:id.date,number:id.race,surface:'Dirt',distance:'6F'},field,models:[model]};
 const entry={schema:COUPLED_REVIEW_SCHEMA,scope:'RETROSPECTIVE_RESEARCH_ONLY',verified:false,review,replay:{scope:'FINAL_FIELD_RETROSPECTIVE_REPLAY',source:{filename:'pp.pdf',sha256:'c'.repeat(64),parserVersion:'test-parser-v1'},runtimeRevision:'test-runtime',race}};
 return {schema:'nyra-historical-archive-evidence-v1',records:[],pendingCharts:[chart],coupledReviews:[entry]};
}
const opts={rankBasis:INTEREST_RANK_BASIS};
test('legacy backup stays unchanged; optional reviewed metadata is compact-compatible',()=>{
 const legacy={schema:'nyra-historical-archive-evidence-v1',records:[],pendingCharts:[]};
 assert.deepEqual(coupledReviewsFromBackup(legacy),[]);
 assert.deepEqual(expandEvidenceBackup(compactEvidenceBackup(legacy)),legacy);
 const f=fixture();assert.deepEqual(expandEvidenceBackup(compactEvidenceBackup(f)),f);
 assert.deepEqual(coupledReviewsFromBackup(f),f.coupledReviews);
});
test('deduplicate identical review, preserve source, reject changed amounts, rank order and archive collision',()=>{
 const f=fixture(),e=f.coupledReviews,context={records:f.records,pendingCharts:f.pendingCharts};
 const dup=mergeCoupledReviews(e,clone(e),context);assert.deepEqual(dup,e);assert.notEqual(dup[0],e[0]);
 const modified=clone(e);modified[0].review.exactaPay+=1;assert.throws(()=>mergeCoupledReviews(e,modified,context),/Conflicting coupled review/);
 const rankChange=clone(e);rankChange[0].replay.race.models[0].rankings.reverse();assert.throws(()=>mergeCoupledReviews(e,rankChange,context),/Conflicting coupled review/);
 let records=[{snapshot:{track:'SYNTHETIC TEST TRACK',date:'2026-01-01'},officials:{1:{verified:true}}}];
 assert.throws(()=>mergeCoupledReviews(e,[],{...context,records}),/overlaps verified ordinary/);
 const extra={...f.pendingCharts[0],sha256:'d'.repeat(64),parsed:{...f.pendingCharts[0].parsed,races:[{track:'Synthetic Test Track',date:'2026-01-01',race:1,verified:true}],pending:[]}};
 assert.throws(()=>mergeCoupledReviews(e,[],{...context,pendingCharts:[...context.pendingCharts,extra]}),/overlaps verified ordinary/);
});
test('source and provenance are mandatory, speculative or unsupported result never admitted',()=>{
 for(const mutate of [f=>f.pendingCharts=[],f=>f.coupledReviews[0].verified=true,f=>f.coupledReviews[0].review.verified=true,f=>f.coupledReviews[0].review.interestProof.kind='BRISNET_PP',f=>f.coupledReviews[0].review.interestMap['1A']='2',f=>f.coupledReviews[0].replay.scope='PRE_RACE',f=>f.coupledReviews[0].replay.source.sha256='bad',f=>f.coupledReviews[0].replay.race.field.pop()]){
  const f=fixture();mutate(f);assert.throws(()=>coupledReviewsFromBackup(f));
 }
});
test('review simulator requires opt-in and separates physical finishing ranks from distinct ranks and cash',()=>{
 const f=fixture();assert.throws(()=>simulateCoupledArchive(f,{place:2}),/rank basis/);
 const row=simulateCoupledArchive(f,{place:2},opts)[0];
 assert.equal(row.reviewOnly,true);assert.deepEqual(row.physicalFinish,['2','1','1A','3']);assert.deepEqual(row.paidOrder,['2','1']);
 const result=row.rows[0];assert.equal(result.returned,4.6);assert.equal(result.firstChoiceWinner,false);assert.equal(result.included,undefined);assert.deepEqual(result.interestProjection.map(x=>x.interest),['1','2','3']);
 const exacta=simulateCoupledArchive(f,{exacta:2,tickets:[[2,1]]},opts)[0].rows[0];assert.equal(exacta.returned,65.2);
 const hold=simulateCoupledArchive(f,{exacta:2,tickets:[[1,4]]},opts)[0].rows[0];assert.equal(hold.status,'WITHHELD');assert.equal(hold.stake,0);
 delete f.coupledReviews[0].replay;assert.deepEqual(simulateCoupledArchive(f,{win:2},opts)[0].rows,[]);
});
// Transaction mock schedules IndexedDB reads in request order and commits
// only successful writes; tests exercise real storage callbacks, not a live DB.
function fakeDB(){
 const data=new Map(),names=[];
 const indexedDB={open(){
  const request={};
  queueMicrotask(()=>{request.result={close(){},transaction(name,mode){
   const writes=new Map(),pending=[];let aborted=false;
   const t={error:null,abort(){aborted=true;queueMicrotask(()=>t.onabort?.());},objectStore(){return {
    get(k){const q={result:undefined};pending.push(()=>{q.result=clone(data.get(k));q.onsuccess?.();});return q;},
    put(v,k){if(mode!=='readwrite')throw Error('read only');writes.set(k,clone(v));}
   };}};
   queueMicrotask(()=>{for(const step of pending){if(aborted)break;step();}if(!aborted){for(const [k,v] of writes)data.set(k,v);t.oncomplete?.();}});
   return t;
  }};request.onsuccess?.();});return request;
 }};return {indexedDB,data};
}
test('database import, export, duplicate, legacy restore, conflict rollback and chart collision use one transaction',async()=>{
 const old=globalThis.indexedDB,{indexedDB,data}=fakeDB();globalThis.indexedDB=indexedDB;
 try{
  const f=fixture();await importEvidenceData(f);assert.deepEqual(data.get('coupledReviews'),f.coupledReviews);
  const backup=await downloadEvidenceData();assert.deepEqual(backup.coupledReviews,f.coupledReviews);
  await importEvidenceData(compactEvidenceBackup(f));assert.equal(data.get('coupledReviews').length,1);
  await importEvidenceData({schema:f.schema,records:[],pendingCharts:[]});assert.deepEqual((await downloadEvidenceData()).coupledReviews,f.coupledReviews);
  const conflict=clone(f);conflict.coupledReviews[0].review.exactaPay+=1;
  await assert.rejects(()=>importEvidenceData(conflict),/Conflicting coupled review/);
  assert.deepEqual(data.get('coupledReviews'),f.coupledReviews);assert.deepEqual(data.get('pendingCharts'),f.pendingCharts);
  const extra={...f.pendingCharts[0],sha256:'d'.repeat(64),parsed:{...f.pendingCharts[0].parsed,races:[{track:'Synthetic Test Track',date:'2026-01-01',race:1,verified:true}],pending:[]}};
  await assert.rejects(()=>appendPendingCharts([extra]),/overlaps verified ordinary/);
  assert.deepEqual(data.get('pendingCharts'),f.pendingCharts);
 }finally{if(old===undefined)delete globalThis.indexedDB;else globalThis.indexedDB=old;}
});
