import {distanceIdentity} from './historical-archive-evidence.js';
import {officialExactaPayout} from './historical-finish-ties.js';
import {verifyOfficial} from './historical-results.js';
import {key3Plan} from './race-day-dashboard.js';
// Accept only a frozen CA-2 result for the reconciled snapshot field.
export function settleKey3(r,official,ca2){
 const base={track:r.race.track,date:r.race.date,race:r.race.number,model:'ca2Key3'};
 const pass=reason=>({...base,included:false,reason,stake:0,returned:0,wagers:[],exactaHit:false});
 if(r.cancelled)return pass('Race cancelled');
 const name=h=>String(h.name??'').replace(/\s*\([A-Za-z]{2,3}\)\s*$/,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 if(r.field.some(h=>Object.prototype.hasOwnProperty.call(r.fts_research??{},name(h))))return pass('First-time starter race: research only');
 const plan=key3Plan(ca2,r.field.map(h=>String(h.n)));
 if(plan.decision!=='RATEABLE')return pass(plan.reason);
 const normalized=distanceIdentity(official.distance)===distanceIdentity(r.race.distance)?{...official,distance:r.race.distance}:official;
 verifyOfficial(r,normalized,{exacta:2});
 const wagers=plan.tickets.map(t=>{const payout=officialExactaPayout(official,t.first,t.second),hit=payout!==null;return {...t,hit,cost:t.amount,returned:hit?payout*t.amount/official.exactaBase:0};});
 return {...base,included:true,stake:plan.total,returned:wagers.reduce((s,w)=>s+w.returned,0),wagers,exactaHit:wagers.some(w=>w.hit),sourceRef:official.sourceRef,actualPostTime:official.actualPostTime??null};
}
export function summarizeKey3(rows){
 const seen=new Set();let stake=0,returned=0,hits=0,races=0;
 for(const r of rows){const k=JSON.stringify([r.track,r.date,Number(r.race)]);if(seen.has(k))throw Error('Duplicate Key 3 race');seen.add(k);if(!r.included)continue;races++;stake+=r.stake;returned+=r.returned;hits+=Number(r.exactaHit);}
 return {...key3Risk(rows),races,excluded:rows.length-races,hits,hitRate:races?100*hits/races:null,stake,returned,profit:returned-stake,roi:stake?100*(returned-stake)/stake:null};
}

// Use verified post times when complete; otherwise deterministic date/track/race order.
export function key3Risk(rows){
 const eligible=rows.filter(r=>r.included);
 const verified=eligible.length>0&&eligible.every(r=>r.actualPostTime?.verified===true&&Number.isFinite(Date.parse(r.actualPostTime.utc)));
 const fallback=(a,b)=>a.date.localeCompare(b.date)||a.track.localeCompare(b.track)||Number(a.race)-Number(b.race);
 const ordered=eligible.slice().sort((a,b)=>verified?(Date.parse(a.actualPostTime.utc)-Date.parse(b.actualPostTime.utc)||fallback(a,b)):fallback(a,b));
 let balance=0,peak=0,drawdown=0,streak=0,longest=0;
 for(const r of ordered){balance+=r.returned-r.stake;peak=Math.max(peak,balance);drawdown=Math.max(drawdown,peak-balance);streak=r.exactaHit?0:streak+1;longest=Math.max(longest,streak);}
 return {maximumDrawdown:Math.round(drawdown*100)/100,longestLosingStreak:longest,riskOrder:verified?'verified-post-time':'date-track-race'};
}

// Missing rankings and chart verification failures remain pending, not losses.
export function evaluateKey3Card(snapshot,officials){
 const rows=[],pending=[],seen=new Set();
 for(const r of snapshot.races){
  const n=String(r.race.number);
  if(seen.has(n))throw Error('Duplicate Key 3 snapshot race');seen.add(n);
  if(!r.ca2||r.ca2.version!=='CA2-v1.0'){pending.push({race:n,reason:'Frozen CA-2 evidence unavailable'});continue;}
  const o=officials[n];if(!o){pending.push({race:n,reason:'Official result unavailable'});continue;}
  try{if(JSON.stringify(r.ca2.fieldIdentity)!==JSON.stringify(r.field.map(key3Identity).sort()))throw Error('Frozen CA-2 field identity mismatch');rows.push(settleKey3(r,o,r.ca2));}catch(e){pending.push({race:n,reason:e.message});}
 }
 return {rows,pending,summary:summarizeKey3(rows)};
}

// Bind a frozen result to the exact reconciled field before attaching it to a snapshot.
export function attachKey3Evidence(r,brisRace,ca2){
 const identity=key3Identity;
 if(!brisRace||brisRace.track!==r.race.track||brisRace.date!==r.race.date||Number(brisRace.race)!==Number(r.race.number)||brisRace.surface!==r.race.surface||distanceIdentity(brisRace.dist)!==distanceIdentity(r.race.distance))throw Error('CA-2 source race identity mismatch');
 const a=r.field.map(identity).sort(),b=brisRace.activeField.map(identity).sort();
 if(new Set(a).size!==a.length||JSON.stringify(a)!==JSON.stringify(b))throw Error('CA-2 source field mismatch');
 if(!ca2||!['RATEABLE','PASS'].includes(ca2.decision))throw Error('CA-2 result unavailable');
 if(ca2.decision==='RATEABLE'&&key3Plan(ca2,r.field.map(h=>String(h.n))).decision!=='RATEABLE'&&r.field.length>=4)throw Error('CA-2 rankings incomplete');
 return {...r,ca2:{version:'CA2-v1.0',decision:ca2.decision,reason:ca2.reason??null,order:[...(ca2.order??[])],fieldIdentity:a}};
}

function key3Identity(h){return JSON.stringify([String(h.n??h.program??'').trim(),String(h.name??h.horse??'').replace(/\s*\([A-Za-z]{2,3}\)\s*$/,'').toLowerCase().replace(/[^a-z0-9]/g,'')]);}

