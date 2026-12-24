// Immutable source archives stay in storage. This narrowly pinned, local
// recovery plan may only affect an analytical projection of exact evidence.
import {trackKey} from './historical-track-identity.js';

// Exact, publicly documented race cancellations. Independent of the backup's
// pinned plan; no source records or rankings are rewritten.
// https://www.nyra.com/aqueduct/news/live-racing-canceled-at-aqueduct-racetrack-on-sunday-november-30/
// https://www.nyra.com/aqueduct/news/nyra-cancels-live-racing-sunday-at-aqueduct/
// https://www.nyra.com/aqueduct/news/live-racing-at-aqueduct-canceled-on-sunday-feb-22-due-to-winter-storm/
const aqueductNonRuns=Object.freeze({
 '2025-11-30':Object.freeze([2,3,4,5,6,7,8,9]),
 '2025-12-14':Object.freeze([1,2,3,4,5,6,7,8]),
 '2026-02-22':Object.freeze([1,2,3,4,5,6,7,8])
});
// https://themintkentuckydowns.com/blog/news/thursday-first-post-moved-to-11-am-ct-with-a-seven-race-card-750000-marsh-mclennan-bowling-green-gold-cup-inv-to-be-run-wednesday-sept-9/
const kentuckyDownsNonRuns=Object.freeze({'2026-09-03':Object.freeze([8,9,10,11])});
const approved='2772cc1ca3862fd6e5ada851f6971d09ebd3d209d8062f8415ec704375335dbe';
const stringify=JSON.stringify;
const identity=s=>stringify([s.track,s.date,s.capturedAt,s.sources]);
const raceKey=(t,d,n)=>stringify([t,d,Number(n)]);
export async function validateCertifiedRecoveryPlan(plan,cryptoImpl=globalThis.crypto){
 if(plan==null)return null;
 if(plan.schema!=='nyra-certified-recovery-plan-v1'||!cryptoImpl?.subtle)throw Error('Unsupported certified database recovery plan');
 const digest=Array.from(new Uint8Array(await cryptoImpl.subtle.digest('SHA-256',new TextEncoder().encode(stringify(plan)))),b=>b.toString(16).padStart(2,'0')).join('');
 if(digest!==approved)throw Error('Unrecognized or modified certified database recovery plan');
 return plan;
}
export function mergeCertifiedRecoveryPlan(existing,incoming){
 if(existing&&incoming&&stringify(existing)!==stringify(incoming))throw Error('Recovery plans conflict; original database retained');
 return existing||incoming||null;
}
export function projectCertifiedRecovery(records,plan){
 if(!plan)return records;
 const index=new Map();
 for(const [i,r] of records.entries()){
  const k=identity(r.snapshot);if(!index.has(k))index.set(k,[]);index.get(k).push([i,r]);
 }
 const masks=new Map(),replacements=new Map();
 const locate=selector=>(index.get(identity(selector))||[]).flatMap(([i,r])=>r.snapshot.races.filter(q=>q.race.number===selector.race.race.number&&stringify(q)===stringify(selector.race)).map(q=>({i,r,q})));
 for(const rule of plan.rules){
  const n=rule.target.race.race.number;
  const matches=locate(rule.target).filter(({r})=>r.officials?.[n]?.verified!==true);
  if(!matches.length)throw Error('Certified recovery source snapshot missing or changed: '+identity(rule.target)+' race '+n);
  if(rule.type==='SUPERSEDE'){
   if(!locate(rule.anchor).some(({r})=>r.officials?.[n]?.verified===true&&stringify(r.officials[n])===stringify(rule.official)))throw Error('Certified recovery verified anchor missing or changed');
   for(const {i} of matches){if(!masks.has(i))masks.set(i,new Set());masks.get(i).add(n);}
  }else if(rule.type==='DISTANCE'){
   for(const {i,q} of matches)replacements.set(i+'|'+n,{...q,race:{...q.race,distance:rule.newDistance}});
  }else throw Error('Unknown certified recovery action');
 }
 return records.map((r,i)=>{
  const races=r.snapshot.races.filter(q=>!masks.get(i)?.has(q.race.number)).map(q=>replacements.get(i+'|'+q.race.number)||q);
  return {...r,snapshot:{...r.snapshot,races}};
 }).filter(r=>r.snapshot.races.length);
}
export function confirmedNonRunKeys(records,charts,plan){
 const keys=new Set();
 const verified=new Set(records.flatMap(r=>Object.entries(r.officials||{}).filter(([,o])=>o?.verified).map(([n])=>raceKey(r.snapshot.track,r.snapshot.date,n))));
 for(const d of plan?.nonRun||[]){
  const key=raceKey(d.track,d.date,d.race);
  if(verified.has(key))continue; // A newly verified result must never be hidden.
  const chart=charts.find(c=>c.sha256===d.sourceSha256&&c.parsed.pending?.some(p=>Number(p.race)===d.race&&p.date===d.date&&p.reason===d.parserPending.reason));
  if(chart)keys.add(key);
 }
 // The official track announcements certify only the listed race identities.
 // Count only existing PP races, and fail closed if verified chart or official
 // evidence contradicts the announcement. Keep the exact stored track key.
 const normalized=(t,d,n)=>raceKey(trackKey(t),d,n);
 const verifiedResults=new Set(records.flatMap(r=>Object.entries(r.officials||{}).filter(([,o])=>o?.verified===true).map(([n])=>normalized(r.snapshot.track,r.snapshot.date,n))));
 for(const chart of charts)for(const o of chart.parsed?.races||[])if(o.verified===true)verifiedResults.add(normalized(o.track,o.date,o.race));
 for(const r of records){
  const {track,date}=r.snapshot;
  const t=trackKey(track);
  const schedule=t==='aqueduct'?aqueductNonRuns:t==='kentuckydowns'?kentuckyDownsNonRuns:null;
  const numbers=schedule&&Object.hasOwn(schedule,date)?schedule[date]:null;
  if(!numbers)continue;
  for(const q of r.snapshot.races||[]){
   const n=Number(q.race.number);
   if(numbers.includes(n)&&!verifiedResults.has(normalized(track,date,n)))keys.add(raceKey(track,date,n));
  }
 }
 return keys;
}
