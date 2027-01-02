// Independent archive namespace. No entry is a verified ordinary official,
// and no retrospective replay participates in existing ROI/forward cohorts.
import {validateCoupledEvidence,simulateInterestWagers,INTEREST_RANK_BASIS} from './coupled-interest-research.js';
import {trackKey} from './historical-track-identity.js';
export const COUPLED_REVIEW_SCHEMA='nyra-archive-coupled-review-v1';
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const fingerprint=v=>JSON.stringify(stable(v));
const key=(track,date,race)=>JSON.stringify([trackKey(track),date,Number(race)]);
const reviewKey=o=>key(o.track,o.date,o.race);
const validText=v=>typeof v==='string'&&v.trim().length>0;
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const modelKey=m=>JSON.stringify([m.id,m.model_id]);
const raceFromReview=o=>({race:{track:o.track,date:o.date,number:o.race,surface:o.surface,distance:o.distance},field:o.field});
function chartFor(o,charts){
 const matches=charts.filter(c=>c.sha256===o.chartProof?.sha256&&c.file===o.chartProof?.sourceRef);
 if(matches.length!==1)throw Error('Reviewed coupled race requires one retained matching chart');
 return matches[0];
}
function verifiedKeys(records,charts){
 const seen=new Set();
 for(const c of records)for(const [n,o] of Object.entries(c.officials??{}))if(o?.verified===true)seen.add(key(c.snapshot.track,c.snapshot.date,n));
 for(const c of charts)for(const o of c.parsed?.races??[])if(o.verified===true)seen.add(reviewKey(o));
 return seen;
}
function checkEntry(entry,charts,verified){
 if(!entry||entry.schema!==COUPLED_REVIEW_SCHEMA||entry.scope!=='RETROSPECTIVE_RESEARCH_ONLY'||!entry.review||entry.verified!==false)throw Error('Invalid separate coupled review envelope');
 const o=entry.review,k=reviewKey(o);
 if(verified.has(k))throw Error('Coupled review overlaps verified ordinary evidence; manual adjudication required');
 const chart=chartFor(o,charts);
 validateCoupledEvidence(raceFromReview(o),o,chart);
 // A replay is optional. Persist only source-linked retrospective rankings,
 // never ticket returns or a claim that they existed before the result.
 const replay=entry.replay;
 if(replay!==undefined){
  if(replay?.scope!=='FINAL_FIELD_RETROSPECTIVE_REPLAY'||!validText(replay.source?.filename)||!hash(replay.source?.sha256)||!validText(replay.source?.parserVersion)||!validText(replay.runtimeRevision)||
   !Array.isArray(replay.race?.models)||!replay.race.models.length||
   new Set(replay.race.models.map(modelKey)).size!==replay.race.models.length||
   replay.race.models.some(m=>!validText(m.id)||!validText(m.model_id)))throw Error('Invalid source-linked retrospective coupled ranking evidence');
  validateCoupledEvidence(replay.race,o,chart);
 }
 return chart;
}
// Merge/restore is append-only. A second review of the same race is allowed
// only when byte-equivalent canonically; payout/ranking changes require review.
export function mergeCoupledReviews(existing,incoming,{records=[],pendingCharts=[]}={}){
 if(!Array.isArray(existing)||!Array.isArray(incoming)||!Array.isArray(records)||!Array.isArray(pendingCharts))throw Error('Invalid coupled review collection');
 if(!existing.length&&!incoming.length)return [];
 const verified=verifiedKeys(records,pendingCharts),unique=new Map();
 for(const entry of [...existing,...incoming]){
  checkEntry(entry,pendingCharts,verified);
  const k=reviewKey(entry.review),prior=unique.get(k);
  if(prior&&fingerprint(prior)!==fingerprint(entry))throw Error('Conflicting coupled review for same race; original retained');
  if(!prior)unique.set(k,structuredClone(entry));
 }
 return [...unique.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([,v])=>v);
}
export function coupledReviewsFromBackup(backup){
 return mergeCoupledReviews([],Object.hasOwn(backup,'coupledReviews')?backup.coupledReviews:[],{records:backup.records,pendingCharts:backup.pendingCharts??[]});
}
// Explicit review-only projection, deliberately never returns included:true,
// normal race rows, or aggregated ROI. Rank tickets refer to wagering interests.
export function simulateCoupledArchive(backup,config,{rankBasis}={}){
 if(rankBasis!==INTEREST_RANK_BASIS)throw Error('Explicit distinct wagering-interest rank basis required');
 const entries=coupledReviewsFromBackup(backup);
 return entries.map(entry=>{
  const o=entry.review,chart=chartFor(o,backup.pendingCharts);
  const rows=(entry.replay?.race.models??[]).map(m=>({model:m.id,version:m.model_id,...simulateInterestWagers(entry.replay.race,o,m,config,{rankBasis,pendingChart:chart})}));
  return {track:o.track,date:o.date,race:Number(o.race),physicalFinish:o.finish,paidOrder:o.paidOrder,reviewOnly:true,source:o.chartProof.sourceRef,rankingScope:entry.replay?.scope??'NO_RANKING_CAPTURE',rows};
 });
}
