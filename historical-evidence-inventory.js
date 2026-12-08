import {mergeEvidence,exportEvidence} from './historical-archive-evidence.js';
export function evidenceInventory(records){
 const e=mergeEvidence([],records),cards=new Set(),races=new Map(),tracks=new Map(),versions=new Set(),dates=[];
 for(const c of e.records){
  const s=c.snapshot,k=JSON.stringify([s.track,s.date]);cards.add(k);dates.push(s.date);
  if(!tracks.has(s.track))tracks.set(s.track,new Set());tracks.get(s.track).add(k);
  for(const r of s.races){
   const rk=JSON.stringify([s.track,s.date,Number(r.race.number)]);
   if(!races.has(rk))races.set(rk,{brisnet:false,drf:false,official:false});
   const x=races.get(rk);x.official ||= c.officials?.[r.race.number]?.verified===true;
   for(const m of r.models){
    if(!m.available||!m.rankings.length)continue;
    x.brisnet ||= /^bris/i.test(m.id);x.drf ||= /^drf/i.test(m.id);
    if(m.model_id)versions.add(JSON.stringify([m.id,m.model_id]));
   }
  }
 }
 const rows=[...races.values()];dates.sort();
 return {cards:cards.size,races:races.size,evidenceRecords:e.records.length,from:dates[0]||null,to:dates.at(-1)||null,tracks:[...tracks].map(([track,c])=>({track,cards:c.size})).sort((a,b)=>a.track.localeCompare(b.track)),brisnetRaces:rows.filter(x=>x.brisnet).length,drfRaces:rows.filter(x=>x.drf).length,bothRaces:rows.filter(x=>x.brisnet&&x.drf).length,missingVerifiedResults:rows.filter(x=>!x.official).length,conflictedRaces:new Set(e.conflicts.map(c=>c.race)).size,modelVersions:versions.size,backupBytes:new TextEncoder().encode(JSON.stringify(exportEvidence(e.records))).length};
}
