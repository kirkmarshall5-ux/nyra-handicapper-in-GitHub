import {mergeEvidence} from './historical-archive-evidence.js';
import {reviewedExceptionHold} from './historical-exception-holds.js';
export function evidenceInventory(records,{nonRunKeys=new Set()}={}){
 const e=mergeEvidence([],records),cards=new Set(),races=new Map(),tracks=new Map(),versions=new Set(),dates=[];
 for(const c of e.records){
  const s=c.snapshot,k=JSON.stringify([s.track,s.date]);cards.add(k);dates.push(s.date);
  if(!tracks.has(s.track))tracks.set(s.track,new Set());tracks.get(s.track).add(k);
  for(const r of s.races){
   const rk=JSON.stringify([s.track,s.date,Number(r.race.number)]);
   if(!races.has(rk))races.set(rk,{brisnet:false,drf:false,official:false,holds:new Set()});
   const x=races.get(rk);const official=c.officials?.[r.race.number];x.official ||= official?.verified===true;
   const hold=reviewedExceptionHold(s,r.race.number,official);if(hold)x.holds.add(JSON.stringify(hold));else if(official?.exceptionReview)x.holds.add('INVALID');
   for(const m of r.models){
    if(!m.available||!m.rankings.length)continue;
    x.brisnet ||= /^bris/i.test(m.id);x.drf ||= /^drf/i.test(m.id);
    if(m.model_id)versions.add(JSON.stringify([m.id,m.model_id]));
   }
  }
 }
 const rows=[...races.values()];dates.sort();
 const conflicted=new Set(e.conflicts.map(c=>c.race));
 const pending=[...races].filter(([k,x])=>!x.official&&!nonRunKeys.has(k));
 const reviewedSettlementHolds=pending.filter(([k,x])=>!conflicted.has(k)&&x.holds.size===1&&!x.holds.has('INVALID')).length;
 return {cards:cards.size,races:races.size,evidenceRecords:e.records.length,from:dates[0]||null,to:dates.at(-1)||null,tracks:[...tracks].map(([track,c])=>({track,cards:c.size})).sort((a,b)=>a.track.localeCompare(b.track)),brisnetRaces:rows.filter(x=>x.brisnet).length,drfRaces:rows.filter(x=>x.drf).length,bothRaces:rows.filter(x=>x.brisnet&&x.drf).length,verifiedResults:rows.filter(x=>x.official).length,missingVerifiedResults:pending.length,reviewedSettlementHolds,awaitingReview:pending.length-reviewedSettlementHolds,confirmedNonRun:[...races].filter(([k,x])=>!x.official&&nonRunKeys.has(k)).length,conflictedRaces:new Set(e.conflicts.map(c=>c.race)).size,modelVersions:versions.size,backupBytes:estimateCompactBytes(e.records)};
}

function estimateCompactBytes(records){const enc=new TextEncoder(),pool=new Set(),memo=new WeakSet();let bytes=0;for(const r of records){bytes+=enc.encode(JSON.stringify([r.snapshot,r.officials||{}])).length;for(const p of r.pendingInputs||[]){if(memo.has(p))continue;memo.add(p);const v=JSON.stringify(p);if(!pool.has(v)){pool.add(v);bytes+=enc.encode(v).length;}}}return bytes;}
