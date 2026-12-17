import {mergeEvidence,recoveryProjection} from './historical-archive-evidence.js';
import {evaluateKey3Card,summarizeKey3} from './ca2-key3-history.js';
// Read-only projection. Never append or modify the underlying archive.
export function evaluateKey3Archive(records){
 const archive=mergeEvidence([],records),blocked=new Set(archive.conflicts.map(c=>c.race)),entries=new Map(),rows=[],pending=[];
 for(const card of recoveryProjection(archive.records))for(const r of card.snapshot.races){
  const key=JSON.stringify([card.snapshot.track,card.snapshot.date,Number(r.race.number)]);
  if(!entries.has(key))entries.set(key,{evidence:new Map(),official:null});
  const e=entries.get(key);
  if(r.ca2?.version==='CA2-v1.0'){
   const signature=JSON.stringify([r.ca2.decision,r.ca2.order,r.ca2.fieldIdentity]);
   e.evidence.set(signature,r);
  }
  const o=card.officials[r.race.number];
  if(o?.verified&&(!e.official||o.actualPostTime?.verified&&!e.official.actualPostTime?.verified))e.official=o;
 }
 for(const [key,e] of entries){
  if(blocked.has(key)||e.evidence.size>1){pending.push({race:key,reason:'Conflicting historical evidence'});continue;}
  if(!e.evidence.size){pending.push({race:key,reason:'Frozen CA-2 evidence unavailable'});continue;}
  const r=e.evidence.values().next().value;
  const result=evaluateKey3Card({races:[r]},{[r.race.number]:e.official});
  rows.push(...result.rows);pending.push(...result.pending.map(p=>({...p,race:key})));
 }
 return {rows,pending,summary:summarizeKey3(rows)};
}
