import test from 'node:test';
import assert from 'node:assert/strict';
import {downloadEvidenceData,compactEvidenceBackup,expandEvidenceBackup} from './historical-evidence-storage.js';
// Minimal read-only IndexedDB transaction double checks which keys are read.
// Browser persistence was separately exercised on the certified preview.
test('database backup reads recovery plan and charts in the same transaction',async()=>{
 const plan={schema:'nyra-certified-recovery-plan-v1',rules:[],nonRun:[]};
 const chart={file:'chart.pdf'},data={records:[],pendingCharts:[chart],recoveryPlan:plan};
 const called=[];const prior=globalThis.indexedDB;
 globalThis.indexedDB={open(){const q={};queueMicrotask(()=>{q.result={close(){},transaction(){const tx={objectStore(){return {get(k){called.push(k);return {result:data[k]};}}}};queueMicrotask(()=>tx.oncomplete());return tx;}};q.onsuccess();});return q;}};
 try{const b=await downloadEvidenceData();assert.deepEqual(called,['records','pendingCharts','recoveryPlan']);assert.deepEqual(b.recoveryPlan,plan);assert.deepEqual(b.pendingCharts,[chart]);assert.deepEqual(expandEvidenceBackup(compactEvidenceBackup(b)),b);}
 finally{globalThis.indexedDB=prior;}
});
