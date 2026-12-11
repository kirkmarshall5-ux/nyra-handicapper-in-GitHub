import {mergePendingCharts} from './historical-pending-charts.js';
import {readArchive} from './historical-archive.js';
import {mergeEvidence,exportEvidence,restoreEvidence} from './historical-archive-evidence.js';
const DB='nyra-historical-evidence-v1';
// IndexedDB structured cloning preserves shared object references. Intern only
// byte-identical parsed PP inputs; keep the existing record and backup schema.
export function internPendingInputs(records){
 const pool=new Map();
 return records.map(record=>{
  if(!record.pendingInputs)return record;
  return {...record,pendingInputs:record.pendingInputs.map(input=>{
   const fingerprint=JSON.stringify(input);
   if(pool.has(fingerprint))return pool.get(fingerprint);
   pool.set(fingerprint,input);
   return input;
  })};
 });
}

function open(){
 return new Promise((resolve,reject)=>{
  const q=indexedDB.open(DB,1);
  q.onupgradeneeded=()=>q.result.createObjectStore('evidence');
  q.onsuccess=()=>resolve(q.result);
  q.onerror=()=>reject(q.error);
  q.onblocked=()=>reject(Error('Evidence database blocked'));
 });
}
export async function readEvidence(){
 const d=await open();
 try{return await new Promise((resolve,reject)=>{
  const q=d.transaction('evidence').objectStore('evidence').get('records');
  q.onsuccess=()=>resolve(q.result||[]);q.onerror=()=>reject(q.error);
 });}finally{d.close();}
}
export async function appendEvidence(incoming,{rejectNewConflicts=false}={}){
 const d=await open();
 try{return await new Promise((resolve,reject)=>{
  const t=d.transaction('evidence','readwrite'),s=t.objectStore('evidence'),q=s.get('records');
  let result,error,changed=false;
  q.onsuccess=()=>{try{const existing=q.result||[];result=mergeEvidence(existing,incoming);if(rejectNewConflicts){const prior=new Set(mergeEvidence(existing,[]).conflicts.map(x=>JSON.stringify(x)));if(result.conflicts.some(x=>!prior.has(JSON.stringify(x))))throw Error('Recovery would introduce a new conflict; no records saved');}changed=JSON.stringify(existing)!==JSON.stringify(result.records);if(changed)s.put(internPendingInputs(result.records),'records');}catch(e){error=e;t.abort();}};
  t.oncomplete=()=>{resolve(result);if(changed&&typeof window!=='undefined')window.dispatchEvent(new Event('historical-evidence-changed'));};
  t.onabort=()=>reject(error||t.error||Error('Evidence transaction aborted'));
  t.onerror=()=>reject(t.error||Error('Evidence transaction failed'));
 });}finally{d.close();}
}
export async function migrateLegacyEvidence({explicit=false}={}){
 // After a complete restore, legacy evidence is retained but never auto-merged.
 const legacy=await readArchive();
 const d=await open();
 try{return await new Promise((resolve,reject)=>{
  const t=d.transaction('evidence','readwrite'),s=t.objectStore('evidence');
  const records=s.get('records'),restored=s.get('completeRestoreApplied');
  let result,error,changed=false;
  restored.onsuccess=()=>{try{
   const existing=records.result||[];
   result=mergeEvidence(existing,restored.result&&!explicit?[]:legacy);
   changed=JSON.stringify(existing)!==JSON.stringify(result.records);
   if(changed)s.put(internPendingInputs(result.records),'records');
  }catch(e){error=e;t.abort();}};
  t.oncomplete=()=>{resolve(result);if(changed&&typeof window!=='undefined')window.dispatchEvent(new Event('historical-evidence-changed'));};
  t.onabort=()=>reject(error||t.error||Error('Legacy migration aborted'));
  t.onerror=event=>{error=error||event.target?.error||t.error;};
 });}finally{d.close();}
}
export async function downloadEvidenceData(){return {...exportEvidence(await readEvidence()),pendingCharts:await readPendingCharts()};}
export async function importEvidenceData(backup,{replace=false}={}){
 const validated=restoreEvidence([],backup);
 const charts=mergePendingCharts([],backup.pendingCharts??[]);
 const d=await open();
 try{return await new Promise((resolve,reject)=>{
  const t=d.transaction('evidence','readwrite'),s=t.objectStore('evidence');
  const evidence=s.get('records'),pending=s.get('pendingCharts');
  let result,error,changed=false;
  pending.onsuccess=()=>{try{
   const existing=evidence.result||[];
   if(replace&&(!validated.records.length||validated.conflicts.length))throw Error('Replacement requires a nonempty conflict-free backup');
   result=replace?validated:mergeEvidence(existing,validated.records);
   const mergedCharts=replace?charts:mergePendingCharts(pending.result||[],charts);
   if(replace){s.put({...exportEvidence(existing),pendingCharts:pending.result||[]},'preReplacementBackup');s.put(true,'completeRestoreApplied');}
   changed=JSON.stringify(existing)!==JSON.stringify(result.records);
   if(changed)s.put(internPendingInputs(result.records),'records');
   s.put(mergedCharts,'pendingCharts');
  }catch(e){error=e;t.abort();}};
  t.oncomplete=()=>{resolve(result);if((changed||replace)&&typeof window!=='undefined')window.dispatchEvent(new Event('historical-evidence-changed'));};
  t.onabort=()=>reject(error||t.error||Error('Backup restore transaction aborted'));
  t.onerror=event=>{error=error||event.target?.error||t.error||Error('Backup restore transaction failed');};
 });}finally{d.close();}
}

export async function readPendingCharts(){
 const d=await open();
 try{return await new Promise((resolve,reject)=>{
  const q=d.transaction('evidence').objectStore('evidence').get('pendingCharts');
  q.onsuccess=()=>resolve(q.result||[]);q.onerror=()=>reject(q.error);
 });}finally{d.close();}
}
export async function appendPendingCharts(incoming){
 const d=await open();
 try{return await new Promise((resolve,reject)=>{
  const t=d.transaction('evidence','readwrite'),s=t.objectStore('evidence'),q=s.get('pendingCharts');
  let records,error;
  q.onsuccess=()=>{try{records=mergePendingCharts(q.result||[],incoming);s.put(records,'pendingCharts');}catch(e){error=e;t.abort();}};
  t.oncomplete=()=>resolve(records);
  t.onabort=()=>reject(error||t.error||Error('Chart evidence transaction aborted'));
  t.onerror=()=>reject(t.error||Error('Chart evidence transaction failed'));
 });}finally{d.close();}
}
