// Research only: read immutable captures and an official archive; no ranking replay.
import fs from 'node:fs/promises';
import path from 'node:path';
import {registryKey} from './combo-forward-registry.mjs';
import {validateSeal} from './combo-forward-validation.mjs';
import {summarizeForwardCohort} from './combo-forward-cohort.mjs';
import {expandEvidenceBackup} from './historical-evidence-storage.js';
import {mergeEvidence} from './historical-archive-evidence.js';
import {validateCertifiedRecoveryPlan,projectCertifiedRecovery} from './historical-certified-recovery.js';
export async function readForwardRegistry(directory){
 let names;
 try{names=await fs.readdir(directory);}catch(e){if(e.code==='ENOENT')return {seals:[],invalid:[]};throw e;}
 const seals=[],invalid=[];
 for(const name of names.sort()){
  if(!/^[a-f0-9]{64}\.json$/.test(name))continue;
  try{
   const seal=JSON.parse(await fs.readFile(path.join(directory,name),'utf8'));
   const record=validateSeal(seal);
   // A legacy named seal may be intact, but cannot be credited without migration.
   if(name!==registryKey(record.race)+'.json')throw Error('Registry filename and race identity differ');
   seals.push(seal);
  }catch(e){invalid.push({file:name,reason:e.message});}
 }
 return {seals,invalid};
}
export async function settleFromArchive(seals,archive,{now=Date.now()}={}){
 if(!['nyra-historical-archive-compact-v1','nyra-historical-archive-evidence-v1'].includes(archive?.schema))throw Error('Use a full Handicapper database backup, not a retrospective research batch');
 const plan=await validateCertifiedRecoveryPlan(archive.recoveryPlan);
 const expanded=expandEvidenceBackup(archive);
 const records=plan?projectCertifiedRecovery(expanded.records,plan):expanded.records;
 const evidence=mergeEvidence([],records);
 const blocked=new Set();
 for(const conflict of evidence.conflicts){
  const [track,date,number]=JSON.parse(conflict.race);
  blocked.add(registryKey({track,date,number}));
 }
 const wanted=new Set(seals.map(s=>registryKey(validateSeal(s).race)));
 const officials=new Map();
 for(const card of evidence.records)for(const r of card.snapshot.races){
  const key=registryKey(r.race);if(!wanted.has(key))continue;
  const official=card.officials?.[r.race.number];
  if(!official?.verified)continue;
  const row=officials.get(key)??[];
  row.push(official);officials.set(key,row);
 }
 const pairs=seals.flatMap(seal=>{
  const key=registryKey(validateSeal(seal).race);
  if(blocked.has(key))return [{seal,official:{chartIssue:'Archive contains unresolved race conflict'}}];
  const charts=officials.get(key);
  return charts?.length?charts.map(official=>({seal,official})):[{seal}];
 });
 return summarizeForwardCohort(pairs,{now});
}
