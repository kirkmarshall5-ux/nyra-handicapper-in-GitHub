// Independent research backup; no writes to the Handicapper's historical store.
import {expandEvidenceBackup} from './historical-evidence-storage.js';
import {validateCertifiedRecoveryPlan,projectCertifiedRecovery} from './historical-certified-recovery.js';
import {mergeEvidence} from './historical-archive-evidence.js';
import {projectRecoveredCA2} from './ca2-key3-archive.js';
import {auditVerticalPayouts} from './research-exotic-payout-audit.js';
const DB='nyra-roi-research-archive-v1',STORE='research',KEY='backup';
export async function prepareResearchArchive(blob){
 if(!blob||typeof blob.text!=='function'||blob.size===0)throw Error('Choose a nonempty historical database JSON file.');
 const backup=JSON.parse(await blob.text());
 if(!['nyra-historical-archive-compact-v1','nyra-historical-archive-evidence-v1'].includes(backup?.schema)||!Array.isArray(backup.records)||!backup.records.length)throw Error('Choose a nonempty Compact Database or Historical Database backup.');
 const expanded=expandEvidenceBackup(backup);
 const original=expanded.records;
 const plan=await validateCertifiedRecoveryPlan(expanded.recoveryPlan);
 const records=projectCertifiedRecovery(original,plan);
 if(plan){
  const charts=expanded.pendingCharts??[];
  for(const d of plan.nonRun)if(!charts.some(c=>c.sha256===d.sourceSha256))throw Error('Certified non-run chart evidence missing');
  if(mergeEvidence([],records).conflicts.length)throw Error('Certified recovery would introduce unresolved conflicts; research copy preserved');
 }
 // Validate and recover with the same archive evidence policy as the master path.
 const projection=projectRecoveredCA2(records);
 const audit=auditVerticalPayouts(records);
 return {projection,audit,originalCount:original.length};
}
function open(){
 return new Promise((resolve,reject)=>{
  const q=indexedDB.open(DB,1);
  q.onupgradeneeded=()=>q.result.createObjectStore(STORE);
  q.onsuccess=()=>resolve(q.result);
  q.onerror=()=>reject(q.error||Error('Research archive storage unavailable'));
  q.onblocked=()=>reject(Error('Research archive storage blocked'));
 });
}
async function use(mode,operation){
 const db=await open();
 try{return await new Promise((resolve,reject)=>{
  const t=db.transaction(STORE,mode);
  let q;
  try{q=operation(t.objectStore(STORE));}catch(e){t.abort();reject(e);return;}
  t.oncomplete=()=>resolve(q.result??null);
  t.onerror=()=>reject(t.error||q.error||Error('Research archive transaction failed'));
  t.onabort=()=>reject(t.error||q.error||Error('Research archive transaction aborted'));
 });}finally{db.close();}
}
export function readResearchArchive(){return use('readonly',s=>s.get(KEY));}
export async function saveResearchArchive(blob,name){
 if(!blob||typeof blob.slice!=='function')throw Error('Choose a backup file');
 // Store the compact file as a blob, not the expanded archive or a localStorage string.
 const row={version:1,name:String(name||'Historical database'),blob:blob.slice(0,blob.size,'application/json')};
 await use('readwrite',s=>s.put(row,KEY));
}
export function clearResearchArchive(){return use('readwrite',s=>s.delete(KEY));}

