import {summarizeHistoricalConflicts} from './historical-conflict-summary.js';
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
// Missing revision on a legacy database means derived caches cannot be reused.
// Initialize legacy revisions without rewriting the historical records.
export async function ensureEvidenceRevision(){
 const d=await open();
 try{return await new Promise((resolve,reject)=>{
  const t=d.transaction('evidence','readwrite'),s=t.objectStore('evidence'),q=s.get('recordsRevision');
  let revision;
  q.onsuccess=()=>{revision=typeof q.result==='string'&&q.result?q.result:crypto.randomUUID();if(revision!==q.result)s.put(revision,'recordsRevision');};
  t.oncomplete=()=>resolve(revision);
  t.onerror=()=>reject(t.error||Error('Revision initialization failed'));
  t.onabort=()=>reject(t.error||Error('Revision initialization aborted'));
 });}finally{d.close();}
}
export async function readEvidenceRevision(){
 const d=await open();
 try{return await new Promise((resolve,reject)=>{
  const q=d.transaction('evidence').objectStore('evidence').get('recordsRevision');
  q.onsuccess=()=>resolve(typeof q.result==='string'?q.result:null);
  q.onerror=()=>reject(q.error);
 });}finally{d.close();}
}
// Read the revision and records from one consistent IndexedDB transaction.
export async function readEvidenceSnapshot(){
 const d=await open();
 try{return await new Promise((resolve,reject)=>{
  const t=d.transaction('evidence'),s=t.objectStore('evidence');
  const records=s.get('records'),revision=s.get('recordsRevision');
  t.oncomplete=()=>resolve({records:records.result||[],revision:typeof revision.result==='string'?revision.result:null});
  t.onerror=()=>reject(t.error||Error('Evidence snapshot read failed'));
  t.onabort=()=>reject(t.error||Error('Evidence snapshot read aborted'));
 });}finally{d.close();}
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
  q.onsuccess=()=>{try{const existing=q.result||[];result=mergeEvidence(existing,incoming);if(rejectNewConflicts){const prior=new Set(mergeEvidence(existing,[]).conflicts.map(x=>JSON.stringify(x)));if(result.conflicts.some(x=>!prior.has(JSON.stringify(x))))throw Error('Recovery would introduce a new conflict; no records saved');}result.previousRecordCount=existing.length;changed=existing.length!==result.records.length||JSON.stringify(existing)!==JSON.stringify(result.records);if(changed){s.put(internPendingInputs(result.records),'records');s.put(crypto.randomUUID(),'recordsRevision');}s.put(summarizeHistoricalConflicts(result.conflicts),'conflictSummary');}catch(e){error=e;t.abort();}};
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
   if(changed){s.put(internPendingInputs(result.records),'records');s.put(crypto.randomUUID(),'recordsRevision');}s.put(summarizeHistoricalConflicts(result.conflicts),'conflictSummary');
  }catch(e){error=e;t.abort();}};
  t.oncomplete=()=>{resolve(result);if(changed&&typeof window!=='undefined')window.dispatchEvent(new Event('historical-evidence-changed'));};
  t.onabort=()=>reject(error||t.error||Error('Legacy migration aborted'));
  t.onerror=event=>{error=error||event.target?.error||t.error;};
 });}finally{d.close();}
}
export async function downloadEvidenceData(){return {...exportEvidence(await readEvidence()),pendingCharts:await readPendingCharts()};}
// Optional compact transport; legacy backups remain the default.
export function compactEvidenceBackup(backup){
 const pool=[],keys=new Map();
 const records=backup.records.map(record=>{
  if(!record.pendingInputs)return record;
  const {pendingInputs,...rest}=record;
  return {...rest,pendingInputRefs:pendingInputs.map(input=>{
   const key=JSON.stringify(input);
   if(!keys.has(key)){keys.set(key,pool.length);pool.push(input);}
   return keys.get(key);
  })};
 });
 return {...backup,schema:'nyra-historical-archive-compact-v1',records,ppInputs:pool};
}
export function expandEvidenceBackup(backup){
 if(backup?.schema!=='nyra-historical-archive-compact-v1')return backup;
 if(!Array.isArray(backup.records)||!Array.isArray(backup.ppInputs))throw Error('Invalid compact backup');
 const {ppInputs,...rest}=backup;
 const records=backup.records.map(record=>{
  if(Object.hasOwn(record,'pendingInputs'))throw Error('Ambiguous compact PP inputs');
  if(!Object.hasOwn(record,'pendingInputRefs'))return record;
  const {pendingInputRefs,...entry}=record;
  if(!Array.isArray(pendingInputRefs)||!pendingInputRefs.length||pendingInputRefs.some(i=>!Number.isInteger(i)||i<0||i>=ppInputs.length))throw Error('Invalid compact PP reference');
  return {...entry,pendingInputs:pendingInputRefs.map(i=>ppInputs[i])};
 });
 return {...rest,schema:'nyra-historical-archive-evidence-v1',records};
}
export async function importEvidenceData(backup,{replace=false}={}){
 backup=expandEvidenceBackup(backup);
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
   if(changed){s.put(internPendingInputs(result.records),'records');s.put(crypto.randomUUID(),'recordsRevision');}s.put(summarizeHistoricalConflicts(result.conflicts),'conflictSummary');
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

// Read only the small diagnostic projection, never the raw PP archive.
export async function readConflictSummary(){
 const d=await open();
 try{return await new Promise((resolve,reject)=>{
  const q=d.transaction('evidence').objectStore('evidence').get('conflictSummary');
  q.onsuccess=()=>resolve(q.result??null);q.onerror=()=>reject(q.error);
 });}finally{d.close();}
}
