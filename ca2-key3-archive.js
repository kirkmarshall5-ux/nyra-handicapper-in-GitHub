import {evaluateHistoricalRace} from './historical-results.js';
import {cardProvider} from './dual-pp-cards.js';
import {historicalStarterSelection} from './historical-starter-selection.js';
import {correctRaceConditions} from './manual-race-conditions.js';
import {reconcileChartStarters} from './historical-chart-reconcile.js';
import {captureHistoricalCA2} from './ca2-historical-capture.js';
import {distanceIdentity} from './historical-archive-evidence.js';
import {mergeEvidence,recoveryProjection} from './historical-archive-evidence.js';
import {evaluateKey3Card,summarizeKey3} from './ca2-key3-history.js';
// Read-only projection. Never append or modify the underlying archive.
export function recoverCA2Evidence(records){
 const retained=new Map();
 for(const record of records)for(const p of record.pendingInputs??[]){
  if(cardProvider(p.card)!=='BRISNET')continue;
  const key=JSON.stringify([p.card.track,p.card.date]);
  if(!retained.has(key))retained.set(key,new Map());
  const id=p.card.source_sha256;
  if(id)retained.get(key).set(id,p.card);
 }
 const archive=mergeEvidence([],records),blocked=new Set(archive.conflicts.map(c=>c.race)),entries=new Map(),recovered=[],pending=[];
 for(const card of recoveryProjection(archive.records))for(const r of card.snapshot.races){
  const key=JSON.stringify([card.snapshot.track,card.snapshot.date,Number(r.race.number)]);
  if(!entries.has(key))entries.set(key,{evidence:new Map(),official:null,snapshots:[]});
  const e=entries.get(key);
  e.snapshots.push(r);
  if(r.ca2?.version==='CA2-v1.0'){
   const signature=JSON.stringify([r.ca2.decision,r.ca2.order,r.ca2.fieldIdentity]);
   e.evidence.set(signature,r);
  }
  const o=card.officials[r.race.number];
  if(o?.verified&&(!e.official||o.actualPostTime?.verified&&!e.official.actualPostTime?.verified))e.official=o;
 }
 for(const [key,e] of entries){
  if(blocked.has(key)||e.evidence.size>1){pending.push({race:key,reason:'Conflicting historical evidence'});continue;}
  if(!e.evidence.size){
   const o=e.official;
   const matches=e.snapshots.filter(r=>o?.verified&&r.race.surface===o.surface&&distanceIdentity(r.race.distance)===distanceIdentity(o.distance)&&r.field.length===o.field?.length&&reconcileChartStarters(r.field,o.field).ok);
   if(!matches.length){pending.push({race:key,reason:'No snapshot matches verified official starters and conditions'});continue;}
   const r=matches[0];
   const sources=retained.get(JSON.stringify([r.race.track,r.race.date]));
   if(!o?.verified||!sources?.size){pending.push({race:key,reason:!o?.verified?'Official result unavailable':'Original Brisnet PP unavailable'});continue;}
   const candidates=new Map();
   for(const card of sources.values())try{
    const n=r.race.number,raw=card.races[n];
    if(!raw)continue;
    const check=reconcileChartStarters(raw.horses,o.field);
    if(!check.ok)continue;
    let slots=historicalStarterSelection({BRISNET:{...card,races:{[n]:raw}}},'BRISNET',n,check.starters);
    if(raw.surface!==r.race.surface||distanceIdentity(raw.dist)!==distanceIdentity(r.race.distance)){
     const identity=distanceIdentity(r.race.distance);
     const d=identity.startsWith('f:')?Number(identity.slice(2)):NaN;
     if(!Number.isFinite(d)||d<2)continue;
     slots=correctRaceConditions(slots,'BRISNET',n,{surface:r.race.surface,furlongs:d});
    }
    const c=captureHistoricalCA2(r,slots.BRISNET.races[n]).race;
    if(c.ca2)candidates.set(JSON.stringify([c.ca2.decision,c.ca2.order,c.ca2.fieldIdentity]),c);
   }catch{}
   if(candidates.size!==1){pending.push({race:key,reason:candidates.size?'Conflicting reconstructed CA-2 rankings':'Retained PP could not be reconciled'});continue;}
   e.evidence=candidates;
  }
  const r=e.evidence.values().next().value;
  recovered.push({race:r,official:e.official});
 }
 return {recovered,pending};
}

