// Read-only inventory projection. Track aliases are used for display and
// coverage lookup only; original source identity and settlement are untouched.
import {trackKey,inventoryTrackLabel,cleanTrackLabel} from './historical-track-identity.js';
import {reviewedExceptionHold} from './historical-exception-holds.js';
const dayKey=(track,date)=>JSON.stringify([trackKey(track),date]);
const raceKey=(track,date,n)=>JSON.stringify([trackKey(track),date,Number(n)]);
const sorted=a=>[...a].sort((x,y)=>x.localeCompare(y));
const byDay=(a,b)=>a.date.localeCompare(b.date)||a.track.localeCompare(b.track);
const numberSort=(a,b)=>a-b;
export function historicalCoverageView(records,charts,{selectedTrack='',nonRunKeys=new Set()}={}){
 const options=new Map(),days=new Map(),retained=new Map(),retainedPP=new Set(),nonRun=new Set();
 const addTrack=raw=>{const k=trackKey(raw);if(k&&!options.has(k))options.set(k,cleanTrackLabel(inventoryTrackLabel(raw)));return k;};
 for(const key of nonRunKeys){const [t,d,n]=JSON.parse(key);nonRun.add(raceKey(t,d,n));}
 const selected=trackKey(selectedTrack);
 const inScope=t=>!selected||trackKey(t)===selected;
 let evidenceRecords=0;
 for(const c of records){
  const s=c.snapshot,k=dayKey(s.track,s.date);addTrack(s.track);
  if(!inScope(s.track))continue;evidenceRecords++;
  if(!days.has(k))days.set(k,{track:inventoryTrackLabel(s.track),date:s.date,races:new Set(),official:new Set(),holds:new Map(),chartFiles:new Set(),ppFiles:new Set()});
  const day=days.get(k);
  for(const src of s.sources??[])if(src.name)day.ppFiles.add(src.name);
  for(const r of s.races){const n=Number(r.race.number),o=c.officials?.[n];day.races.add(n);if(o?.verified===true)day.official.add(n);if(o?.sourceRef)day.chartFiles.add(o.sourceRef);const h=reviewedExceptionHold(s,n,o);if(h){const signature=JSON.stringify(h); if(!day.holds.has(n))day.holds.set(n,new Map());day.holds.get(n).set(signature,h);}else if(o?.exceptionReview){if(!day.holds.has(n))day.holds.set(n,new Map());day.holds.get(n).set("invalid",null);}}
  for(const input of c.pendingInputs??[]){const card=input.card;if(!card)continue;for(const n of Object.keys(card.races??{}))retainedPP.add(raceKey(card.track,card.date,n));}
 }
 for(const chart of charts)for(const identity of chart.parsed.identities??[]){
  addTrack(identity.track);if(!inScope(identity.track))continue;const k=dayKey(identity.track,identity.date),n=Number(identity.race);
  if(!retained.has(k))retained.set(k,{track:inventoryTrackLabel(identity.track),date:identity.date,races:new Map(),files:new Set()});
  const day=retained.get(k);day.files.add(chart.file);
  if(!day.races.has(n))day.races.set(n,{files:new Set(),readable:false,reasons:new Set()});
  const r=day.races.get(n);r.files.add(chart.file);
  r.readable ||= (chart.parsed.races??[]).some(x=>Number(x.race)===n&&x.verified===true);
  for(const reason of (chart.parsed.pending??[]).filter(x=>Number(x.race)===n).map(x=>x.reason).filter(Boolean))r.reasons.add(reason);
 }
 const isNonRun=(d,n)=>nonRun.has(raceKey(d.track,d.date,n));
 const storedDays=[...days.values()].sort(byDay);
 const needs=[],awaiting=[],partial=[],reviewed=[];
 const chartIssue=r=>sorted(r?.reasons??[]).join('; ')||'official result unavailable';
 const pendingAction=(day,r,chartDay)=>r?.readable?'Retained official result; reconciliation needed':r?'Retained chart; '+chartIssue(r):chartDay?'Retained chart does not cover this race':day.chartFiles.size?'Chart filename recorded for this card; inspect source before locating Equibase PDF':'No retained chart evidence; locate Equibase PDF';
 for(const day of storedDays){
  const cd=retained.get(dayKey(day.track,day.date));
  day.pending=[...day.races].filter(n=>!day.official.has(n)&&!isNonRun(day,n)).sort(numberSort);
  const entries=day.pending.flatMap(n=>{const candidates=day.holds.get(n);if(candidates?.size!==1)return [];const h=[...candidates.values()][0];return h?[{number:n,action:h.category+' — '+h.reason,files:[h.sourceRef],...h}]:[];});
  const held=new Set(entries.map(e=>e.number));
  day.reviewedHolds=entries.length;
  day.unreviewed=day.pending.filter(n=>!held.has(n));
  if(entries.length)reviewed.push({...day,entries});
  if(day.unreviewed.length)needs.push({...day,entries:day.unreviewed.map(n=>({number:n,action:pendingAction(day,cd?.races.get(n),cd),files:sorted(cd?.races.get(n)?.files??cd?.files??[]),recordedChartFiles:sorted(day.chartFiles)}))});
 }
 for(const [key,cd] of retained){
  const day=days.get(key);const entries=[];
  for(const [n,r] of cd.races){
   if(day?.races.has(n)||isNonRun(cd,n))continue;
   const ppRetained=retainedPP.has(raceKey(cd.track,cd.date,n));
   const action=!r.readable?(day||r.reasons.size?'Retained chart; '+chartIssue(r)+'; no race snapshot — review before requesting PP':'Locate matching PP PDF; retained chart not verified'):ppRetained?'Retained PP and official chart; reconstruct race snapshot':day?'Card already stored; race snapshot absent — check original PP and reconciliation':'Locate matching PP PDF';
   entries.push({number:n,action,files:sorted(r.files)});
  }
  if(entries.length)(day?partial:awaiting).push({track:cd.track,date:cd.date,entries:entries.sort((a,b)=>a.number-b.number),ppFiles:sorted(day?.ppFiles??[])});
 }
 const trackOptions=[...options].map(([value,label])=>({value,label})).sort((a,b)=>a.label.localeCompare(b.label));
 const nonRunCount=[...nonRun].filter(k=>!selected||JSON.parse(k)[0]===selected).length;
 return {trackOptions,storedDays,resultsNeedingAttention:needs,reviewedExceptionHolds:reviewed,reviewedHoldCount:storedDays.reduce((sum,d)=>sum+d.reviewedHolds,0),unreviewedRaces:storedDays.reduce((sum,d)=>sum+d.unreviewed.length,0),awaitingPP:awaiting.sort(byDay),partialCards:partial.sort(byDay),evidenceRecords,nonRunCount,
  uniqueRaces:storedDays.reduce((sum,d)=>sum+d.races.size,0),verifiedRaces:storedDays.reduce((sum,d)=>sum+d.official.size,0),pendingRaces:storedDays.reduce((sum,d)=>sum+d.pending.length,0)};
}

