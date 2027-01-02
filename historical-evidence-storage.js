import {validateCertifiedRecoveryPlan,mergeCertifiedRecoveryPlan,projectCertifiedRecovery,confirmedNonRunKeys} from './historical-certified-recovery.js';
import {summarizeHistoricalConflicts} from './historical-conflict-summary.js';
import {mergePendingCharts} from './historical-pending-charts.js';
import {mergeCoupledReviews} from './historical-coupled-review.js';
import {readArchive} from './historical-archive.js';
import {mergeEvidence,exportEvidence,restoreEvidence} from './historical-archive-evidence.js';
const DB='nyra-historical-evidence-v1';
// The records originate from IndexedDB or an owned import, never external mutable caller state.
const analyzed=(records,plan)=>mergeEvidence(plan?projectCertifiedRecovery(records,plan):records,[],{reuseOwnedRecords:true});
function recordsEqual(a,b){
 if(a.length!==b.length)return false;
 const same=(x,y)=>x===y||JSON.stringify(x)===JSON.stringify(y);
 return a.every((r,i)=>{
  const other=b[i],x=r.pendingInputs??null,y=other.pendingInputs??null;
  return same(r.snapshot,other.snapshot)&&same(r.officials||{},other.officials||{})&&
   (x===y||x!==null&&y!==null&&x.length===y.length&&x.every((input,j)=>same(input,y[j])));
 });
}
function projectedResult(result,plan){if(!plan)return result;const projected=analyzed(result.records,plan);return {...result,conflicts:projected.conflicts,uniqueRaces:projected.uniqueRaces,uniqueModelVersions:projected.uniqueModelVersions};}
// Compare complete verified evidence, not merely race counts.
export function assertVerifiedPreserved(existing,next){
 const stable=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
 const keys=records=>new Set(records.flatMap(c=>Object.entries(c.officials||{}).filter(([,o])=>o?.verified===true).map(([n,o])=>stable([c.snapshot.track,c.snapshot.date,n,o]))));
 const after=keys(next);
 for(const k of keys(existing))if(!after.has(k))throw Error('Import would remove verified official evidence; use merge instead');
}

// Replacement is only a safe restore if every existing source record is
// retained. A revised projection must not erase an earlier snapshot, parsed PP
// or unverified official. Intern large PP fingerprints once per input.
export function assertAllSourceEvidencePreserved(existing,next){
 const stable=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
 const pool=new Map(),memo=new WeakMap();
 const inputId=input=>{
  if(memo.has(input))return memo.get(input);
  const value=stable(input);if(!pool.has(value))pool.set(value,pool.size);
  const id=pool.get(value);memo.set(input,id);return id;
 };
 const key=record=>stable([record.snapshot,record.officials||{},(record.pendingInputs||[]).map(inputId)]);
 const after=new Set(next.map(key));
 for(const r of existing)if(!after.has(key(r)))throw Error('Restore would remove original historical source evidence; use merge instead');
}

