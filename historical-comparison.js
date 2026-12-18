import {settleEvidence,distanceIdentity} from './historical-archive-evidence.js';
import {compareHistoricalSamples} from './historical-sample-metrics.js';
const key=(track,date,race)=>JSON.stringify([track,date,Number(race)]);
export function historicalComparison(records,models,{mode='COMMON',strategy='WIN_PLACE_EXACTA',track='',surface='',distance='',from='',to='',customSettlement=null}={}){
 const coverage=new Map();
 const program=h=>String(h?.n??h?.program??'').trim();
 const capture=(race,official,m)=>{
 const row=customSettlement(race,official,m);
 if(row.included)recordCoverage(race,official,m);
 return row;
 };
 function recordCoverage(race,official,m){
 const ranks=m.rankings.map(program),finish=official.finish.map(String);
 const count=(n,k)=>finish.slice(0,k).filter(h=>ranks.slice(0,n).includes(h)).length;
 coverage.set(JSON.stringify([race.race.track,race.race.date,Number(race.race.number),m.id,m.model_id]),{winnerRank:ranks.indexOf(finish[0])+1,top3ITM:finish.length>=3?count(3,3):null,top4ITM:finish.length>=3?count(4,3):null,top4FirstFour:finish.length>=4?count(4,4):null});
 }
 const settled=settleEvidence(records,[],strategy,customSettlement?capture:null);
 if(!customSettlement){
 settleEvidence(records,[],strategy,(race,official,m)=>{
 recordCoverage(race,official,m);
 return {included:false,stake:0,returned:0};
 });
 }
 const matching=new Set();
 for(const c of settled.records)for(const r of c.snapshot.races){
 const x=r.race;
 if(track&&x.track!==track||surface&&x.surface!==surface||distance&&distanceIdentity(x.distance)!==distanceIdentity(distance)||from&&x.date<from||to&&x.date>to)continue;
 matching.add(key(x.track,x.date,x.number));
 }
 const rows=settled.rows.filter(r=>matching.has(key(r.track,r.date,r.race))).map(r=>({...r,...coverage.get(JSON.stringify([r.track,r.date,Number(r.race),r.model,r.modelVersion]))}));
 const sample=compareHistoricalSamples(rows,models,mode);
 for(const m of sample.models){
 const known=new Set([...m.rows.map(r=>key(r.track,r.date,r.race)),...m.excluded.map(e=>JSON.stringify(e.race))]);
 for(const k of matching)if(!known.has(k))m.excluded.push({race:JSON.parse(k),reason:'No settled selected-model evidence'});
 }
 return {...sample,matchingRaces:matching.size,issues:settled.issues.filter(i=>matching.has(i.race)),conflicts:settled.conflicts.filter(i=>matching.has(i.race)),unsettledRaces:matching.size-new Set(rows.map(r=>key(r.track,r.date,r.race))).size};
}