// Preserve the original research API while sharing its recovery path.
export function evaluateKey3Archive(records){
 const {recovered,pending}=recoverCA2Evidence(records),rows=[];
 for(const {race,official} of recovered){
  const result=evaluateKey3Card({races:[race]},{[race.race.number]:official});
  rows.push(...result.rows);pending.push(...result.pending.map(p=>({...p,race:JSON.stringify([race.race.track,race.race.date,Number(race.race.number)])})));
 }
 return {rows,pending,summary:summarizeKey3(rows)};
}

// Convert verified recovered evidence to ordinary historical model snapshots.
// Do not overwrite existing models or infer rankings from official finishes.
export function recoveredCA2Models(records){
 const {recovered,pending}=recoverCA2Evidence(records),models=[];
 for(const {race,official} of recovered){
  const c=race.ca2,k=JSON.stringify([race.race.track,race.race.date,Number(race.race.number)]);
  if(!official?.verified||!c||c.decision!=='RATEABLE'){pending.push({race:k,reason:c?.reason||'Verified rateable CA-2 evidence unavailable'});continue;}
  const field=new Map(race.field.map(h=>[String(h.n),h]));
  if(c.order.length!==field.size||new Set(c.order.map(String)).size!==field.size||c.order.some(n=>!field.has(String(n)))){pending.push({race:k,reason:'Incomplete recovered CA-2 field'});continue;}
  const identity=race.field.map(h=>JSON.stringify([String(h.n).trim(),String(h.name??'').replace(/\\s*\\([A-Za-z]{2,3}\\)\\s*$/,'').toLowerCase().replace(/[^a-z0-9]/g,'')])).sort();
  if(JSON.stringify(identity)!==JSON.stringify(c.fieldIdentity)){pending.push({race:k,reason:'Recovered CA-2 field identity mismatch'});continue;}
  const model={id:'ca2',label:'CA-2',provider:'BRISNET',model_id:'CA2-v1.0',available:true,decision:'RATEABLE',validation_status:'PENDING',complete:true,ranked:field.size,eligible:field.size,unrated:[],rankings:c.order.map((n,i)=>({rank:i+1,n:String(n),name:field.get(String(n)).name,score:null})),provenance:'RETROSPECTIVE'};
  models.push({race:{...race,models:[model]},official});
 }
 return {models,pending};
}

// Read-only backfill settlement. Existing standard CA-2 records take precedence.
export function settleRecoveredCA2(records,standardRows,strategy='WIN_EXACTA'){
 const {models,pending}=recoveredCA2Models(records),rows=[];
 const identity=r=>JSON.stringify([r.track,r.date,Number(r.race)]);
 const seen=new Set(standardRows.filter(r=>r.model==='ca2').map(identity));
 for(const {race,official} of models){
  const k=identity({track:race.race.track,date:race.race.date,race:race.race.number});
  if(seen.has(k))continue;
  try{
   const normalized=distanceIdentity(official.distance)===distanceIdentity(race.race.distance)?{...official,distance:race.race.distance}:official;
   const settled=evaluateHistoricalRace(race,normalized,strategy);
   rows.push(...settled.map(row=>({...row,actualPostTime:official.actualPostTime??null,provenance:'RETROSPECTIVE'})));
   seen.add(k);
  }catch(e){pending.push({race:k,reason:e.message});}
 }
 return {rows,pending};
}

// Ephemeral standard archive records for the existing configurable ROI simulator.
export function projectRecoveredCA2(records){
 const {models,pending}=recoveredCA2Models(records);
 const existing=new Set(records.flatMap(c=>c.snapshot.races.filter(r=>r.models.some(m=>m.id==='ca2'&&m.model_id==='CA2-v1.0'&&m.available&&m.rankings.length)).map(r=>JSON.stringify([r.race.track,r.race.date,Number(r.race.number)]))));
 const additions=[];
 for(const {race,official} of models){
  const k=JSON.stringify([race.race.track,race.race.date,Number(race.race.number)]);
  if(existing.has(k))continue;
  existing.add(k);
  additions.push({snapshot:{schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',capturedAt:new Date().toISOString(),track:race.race.track,date:race.race.date,sources:[],races:[race]},officials:{[race.race.number]:official}});
 }
 return {records:[...records,...additions],pending,added:additions.length};
}
