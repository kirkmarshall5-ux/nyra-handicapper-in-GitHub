// Display only: reuse the locked CA-2 parser; never alter model inputs or eligibility.
import {activeRunner} from './active-field.js';
import {ca2InputVersion,CA2_CALLS_ID} from './ca2-raceday.js';
import {parse,profile,parseLegacyLocked,CA2_FALLBACK_INPUT,fallbackProfileEvidence} from './ca2-profile.mjs';
const paceFields=[['e1','E1'],['e2','E2'],['late','Late'],['speed','Speed']];
const positionFields=[...paceFields];
const count=(ls,p)=>ls.filter(p).length;
const starts=h=>h.life_starts??h.lifeStarts;
// Identify which required pace fields really lack two usable values. A
// documented source blank is different from an unverified or absent cell.
// This is diagnostic only; the model still requires two complete lines.
function missingPaceFields(lines){
 return paceFields.flatMap(([k,label])=>{
  const usable=count(lines,l=>Number.isFinite(l[k]));
  if(usable>=2)return [];
  const blanks=count(lines,l=>!Number.isFinite(l[k])&&l.source?.cells?.[k]?.status==='SOURCE_BLANK');
  const unavailable=lines.length-usable-blanks;
  const evidence=[blanks?blanks+' documented source blank'+(blanks===1?'':'s'):null,
   unavailable?unavailable+' unavailable/unverified value'+(unavailable===1?'':'s'):null].filter(Boolean);
  return [label+': '+usable+'/2 usable values'+(evidence.length?' ('+evidence.join('; ')+')':'')];
 });
}
export function ca2PassDiagnostics(race,result,rr){
 if(result?.decision!=='PASS'||!Array.isArray(race?.horses))return [];
 const active=race.horses.filter(activeRunner);
 const parser=(result.model_id??ca2InputVersion(race))===CA2_CALLS_ID?parse:parseLegacyLocked;
 const key=h=>String(h.n);
 const item=(h,reasons)=>({n:key(h),name:h.name??'',reasons});
 if(result.reason==='Missing active horse profile'){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(race.date??''))return [];
  return active.flatMap(h=>{
   const lines=h.ratings?.lines??[];
   if(result.fallback_input?.input_revision===CA2_FALLBACK_INPUT){
    if(!result.fallback_input.unresolved.includes(key(h)))return [];
    const detail=fallbackProfileEvidence(lines,race.date),reasons=[];
    if(Number(starts(h))===1)return [item(h,['Only 1 career start; CA-2 requires at least 2 usable prior starts'])];
    if(detail.verifiedCallLines<2)reasons.push(detail.verifiedCallLines+'/2 verified running-position lines');
    if(detail.completePaceLines<2){
     reasons.push(detail.completePaceLines+'/2 complete pace/speed lines (E1, E2, Late, Speed required)');
     reasons.push(...missingPaceFields(lines.filter(l=>typeof l.date==='string'&&l.date<race.date)));
    }
    else if(!detail.medianPaceVerified)reasons.push('Complete pace figures lack verified source evidence');
    return [item(h,reasons.length?reasons:['Remaining CA-2 profile evidence unverified'])];
   }
   if(profile(lines,race.date,parser))return [];
   const ls=lines.filter(l=>typeof l.date==='string'&&l.date<race.date);
   const positions=count(ls,l=>!!parser(l)),pace=count(ls,l=>paceFields.every(([k])=>Number.isFinite(l[k])));
   const reasons=[];
   if(Number(starts(h))===1)return [item(h,['Only 1 career start; CA-2 requires at least 2 usable prior starts'])];
   if(ls.length<2)return [item(h,[ls.length+' dated prior PP line(s) available; at least 2 required'])];
   if(positions<2){
    reasons.push(positions+'/2 usable running-position lines (positions at calls, finish and field size required)');
    const missing=positionFields.filter(([k])=>count(ls,l=>Number.isInteger(l[k]))<2).map(([,label])=>label);
    if(missing.length)reasons.push('Fewer than 2 lines with '+missing.join(', '));
    else if(ls.length>=2)reasons.push('Other running-position source details could not be verified (including legacy source anchors)');
   }
   if(pace<2){
    reasons.push(pace+'/2 complete pace/speed lines (E1, E2, Late, Speed required)');
    reasons.push(...missingPaceFields(ls));
   }
   return reasons.length?[item(h,reasons)]:[];
  });
 }
 // If the upstream RR gate prevented CA-2 evaluation, report its actual unranked runners.
 // Do not claim that CA-2 individually evaluated those horses.
 if(rr?.available===false)return [];
 if(rr?.decision!=='RATEABLE'&&rr?.unrated?.length){
  return active.flatMap(h=>{
   const u=rr.unrated.find(x=>key(x)===key(h));
   return u?[item(h,(u.reasons?.length?u.reasons:['Required RR evidence unavailable']).map(r=>'RR prerequisite: '+r))]:[];
  });
 }
 if(result.reason==='First-time starter or unknown experience')return active.filter(h=>!(Number(starts(h))>0)).map(h=>item(h,[starts(h)===0?'First-time starter: no prior racing history':'Career experience unverified']));
 return [];
}

