// Research-only archive evidence layer; not wired into live storage.
import {importHistoricalSnapshot} from './historical-results.js?v=20261207-adaptive';
const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const key=(...v)=>JSON.stringify(v);
export function mergeEvidence(existing,incoming){
 const records=[],seen=new Set(),models=new Map(),officials=new Map(),fields=new Map(),conflicts=[];
 for(const raw of [...existing,...incoming]){
  const card={snapshot:importHistoricalSnapshot(raw.snapshot),officials:structuredClone(raw.officials||{})};
  const fingerprint=canonical(card);
  if(seen.has(fingerprint))continue;
  seen.add(fingerprint);records.push(card);
  for(const race of card.snapshot.races){
   const k=key(card.snapshot.track,card.snapshot.date,Number(race.race.number));
   const field=canonical({field:[...race.field].sort((a,b)=>String(a.n).localeCompare(String(b.n))),surface:race.race.surface,distance:race.race.distance,cancelled:!!race.cancelled});
   if(fields.has(k)&&fields.get(k)!==field)conflicts.push({race:k,type:'FIELD_OR_CONDITIONS'});
   else fields.set(k,field);
   for(const m of race.models){
    if(!m.available||!m.model_id||!m.rankings.length)continue;
    const mk=key(k,m.id,m.model_id),v=canonical(m.rankings);
    if(models.has(mk)&&models.get(mk)!==v)conflicts.push({race:k,type:'MODEL_RANKINGS',model:m.id,version:m.model_id});
    else models.set(mk,v);
   }
   const o=card.officials[race.race.number];
   if(o){
    const v=canonical({finish:o.finish,field:o.field,surface:o.surface,distance:o.distance,win2:o.win2,place2:o.place2,exactaPay:o.exactaPay,exactaBase:o.exactaBase,nonstandard:o.nonstandard});
    if(officials.has(k)&&officials.get(k)!==v)conflicts.push({race:k,type:'OFFICIAL_RESULT'});
    else officials.set(k,v);
   }
  }
 }
 return {records,conflicts,uniqueRaces:fields.size,uniqueModelVersions:models.size};
}
