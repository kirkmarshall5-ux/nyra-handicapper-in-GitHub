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
   assert.deepEqual(requested,['records','pendingCharts','recoveryPlan']);
   assert.deepEqual(backup.pendingCharts,charts);
   assert.deepEqual(backup.recoveryPlan,plan??undefined);
   assert.deepEqual(expandEvidenceBackup(compactEvidenceBackup(backup)),backup);
  }
 }finally{if(previous===undefined)delete globalThis.indexedDB;else globalThis.indexedDB=previous;}
});
