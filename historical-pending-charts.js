import {canonicalTieResult} from './historical-finish-ties.js';
// Retain parsed chart evidence independently of PP availability.
export function chartIdentity(chart){
 const ids=chart?.parsed?.identities||[],norm=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const first=ids[0],track=norm(first?.track),date=first?.date;
 if(!track||!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!ids.length||ids.some(i=>norm(i.track)!==track||i.date!==date||!Number.isInteger(Number(i.race))||Number(i.race)<1)||new Set(ids.map(i=>Number(i.race))).size!==ids.length)throw Error('Invalid chart identity');
 return track+'|'+date;
}
export function mergePendingCharts(existing,incoming){
 const records=new Map();
 for(const chart of [...existing,...incoming]){
  const identity=chartIdentity(chart);
  if(!/^[a-f0-9]{64}$/i.test(chart.sha256||''))throw Error('Missing chart fingerprint');
  const key=identity+'|'+chart.sha256.toLowerCase();
  const prior=records.get(key);
  if(!prior)records.set(key,structuredClone(chart));
  else records.set(key,preferVerifiedReparse(prior,chart));
 }
 return [...records.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([,chart])=>chart);
}

// Same bytes may be parsed again after an importer upgrade. A strictly
// richer verified parse can replace the cached view, never the raw source.
// Preserve the previous diagnoses; reject a contradictory verified payout.
function preferVerifiedReparse(prior,incoming){
 const ids=c=>c.parsed.identities.map(i=>Number(i.race)).sort((a,b)=>a-b);
 if(JSON.stringify(ids(prior))!==JSON.stringify(ids(incoming)))throw Error('Same chart fingerprint has different race headings; original retained');
 const verified=c=>new Map((c.parsed.races||[]).filter(r=>r.verified===true).map(r=>[Number(r.race),r]));
 const a=verified(prior),b=verified(incoming);
 const material=raw=>{const r=canonicalTieResult(raw);return JSON.stringify(stable({field:r.field,finish:r.finish,surface:r.surface,distanceFurlongs:r.distanceFurlongs,win2:r.win2,place2:r.place2,exactaPay:r.exactaPay,exactaPayouts:r.exactaPayouts,exactaBase:r.exactaBase,nonstandard:r.nonstandard,nonstandardKind:r.nonstandardKind,finishTies:r.finishTies,officialPositions:r.officialPositions}));};
 for(const [n,r] of a)if(b.has(n)){
  const other=b.get(n);
  if(material(r)!==material(other)||(r.actualPostTime?.verified&&other.actualPostTime?.verified&&r.actualPostTime.utc!==other.actualPostTime.utc))throw Error('Same chart fingerprint has conflicting verified result; original retained');
 }
 const aSubset=[...a.keys()].every(n=>b.has(n)),bSubset=[...b.keys()].every(n=>a.has(n));
 if(!aSubset&&!bSubset)throw Error('Same chart fingerprint has non-comparable verified coverage; original retained');
 if(a.size===b.size)return prior;
 // Preserve the strictly richer parse regardless of import order and retain
 // the earlier pending diagnoses. Stronger verified timing is not discarded.
 const [rich,poor,poorRaces]=aSubset?[incoming,prior,a]:[prior,incoming,b];
 const candidate=structuredClone(rich);
 candidate.parsed.races=candidate.parsed.races.map(r=>{
  const previous=poorRaces.get(Number(r.race));
  return previous?.actualPostTime?.verified&&!r.actualPostTime?.verified?{...r,actualPostTime:previous.actualPostTime}:r;
 });
 const previous={parserVersion:poor.parsed.parserVersion??null,pending:poor.parsed.pending??[],sourceRef:poor.parsed.sourceRef??poor.file};
 const history=[...(prior.previousParses||[]),previous,...(incoming.previousParses||[])];
 candidate.previousParses=[...new Map(history.map(x=>[JSON.stringify(stable(x)),x])).entries()].sort(([a],[b])=>a.localeCompare(b)).map(([,x])=>x);
 return candidate;
}

// Accept overlapping verified races only when all substantive evidence agrees.
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
function evidence(r){
 const {track,sourceRef,sourcePages,recordedAt,sourceSha256,parserVersion,...rest}=canonicalTieResult(r);
 // Deliberately retain all other fields, including post-time metadata.
 if(rest.actualPostTime && typeof rest.actualPostTime==='object'){
  const {sourceRef:timeSource,...time}=rest.actualPostTime;
  rest.actualPostTime=time;
 }
 return JSON.stringify(stable(rest));
}
export function combineComplementaryCharts(charts){
 const unique=mergePendingCharts([],charts);
 if(!unique.length)throw Error('No chart evidence');
 if(new Set(unique.map(chartIdentity)).size!==1)throw Error('Chart dates or tracks differ');
 const seen=new Map(),selected=[];
 for(const chart of unique){
  const keep=new Set();
  for(const id of chart.parsed.identities){
   const n=Number(id.race),race=chart.parsed.races?.find(r=>Number(r.race)===n);
   if(seen.has(n)){
    const prior=seen.get(n);
    if(prior?.verified!==true||race?.verified!==true||evidence(prior)!==evidence(race))throw Error('Overlapping chart evidence requires review');
   }else{seen.set(n,race);keep.add(n);}
  }
  if(keep.size===chart.parsed.identities.length)selected.push(chart);
  else if(keep.size)selected.push({...chart,parsed:{...chart.parsed,identities:chart.parsed.identities.filter(i=>keep.has(Number(i.race))),races:(chart.parsed.races||[]).filter(i=>keep.has(Number(i.race))),pending:(chart.parsed.pending||[]).filter(i=>keep.has(Number(i.race)))}});
 }
 return {identity:chartIdentity(unique[0]),charts:selected,raceNumbers:[...seen.keys()].sort((a,b)=>a-b)};
}

