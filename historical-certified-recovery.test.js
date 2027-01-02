import test from 'node:test';import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {projectCertifiedRecovery,validateCertifiedRecoveryPlan,mergeCertifiedRecoveryPlan,confirmedNonRunKeys} from './historical-certified-recovery.js';
const snapshot={track:'Aqueduct',date:'2026-01-01',capturedAt:'2026-01-02T00:00:00Z',sources:[{name:'PP.pdf'}],races:[{race:{number:1,distance:'6F'}},{race:{number:2,distance:'8F'}}]};
const a={snapshot,officials:{}},b={snapshot:{...snapshot,capturedAt:'2026-01-03T00:00:00Z'},officials:{1:{verified:true,sourceRef:'chart.pdf'}}};
const sel=(r,n)=>({...r.snapshot,races:undefined,race:r.snapshot.races.find(q=>q.race.number===n)});
const plan={rules:[{type:'SUPERSEDE',target:sel(a,1),anchor:sel(b,1),official:b.officials[1]},{type:'DISTANCE',target:sel(a,2),newDistance:'8.5F'}],nonRun:[]};
test('projection is exact, non-destructive, independent of record order',()=>{for(const records of [[a,b],[b,a]]){const saved=JSON.stringify(records);const result=projectCertifiedRecovery(records,plan);assert.equal(JSON.stringify(records),saved);const p=result.find(r=>r.snapshot.capturedAt===a.snapshot.capturedAt);assert.deepEqual(p.snapshot.races,[{race:{number:2,distance:'8.5F'}}]);assert.deepEqual(result.find(r=>r.snapshot.capturedAt===b.snapshot.capturedAt),b);}});
test('changed target, missing anchor or a changed official fails closed',()=>{assert.throws(()=>projectCertifiedRecovery([a],plan),/anchor/);const altered=structuredClone(a);altered.snapshot.races[0].race.distance='7F';assert.throws(()=>projectCertifiedRecovery([altered,b],plan),/missing or changed/);const changed=structuredClone(b);changed.officials[1].sourceRef='other';assert.throws(()=>projectCertifiedRecovery([a,changed],plan),/anchor/);});
test('does not mask any new verified result',()=>{const altered={...a,officials:{1:{verified:true}}};assert.throws(()=>projectCertifiedRecovery([altered,b],plan),/missing or changed/);});
test('cannot import arbitrary plan or overwrite stored plan',async()=>{assert.equal(await validateCertifiedRecoveryPlan(null,webcrypto),null);await assert.rejects(()=>validateCertifiedRecoveryPlan({schema:'nyra-certified-recovery-plan-v1',rules:[],nonRun:[]},webcrypto),/Unrecognized/);assert.equal(mergeCertifiedRecoveryPlan(plan,null),plan);assert.throws(()=>mergeCertifiedRecoveryPlan(plan,{rules:[]}),/conflict/);});
test('non-run exclusion requires retained chart proof and never masks a verified result',()=>{const d={track:'Aqueduct',date:'2026-01-01',race:1,sourceSha256:'a',parserPending:{reason:'cancelled'}};const p={nonRun:[d]},chart={sha256:'a',parsed:{pending:[{race:1,date:d.date,reason:'cancelled'}]}};assert.equal(confirmedNonRunKeys([a],[chart],p).size,1);assert.equal(confirmedNonRunKeys([a],[],p).size,0);assert.equal(confirmedNonRunKeys([a,b],[chart],p).size,0);});


test('database export and compact round-trip retain the stored recovery plan and chart metadata',async()=>{
 const {downloadEvidenceData,compactEvidenceBackup,expandEvidenceBackup}=await import('./historical-evidence-storage.js');
 const previous=globalThis.indexedDB;
 const charts=[{sha256:'fixture-chart-sha'}],storedPlan={schema:'nyra-certified-recovery-plan-v1',rules:[],nonRun:[]};
 try{
  for(const plan of [storedPlan,null]){
   const values={records:[],pendingCharts:charts,recoveryPlan:plan},requested=[];
   globalThis.indexedDB={open(){
    const q={};
    queueMicrotask(()=>{q.result={close(){},transaction(){
     const t={objectStore(){return {get(key){requested.push(key);return {result:values[key]};}};}};
     queueMicrotask(()=>t.oncomplete());return t;
    }};q.onsuccess();});
    return q;
   }};
   const backup=await downloadEvidenceData();
   assert.deepEqual(requested,['records','pendingCharts','recoveryPlan','coupledReviews']);
   assert.deepEqual(backup.pendingCharts,charts);
   assert.deepEqual(backup.recoveryPlan,plan??undefined);
   assert.deepEqual(expandEvidenceBackup(compactEvidenceBackup(backup)),backup);
  }
 }finally{if(previous===undefined)delete globalThis.indexedDB;else globalThis.indexedDB=previous;}
});

