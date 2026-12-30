// Research-only archive evidence layer; not wired into live storage.
import {canonicalTieResult} from './historical-finish-ties.js';
import {cardProvider} from './dual-pp-cards.js';
import {reconcileChartStarters} from './historical-chart-reconcile.js';
import {importHistoricalSnapshot,evaluateHistoricalRace,verifyOfficial} from './historical-results.js?v=20261207-adaptive';
const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const key=(...v)=>JSON.stringify(v);
const timingRank=t=>Number.isFinite(Date.parse(t?.utc))?(t.verified===true?2:t.inferred===true?1:0):0;
// Normalize only explicitly recognized distance units; preserve unknown notation.
export function distanceIdentity(value){
 const raw=String(value??'').trim().toUpperCase();
 const m=raw.match(/^(\d+(?:\.\d+)?)(?:\s+(\d+)\/(\d+))?\s*(M|F)$/);
 if(!m)return 'raw:'+raw;
 const denominator=m[3]?Number(m[3]):1;
 if(!denominator)return 'raw:'+raw;
 const n=(Number(m[1])+Number(m[2]||0)/denominator)*(m[4]==='M'?8:1);
 return n>0&&Number.isFinite(n)?'f:'+n:'raw:'+raw;
}

// Only supersede pending evidence from the exact same source and parser.
// Retain all original records in the backup; never compare payouts or winners.
function sourceIdentity(card){
 const sources=card.snapshot.sources||[];
 if(!sources.length||sources.some(s=>!s.provider||!s.sha256||!s.parserVersion))return null;
 return key(card.snapshot.track,card.snapshot.date,sources.map(s=>key(s.provider,s.sha256,s.parserVersion)).sort());
}
// A newly admitted starter may legitimately have no printed Prime Power.
// Permit only this unavailable reference after verified roster reconciliation;
// the original pending snapshot and its rankings are retained in storage.
function unavailablePrimePowerFromNewStarter(card,oldRace,corrected,model){
 if(model.id!=='primePower'||model.model_id!=='BRISNET-PRIME-POWER-source'||!card.pendingInputs?.length)return false;
 const ref=corrected.models.find(m=>m.id===model.id&&m.model_id===model.model_id);
 if(!ref||ref.available!==false||ref.decision!=='REFERENCE'||ref.reason!=='Prime Power missing for active starter(s)')return false;
 const source=card.pendingInputs.find(p=>cardProvider(p.card)==='BRISNET')?.card?.races?.[oldRace.race.number];
 if(!source||!reconcileChartStarters(source.horses,corrected.field).ok)return false;
 const byProgram=new Map(source.horses.map(h=>[String(h.n),h]));
 const oldPrograms=new Set(oldRace.field.map(h=>String(h.n)));
 const missing=corrected.field.filter(h=>{
  const rating=byProgram.get(String(h.n))?.ratings;
  const printed=rating?.prime_power_display||(Number.isFinite(rating?.prime_power)?rating.prime_power.toFixed(1):null);
  return !/^\s*\d+(?:\.\d+)?(?:\s|$|\()/.test(String(printed??''));
 }).map(h=>String(h.n));
 if(!missing.length||missing.some(n=>oldPrograms.has(n)))return false;
 const programs=arr=>arr.map(h=>String(h.n)).sort();
 const rated=corrected.field.filter(h=>!missing.includes(String(h.n)));
 return canonical(programs(ref.unrated??[]))===canonical(missing.sort())&&canonical(programs(ref.rankings??[]))===canonical(programs(rated));
}
export function recoveryProjection(records){
 const verified=new Map();
 for(const card of records){
  const source=sourceIdentity(card);if(!source)continue;
  for(const race of card.snapshot.races){
   const o=card.officials[race.race.number];if(!o?.verified)continue;
   try{verifyOfficial(race,o);}catch{continue;}
   const k=key(source,Number(race.race.number));
   if(!verified.has(k))verified.set(k,[]);
   verified.get(k).push(race);
  }
 }
 return records.map(card=>{
  const source=sourceIdentity(card);if(!source)return card;
  const races=card.snapshot.races.filter(r=>{
   if(card.officials[r.race.number])return true;
   const candidates=verified.get(key(source,Number(r.race.number)))||[];
   return !candidates.some(v=>(card.pendingInputs?.length||v.race.surface===r.race.surface)&&!!v.cancelled===!!r.cancelled&&r.models.every(m=>!m.available||!m.rankings.length||v.models.some(n=>n.id===m.id&&n.model_id===m.model_id&&n.available&&n.rankings.length)||unavailablePrimePowerFromNewStarter(card,r,v,m)));
  });
  return {...card,snapshot:{...card.snapshot,races}};
 });
}

// Reuse only transaction-owned or freshly parsed input; public callers retain copy isolation.
export function mergeEvidence(existing,incoming,{reuseOwnedRecords=false}={}){
 const records=[],seen=new Set(),models=new Map(),officials=new Map(),fields=new Map(),times=new Map(),conflicts=[];
 const inputPool=new Map(),inputMemo=new WeakMap();
 let nextInputId=0;
 // Source identity is only a bucket, never proof of equality. Compare full
 // canonical contents when distinct objects share that identity; discard
 // large strings rather than retaining a second copy of the whole PP archive.
 const internInput=p=>{
  if(inputMemo.has(p))return inputMemo.get(p);
  const c=p.card,bucketKey=key(cardProvider(c),c.source_sha256,c.parser_version,c.track,c.date);
  let bucket=inputPool.get(bucketKey);if(!bucket){bucket=[];inputPool.set(bucketKey,bucket);}
  let entry;
  if(bucket.length){const sig=canonical(p);entry=bucket.find(e=>canonical(e.input)===sig);}
  if(!entry){entry={id:nextInputId++,input:reuseOwnedRecords?p:structuredClone(p)};bucket.push(entry);}
  inputMemo.set(p,entry);return entry;
 };
 for(const raw of [...existing,...incoming]){
  const card={snapshot:importHistoricalSnapshot(raw.snapshot,{reuseOwnedSnapshot:reuseOwnedRecords}),officials:reuseOwnedRecords?(raw.officials||{}):structuredClone(raw.officials||{})};
  let inputIds=null;
  if(raw.pendingInputs!==undefined){
   if(!Array.isArray(raw.pendingInputs)||!raw.pendingInputs.length||raw.pendingInputs.some(p=>!p.card||p.card.track!==card.snapshot.track||p.card.date!==card.snapshot.date))throw Error('Invalid pending PP source evidence');
   const expected=card.snapshot.sources.map(s=>key(s.provider,s.sha256,s.parserVersion)).sort();
   const actual=raw.pendingInputs.map(p=>key(cardProvider(p.card),p.card.source_sha256,p.card.parser_version)).sort();
   if(expected.length!==actual.length||new Set(actual).size!==actual.length||card.snapshot.sources.some(s=>!s.provider||!s.sha256||!s.parserVersion)||canonical(expected)!==canonical(actual))throw Error('Invalid pending PP source evidence');
   const entries=raw.pendingInputs.map(internInput);card.pendingInputs=entries.map(e=>e.input);inputIds=entries.map(e=>e.id);
  }
  const fingerprint=canonical([card.snapshot,card.officials,inputIds]);
  if(seen.has(fingerprint))continue;
  seen.add(fingerprint);records.push(card);
 }
 for(const card of recoveryProjection(records)){
  for(const race of card.snapshot.races){
   const k=key(card.snapshot.track,card.snapshot.date,Number(race.race.number));
   const field=canonical({field:[...race.field].sort((a,b)=>String(a.n).localeCompare(String(b.n))),surface:race.race.surface,distance:distanceIdentity(race.race.distance),cancelled:!!race.cancelled});
   if(fields.has(k)&&fields.get(k)!==field)conflicts.push({race:k,type:'FIELD_OR_CONDITIONS'});
   else fields.set(k,field);
   for(const m of race.models){
    if(!m.available||!m.model_id||!m.rankings.length)continue;
    const mk=key(k,m.id,m.model_id),v=canonical({rankings:m.rankings,decision:m.decision,unrated:m.unrated??[],coverage:m.coverage??null,mandatoryPass:race.race.unsupported===true||race.race.conditions?.unsupported===true});
    if(models.has(mk)&&models.get(mk)!==v)conflicts.push({race:k,type:'MODEL_RANKINGS',model:m.id,version:m.model_id});
    else models.set(mk,v);
   }
   const o=card.officials[race.race.number];
   if(o){
    const t=o.actualPostTime;
    if(o.verified&&t?.verified&&Number.isFinite(Date.parse(t.utc))){
     const utc=new Date(t.utc).toISOString();
     if(times.has(k)&&times.get(k)!==utc)conflicts.push({race:k,type:'ACTUAL_POST_TIME'});
     else times.set(k,utc);
    }
    if(o.verified!==true)continue;
    const tieResult=canonicalTieResult(o);const v=canonical({finish:tieResult.finish,field:tieResult.field,surface:tieResult.surface,distance:distanceIdentity(tieResult.distance),win2:tieResult.win2,place2:tieResult.place2,exactaPay:tieResult.exactaPay,exactaPayouts:tieResult.exactaPayouts,exactaBase:tieResult.exactaBase,nonstandard:tieResult.nonstandard,nonstandardKind:tieResult.nonstandardKind,finishTies:tieResult.finishTies,officialPositions:tieResult.officialPositions});
    if(officials.has(k)&&officials.get(k)!==v)conflicts.push({race:k,type:'OFFICIAL_RESULT'});
    else officials.set(k,v);
   }
  }
 }
 return {records,conflicts,uniqueRaces:fields.size,uniqueModelVersions:models.size};
}

 // Conservative research projection: quarantine any disputed race, settle each model/version once.
export function settleEvidence(existing,incoming=[],strategy='WIN_EXACTA',customSettlement=null){
 const evidence=mergeEvidence(existing,incoming),blocked=new Set(evidence.conflicts.map(c=>c.race)),races=new Map(),rows=[],issues=[];
 for(const card of recoveryProjection(evidence.records))for(const race of card.snapshot.races){
  const k=key(card.snapshot.track,card.snapshot.date,Number(race.race.number));
  if(blocked.has(k))continue;
  if(!races.has(k))races.set(k,{race,models:new Map(),official:null,inferredTimes:new Set()});
  const entry=races.get(k);
  for(const m of race.models)if(m.available&&m.model_id&&m.rankings.length){
   const mk=key(m.id,m.model_id);
   if(!entry.models.has(mk))entry.models.set(mk,{model:m,race});
  }
  const o=card.officials[race.race.number];
  if(o?.verified){
   const rank=timingRank(o.actualPostTime);
   if(rank===1)entry.inferredTimes.add(new Date(o.actualPostTime.utc).toISOString());
   if(!entry.official||rank>timingRank(entry.official.actualPostTime))entry.official=o;
  }
 }
 for(const [k,entry] of races){
  if(!entry.official){issues.push({race:k,reason:'Verified official result unavailable'});continue;}
  for(const {model:m,race} of entry.models.values()){
   try{const official=distanceIdentity(entry.official.distance)===distanceIdentity(race.race.distance)?{...entry.official,distance:race.race.distance}:entry.official;
   // A custom adapter must never bypass the shared official-result gate.
   // In particular, unsupported exceptional evidence is not a losing wager.
   if(customSettlement)verifyOfficial(race,official);
   const settled=customSettlement?[{track:race.race.track,date:race.race.date,race:Number(race.race.number),model:m.id,modelVersion:m.model_id,...customSettlement(race,official,m)}]:evaluateHistoricalRace({...race,models:[m]},official,strategy);
   rows.push(...settled.map(row=>({...row,actualPostTime:timingRank(entry.official.actualPostTime)===1&&entry.inferredTimes.size>1?{verified:false,inferred:false,reason:'Conflicting inferred times'}:entry.official.actualPostTime??null})));}
   catch(e){issues.push({race:k,model:m.id,version:m.model_id,reason:e.message});}
  }
 }
 return {...evidence,rows,issues,quarantinedRaces:blocked.size};
}

export function exportEvidence(records){
 const validated=mergeEvidence([],records);
 return {schema:'nyra-historical-archive-evidence-v1',records:validated.records};
}
export function restoreEvidence(existing,backup){
 if(backup?.schema!=='nyra-historical-archive-evidence-v1'||!Array.isArray(backup.records))throw Error('Invalid historical archive backup');
 return mergeEvidence(existing,backup.records);
}


