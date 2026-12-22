import {recalculate} from './ca2.mjs';
import {parse,profile} from './ca2-profile.mjs';
import {mandatoryPass} from './race-conditions.js';
import {activeRunner} from './active-field.js';
export const VALIDATION_ID='CA2-COMBINED-VALIDATION-v2-shadow';
export const VALIDATION_LABEL='Combined (Validation Needed)';
const normalize=s=>['Synth','Synthetic','Tapeta'].includes(s)?'Synthetic':s;
const program=h=>String(h.n).trim().toUpperCase();
const fail=reason=>({id:VALIDATION_ID,label:VALIDATION_LABEL,decision:'PASS',validation_status:'PENDING',research_only:true,reason,order:[]});
export const routeRules=Object.freeze({'Dirt sprint':{winner:'RR',companions:'PP'},'Dirt route':{winner:'calendar90',companions:'RR within four'},'Turf sprint':{winner:'calendar45',companions:'RR within four'},'Turf route':{winner:'RR',companions:'PP'},'Synthetic sprint':{winner:'weighted5',companions:'RR full field'},'Synthetic route':{winner:'calendar90',companions:'RR within four'}});
const full=(z,f)=>Array.isArray(z)&&z.length===f.length&&new Set(z).size===f.length&&z.every(h=>f.includes(h));
export function routeValidation({surface,distance,field,existingGate,picks}){
 if(existingGate!=='RATEABLE')return fail('Existing CA-2 PASS or unavailable');
 if(!Array.isArray(field)||field.length<4||new Set(field).size!==field.length||!Number.isFinite(distance)||distance<2||distance>32)return fail('Unverified active field or distance');
 const segment=normalize(surface)+' '+(distance>=8?'route':'sprint'),rule=routeRules[segment];if(!rule)return fail('Unsupported race surface');
 if(!full(picks?.RR,field))return fail('Incomplete RR ranking');
 const z=picks[rule.winner];if(!full(z,field))return fail('Required winner ranking unavailable');
 let order;if(rule.companions==='PP'){if(!full(picks.PP,field))return fail('Incomplete Prime Power ranking');order=[z[0],...picks.PP.filter(h=>h!==z[0])];}else if(rule.companions==='RR full field')order=[z[0],...picks.RR.filter(h=>h!==z[0])];else order=[z[0],...picks.RR.filter(h=>z.slice(1,4).includes(h)),...z.slice(4)];
 if(!full(order,field))return fail('Final order does not match active field');
 return {id:VALIDATION_ID,label:VALIDATION_LABEL,decision:'VALIDATION_NEEDED',validation_status:'PENDING',research_only:true,segment,rule,order,reason:null};
}
const wm=(a,w)=>{const z=a.map((v,i)=>[v,w[i]]).sort((a,b)=>a[0]-b[0]);const t=w.reduce((s,v)=>s+v,0)/2;let s=0;for(const [v,k] of z){s+=k;if(s>=t)return v;}};
// The same formula as the fixed source-profile replay (not a new trained model).
export function researchProfile(history,base,{surface,distance,method}){
 const norm=(q,i)=>(q.positions[i]-1)/(q.field-1);
 let a=method==='weighted5'?history.slice(0,5):history.filter(x=>x.days>0&&x.days<=365).slice(0,5);
 if(a.length<2)return base;
 const half=method==='calendar45'?45:90;
 const w=a.map((x,i)=>method==='weighted5'?5-i:Math.pow(.5,x.days/half)*(normalize(x.surface)===normalize(surface)?2:1)*(Math.abs(x.distance-distance)<=1&&(x.distance>=8)===(distance>=8)?1.5:1));
 const mean=fn=>a.reduce((s,x,i)=>s+w[i]*fn(x),0)/w.reduce((s,v)=>s+v,0);
 const z=[mean(x=>norm(x,2)),mean(x=>norm(x,2)-norm(x,3)),mean(x=>norm(x,0)),...(method==='weighted5'?base.slice(3,7):[0,1,2,3].map(i=>wm(a.map(x=>x.pace[i]),w))),base[7]];
 // Permit only numerical round-off at probability boundaries.
 for(const i of [0,2]){if(z[i]<-1e-10||z[i]>1+1e-10)return null;z[i]=Math.max(0,Math.min(1,z[i]));}const end=z[0]-z[1];if(end< -1e-10||end>1+1e-10)return null;if(end<0||end>1)z[1]=z[0]-Math.max(0,Math.min(1,end));return z;
}
export function raceValidation({race,ca2,rr,starterAudit,demonstration,cancelled,sourceMatched=true,todayDistance}){
 if(!sourceMatched||!race)return fail('Matching Brisnet PP required');
 if(demonstration||cancelled||race.equibase_cancelled||mandatoryPass(race))return fail('Race is not eligible for research');
 if(['MISMATCH','UNVERIFIED_ROSTER'].includes(starterAudit?.status))return fail('Official starter roster needs review');
 if(ca2?.decision!=='RATEABLE')return fail(ca2?.reason||'Existing CA-2 PASS or unavailable');
 if(ca2.model_id!=='CA2-v1.0-input-v4')return fail('Verified operator-captured Brisnet PP required; re-upload in candidate parser');
 if(!rr?.available||!rr.complete||rr.decision!=='RATEABLE'||rr.model_id!=='BRISNET-BEST063400-LATE25-EARLY75-20261104')return fail('Verified complete RR ranking required');
 const horses=race.horses.filter(activeRunner),field=horses.map(program);if(horses.some(h=>!(Number(h.life_starts??h.lifeStarts)>0)))return fail('First-time starter or unknown experience');
 const rrank=rr.rankings.map(program),distance=todayDistance,surface=normalize(race.surface);if(!full(ca2.order,field)||!full(rrank,field))return fail('CA-2 or RR order differs from active field');
 if(race.track==='Belmont Park'&&surface==='Synthetic'&&race.date<'2026-12-10')return fail('Unresolved pre-transition synthetic surface label');
 const segment=surface+' '+(distance>=8?'route':'sprint'),rule=routeRules[segment];if(!rule)return fail('Unrecognized surface or distance');
 const picks={RR:rrank};if(rule.winner==='RR'){
  if(horses.some(h=>!Number.isFinite(h.ratings?.prime_power)))return fail('Incomplete Prime Power evidence');
  picks.PP=[...horses].sort((a,b)=>b.ratings.prime_power-a.ratings.prime_power).map(program);
 }else{
  const profiles={};for(const horse of horses){const lines=horse.ratings?.lines??[];const date=race.date;const pars=l=>l.source?.ca2_calls?.status==='OPERATOR_CALLS_VERIFIED'?parse(l):null;const base=profile(lines,date,pars);if(!base)return fail('Verified position/speed profile missing for #'+program(horse));const evidence=lines.filter(l=>typeof l.date==='string'&&l.date<date).sort((a,b)=>b.date.localeCompare(a.date)).flatMap(l=>{const q=pars(l);return q?[{days:(Date.parse(date)-Date.parse(l.date))/86400000,surface:l.surface,distance:l.furlongs,positions:q[0],field:q[1],pace:[l.late,l.speed,l.e1,l.e2]}]:[];});const p=researchProfile(evidence,base,{surface,distance,method:rule.winner});if(!p)return fail('Invalid verified profile for #'+program(horse));profiles[program(horse)]=p;}
  const z=recalculate(rrank,profiles);if(z.decision!=='RATEABLE')return fail(z.reason);picks[rule.winner]=z.order;
 }
 return routeValidation({surface,distance,field,existingGate:ca2.decision,picks});
}