// IndexedDB structured cloning preserves shared object references. Intern only
// byte-identical parsed PP inputs; keep the existing record and backup schema.
export function internPendingInputs(records){
 const pool=new Map(),memo=new WeakMap();
 return records.map(record=>{
  if(!record.pendingInputs)return record;
  return {...record,pendingInputs:record.pendingInputs.map(input=>{
   if(memo.has(input))return memo.get(input);
   const fingerprint=JSON.stringify(input);if(!pool.has(fingerprint))pool.set(fingerprint,input);
   const entry=pool.get(fingerprint);memo.set(input,entry);return entry;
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
  const records=s.get('records'),revision=s.get('recordsRevision'),plan=s.get('recoveryPlan');
  t.oncomplete=()=>{try{resolve({records:projectCertifiedRecovery(records.result||[],plan.result),revision:typeof revision.result==='string'?revision.result:null});}catch(e){reject(e);}};
  t.onerror=()=>reject(t.error||Error('Evidence snapshot read failed'));
  t.onabort=()=>reject(t.error||Error('Evidence snapshot read aborted'));
 });}finally{d.close();}
}
export async function readEvidence(){return (await readEvidenceSnapshot()).records;}
export async function readRawEvidence(){
 const d=await open();
 try{return await new Promise((resolve,reject)=>{
  const q=d.transaction('evidence').objectStore('evidence').get('records');
  q.onsuccess=()=>resolve(q.result||[]);q.onerror=()=>reject(q.error);
 });}finally{d.close();}
}
export async function appendEvidence(incoming,{rejectNewConflicts=false}={}){
 const d=await open();
 try{return await new Promise((resolve,reject)=>{
  const t=d.transaction('evidence','readwrite'),s=t.objectStore('evidence'),q=s.get('records'),plan=s.get('recoveryPlan'),pending=s.get('pendingCharts'),coupled=s.get('coupledReviews');
  let result,error,changed=false;
  coupled.onsuccess=()=>{try{const existing=q.result||[];result=projectedResult(mergeEvidence(existing,incoming),plan.result);if(rejectNewConflicts){const prior=new Set(analyzed(existing,plan.result).conflicts.map(x=>JSON.stringify(x)));if(result.conflicts.some(x=>!prior.has(JSON.stringify(x))))throw Error('Recovery would introduce a new conflict; no records saved');}mergeCoupledReviews(coupled.result||[],[],{records:result.records,pendingCharts:pending.result||[]});result.previousRecordCount=existing.length;changed=!recordsEqual(existing,result.records);if(changed){s.put(internPendingInputs(result.records),'records');s.put(crypto.randomUUID(),'recordsRevision');}s.put(summarizeHistoricalConflicts(result.conflicts),'conflictSummary');}catch(e){error=e;t.abort();}};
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
  const records=s.get('records'),restored=s.get('completeRestoreApplied'),plan=s.get('recoveryPlan'),pending=s.get('pendingCharts'),coupled=s.get('coupledReviews');
  let result,error,changed=false;
  coupled.onsuccess=()=>{try{
   const existing=records.result||[];
   result=projectedResult(mergeEvidence(existing,restored.result&&!explicit?[]:legacy),plan.result);
   mergeCoupledReviews(coupled.result||[],[],{records:result.records,pendingCharts:pending.result||[]});
   changed=!recordsEqual(existing,result.records);
   if(changed){s.put(internPendingInputs(result.records),'records');s.put(crypto.randomUUID(),'recordsRevision');}s.put(summarizeHistoricalConflicts(result.conflicts),'conflictSummary');
  }catch(e){error=e;t.abort();}};
  t.oncomplete=()=>{resolve(result);if(changed&&typeof window!=='undefined')window.dispatchEvent(new Event('historical-evidence-changed'));};
  t.onabort=()=>reject(error||t.error||Error('Legacy migration aborted'));
  t.onerror=event=>{error=error||event.target?.error||t.error;};
 });}finally{d.close();}
}
export async function downloadEvidenceData(){
 const d=await open();
 try{return await new Promise((resolve,reject)=>{
 const t=d.transaction('evidence'),s=t.objectStore('evidence'),r=s.get('records'),p=s.get('pendingCharts'),plan=s.get('recoveryPlan'),coupled=s.get('coupledReviews');
 // Export the immutable records and the same certified projection metadata in one transaction.
 t.oncomplete=()=>{try{resolve({...exportEvidence(r.result||[]),pendingCharts:p.result||[],...(coupled.result?.length?{coupledReviews:coupled.result}:{}),...(plan.result?{recoveryPlan:plan.result}:{})});}catch(e){reject(e);}};
 t.onabort=()=>reject(t.error||Error('Backup read aborted'));t.onerror=()=>reject(t.error||Error('Backup read failed'));
 });}finally{d.close();}
}
// Optional compact transport; legacy backups remain the default.
export function compactEvidenceBackup(backup){
 const pool=[],keys=new Map(),memo=new WeakMap();
 const records=backup.records.map(record=>{
  if(!record.pendingInputs)return record;
  const {pendingInputs,...rest}=record;
  return {...rest,pendingInputRefs:pendingInputs.map(input=>{
   if(memo.has(input))return memo.get(input);
   const key=JSON.stringify(input);
   if(!keys.has(key)){keys.set(key,pool.length);pool.push(input);}
   const i=keys.get(key);memo.set(input,i);return i;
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
 const incomingPlan=await validateCertifiedRecoveryPlan(backup.recoveryPlan);
 const validated=restoreEvidence([],backup);
 const charts=mergePendingCharts([],backup.pendingCharts??[]);
 const d=await open();
 try{return await new Promise((resolve,reject)=>{
  const t=d.transaction('evidence','readwrite'),s=t.objectStore('evidence');
  const evidence=s.get('records'),pending=s.get('pendingCharts'),storedPlan=s.get('recoveryPlan'),coupled=s.get('coupledReviews');
  let result,error,changed=false;
  coupled.onsuccess=()=>{try{
   const existing=evidence.result||[],plan=mergeCertifiedRecoveryPlan(storedPlan.result,incomingPlan);
   if(replace&&storedPlan.result&&!incomingPlan)throw Error('Replacement backup lacks certified recovery plan; use merge instead');
   result=projectedResult(replace?validated:mergeEvidence(existing,validated.records,{reuseOwnedRecords:true}),plan);
   if(replace&&(!result.records.length||result.conflicts.length))throw Error('Replacement requires a nonempty conflict-free backup');
   if(incomingPlan&&result.conflicts.length)throw Error('Certified recovery would introduce unresolved conflicts; database preserved');
   assertVerifiedPreserved(existing,result.records);
   if(replace)assertAllSourceEvidencePreserved(existing,result.records);
   const mergedCharts=mergePendingCharts(pending.result||[],charts);
   const mergedCoupled=mergeCoupledReviews(coupled.result||[],Object.hasOwn(backup,'coupledReviews')?backup.coupledReviews:[],{records:result.records,pendingCharts:mergedCharts});
   if(mergedCoupled.length)s.put(mergedCoupled,'coupledReviews');
   result.coupledReviewCount=mergedCoupled.length;
   if(replace){s.put({...exportEvidence(existing),pendingCharts:pending.result||[],...(coupled.result?.length?{coupledReviews:coupled.result}:{}),...(storedPlan.result?{recoveryPlan:storedPlan.result}:{})},'preReplacementBackup');s.put(true,'completeRestoreApplied');}
   if(plan){for(const d of plan.nonRun)if(!mergedCharts.some(c=>c.sha256===d.sourceSha256))throw Error('Certified non-run chart evidence missing');s.put(plan,'recoveryPlan');}
   changed=!recordsEqual(existing,result.records)||!!incomingPlan&&!storedPlan.result;
   if(changed){s.put(result.records,'records');s.put(crypto.randomUUID(),'recordsRevision');}s.put(summarizeHistoricalConflicts(result.conflicts),'conflictSummary');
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
  const t=d.transaction('evidence','readwrite'),s=t.objectStore('evidence'),q=s.get('pendingCharts'),coupled=s.get('coupledReviews');
  let records,error;
  const store=raw=>{try{records=mergePendingCharts(q.result||[],incoming);mergeCoupledReviews(coupled.result||[],[],{records:raw,pendingCharts:records});s.put(records,'pendingCharts');}catch(e){error=e;t.abort();}};
  // Existing reviews were already checked against immutable raw records at
  // admission. This path only changes charts; never load the full PP archive.
  coupled.onsuccess=()=>store([]);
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

export async function readConfirmedNonRunKeys(){
 const d=await open();try{return await new Promise((resolve,reject)=>{const t=d.transaction('evidence'),s=t.objectStore('evidence'),r=s.get('records'),p=s.get('pendingCharts'),plan=s.get('recoveryPlan');t.oncomplete=()=>{try{resolve(confirmedNonRunKeys(r.result||[],p.result||[],plan.result));}catch(e){reject(e);}};t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('Non-run inventory read aborted'));});}finally{d.close();}
}