test('official NYRA cancellation dates classify precisely the 24 stored races without changing backups',()=>{
 const card=(track,date,numbers,officials={})=>({snapshot:{track,date,races:numbers.map(number=>({race:{number}}))},officials});
 const all=Array.from({length:10},(_,i)=>i+1);
 const records=[card('Aqueduct','2025-11-30',all),card('Aqueduct','2025-12-14',all),card('Aqueduct','2026-02-22',all),card('Belmont Park','2025-11-30',all),card('Aqueduct','2025-11-29',all)];
 const expected=new Set([['2025-11-30',2,9],['2025-12-14',1,8],['2026-02-22',1,8]].flatMap(([date,start,end])=>Array.from({length:end-start+1},(_,i)=>JSON.stringify(['Aqueduct',date,i+start]))));
 const original=JSON.stringify(records);
 for(const recovery of [null,plan]){
  assert.deepEqual(confirmedNonRunKeys(records,[],recovery),expected);
  assert.equal(JSON.stringify(records),original);
 }
 assert.equal(confirmedNonRunKeys([],[],null).size,0);
 assert.equal(confirmedNonRunKeys([card('Aqueduct','2025-11-30',[1,10])],[],null).size,0);
 assert.equal(confirmedNonRunKeys([card('Aqueduct','2025-11-30',[2])],[],null).size,1);
 assert.equal(confirmedNonRunKeys([card('Aqueduct','2025-11-30',[2]),card('Aqueduct','2025-11-30',[2])],[],null).size,1);
});
test('new cancellation classification never overrides later verified result or chart',()=>{
 const record={snapshot:{track:'Aqueduct',date:'2025-11-30',races:[{race:{number:2}},{race:{number:3}},{race:{number:4}}]},officials:{}};
 const next={...record,officials:{2:{verified:true}}};
 const chart={parsed:{races:[{track:'AQUED / UCT',date:'2025-11-30',race:3,verified:true},{track:'AQUEDUCT',date:'2025-11-30',race:4,verified:false}]}};
 assert.deepEqual(confirmedNonRunKeys([record,next],[chart],null),new Set([JSON.stringify(['Aqueduct','2025-11-30',4])]));
 assert.equal(confirmedNonRunKeys([record],[{parsed:{races:[{track:'Belmont Park',date:'2025-11-30',race:3,verified:true}]}}],null).size,3);
});
test('existing IndexedDB inventory reader automatically uses the new cancellation classification',async()=>{
 const {readConfirmedNonRunKeys}=await import('./historical-evidence-storage.js');
 const previous=globalThis.indexedDB;
 const records=[{snapshot:{track:'Aqueduct',date:'2026-02-22',races:[{race:{number:1}}]},officials:{}}];
 const values={records,pendingCharts:[],recoveryPlan:null};
 try{
  globalThis.indexedDB={open(){
   const q={};
   queueMicrotask(()=>{q.result={close(){},transaction(){
    const t={objectStore(){return {get(key){return {result:values[key]};}};}};
    queueMicrotask(()=>t.oncomplete());return t;
   }};q.onsuccess();});
   return q;
  }};
  assert.deepEqual(await readConfirmedNonRunKeys(),new Set([JSON.stringify(['Aqueduct','2026-02-22',1])]));
 }finally{if(previous===undefined)delete globalThis.indexedDB;else globalThis.indexedDB=previous;}
});

test('Kentucky Downs September 3 shortened card classifies only stored races 8–11; verified evidence wins',()=>{
 const card=(track,date,numbers,officials={})=>({snapshot:{track,date,races:numbers.map(number=>({race:{number}}))},officials});
 const numbers=Array.from({length:12},(_,i)=>i+1),date='2026-09-03';
 const records=[card('Kentucky Downs',date,numbers),card('Kentucky Downs','2026-09-04',numbers),card('Churchill Downs',date,numbers)];
 const key=n=>JSON.stringify(['Kentucky Downs',date,n]);
 const original=JSON.stringify(records);
 assert.deepEqual(confirmedNonRunKeys(records,[],null),new Set([8,9,10,11].map(key)));
 assert.equal(JSON.stringify(records),original);
 assert.equal(confirmedNonRunKeys([],[],null).size,0);
 const official=card('KENTUCKY DOWNS',date,[8],{8:{verified:true}});
 const chart={parsed:{races:[{track:'KENTUCKY / DOWNS',date,race:9,verified:true},{track:'Kentucky Downs',date,race:10,verified:false}]}};
 assert.deepEqual(confirmedNonRunKeys([...records,official],[chart],null),new Set([10,11].map(key)));
});

