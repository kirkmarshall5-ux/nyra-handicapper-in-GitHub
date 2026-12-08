import {settleEvidence,distanceIdentity} from './historical-archive-evidence.js';
import {compareHistoricalSamples} from './historical-sample-metrics.js';
const key=(track,date,race)=>JSON.stringify([track,date,Number(race)]);
export function historicalComparison(records,models,{mode='COMMON',strategy='WIN_PLACE_EXACTA',track='',surface='',distance='',from='',to='',customSettlement=null}={}){
 const settled=settleEvidence(records,[],strategy,customSettlement);
 const matching=new Set();
 for(const c of settled.records)for(const r of c.snapshot.races){
 const x=r.race;
 if(track&&x.track!==track||surface&&x.surface!==surface||distance&&distanceIdentity(x.distance)!==distanceIdentity(distance)||from&&x.date<from||to&&x.date>to)continue;
 matching.add(key(x.track,x.date,x.number));
 }
 const rows=settled.rows.filter(r=>matching.has(key(r.track,r.date,r.race)));
 const sample=compareHistoricalSamples(rows,models,mode);
 for(const m of sample.models){
 const known=new Set([...m.rows.map(r=>key(r.track,r.date,r.race)),...m.excluded.map(e=>JSON.stringify(e.race))]);
 for(const k of matching)if(!known.has(k))m.excluded.push({race:JSON.parse(k),reason:'No settled selected-model evidence'});
 }
 return {...sample,matchingRaces:matching.size,issues:settled.issues.filter(i=>matching.has(i.race)),conflicts:settled.conflicts.filter(i=>matching.has(i.race)),unsettledRaces:matching.size-new Set(rows.map(r=>key(r.track,r.date,r.race))).size};
}
