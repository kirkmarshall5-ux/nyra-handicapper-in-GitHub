import {activeRunner} from './active-field.js';
import {rankBrisnetResearch} from './brisnet-research.js';
import {evaluateRaw,parseLegacyLocked,parse,profile,ca2VerifiedFallbackProfile,CA2_FALLBACK_INPUT} from './ca2-profile.mjs';
import {evaluate} from './ca2.mjs';
export const CA2_LOCKED_ID='CA2-v1.0';
export const CA2_CALLS_ID='CA2-v1.0-input-v4';
export function ca2InputVersion(race){return race?.ca2_input_revision==='OPERATOR_CALLS_V1'||race?.horses?.some(h=>h.ratings?.lines?.some(l=>Object.hasOwn(l.source??{},'ca2_calls')))?CA2_CALLS_ID:CA2_LOCKED_ID;}
// Archived capture, print/reporting and legacy comparisons remain on this exact reader.
export function rankCA2Locked(race,date){return scoreCA2(race,date,CA2_LOCKED_ID);}
// Race Day preview candidate only. Already RATEABLE scores/orders are returned byte-for-byte.
export function rankCA2(race,date){
 const locked=rankCA2Locked(race,date);
 if(locked.decision!=='PASS'||locked.reason!=='Missing active horse profile')return locked;
 const rr=rankBrisnetResearch(race);
 if(rr?.decision!=='RATEABLE')return locked;
 const entries=ca2Entries(race),profiles=Object.create(null),restored=[],unresolved=[];
 for(const e of entries.filter(e=>e.status==='ACTIVE')){
  const original=profile(e.lines,date,parseLegacyLocked);
  if(original){profiles[e.id]=original;continue;}
  const fallback=ca2VerifiedFallbackProfile(e.lines,date);
  if(fallback){profiles[e.id]=fallback;restored.push(e.id);}else unresolved.push(e.id);
 }
 const result=evaluate(entries,rr.rankings.map(h=>String(h.n)),profiles);
 const metadata={input_revision:CA2_FALLBACK_INPUT,preview_only:true,restored,unresolved};
 return result.decision==='RATEABLE'&&restored.length&&unresolved.length===0
  ?{...result,model_id:CA2_LOCKED_ID,fallback_input:{...metadata,status:'RECOVERED'}}
  :{...locked,fallback_input:{...metadata,status:'STILL_PASS'}};
}
// The verified parser is a prerequisite of the separate Combined validation model.
export function rankCA2Validated(race,date){return scoreCA2(race,date,ca2InputVersion(race));}
const ca2Entries=race=>race.horses.map(h=>({id:String(h.n),status:activeRunner(h)?'ACTIVE':'SCR',fts:!(Number(h.life_starts??h.lifeStarts)>0),lines:h.ratings?.lines??[]}));
function scoreCA2(race,date,model_id){
 const pass=reason=>({model_id,decision:'PASS',reason,order:[]});
 if(!race||!Array.isArray(race.horses)||!/^\d{4}-\d{2}-\d{2}$/.test(date??''))return pass('Missing dated Brisnet race');
 const rr=rankBrisnetResearch(race);
 if(rr?.decision!=='RATEABLE')return pass(rr?.reason||'RR unavailable');
 const entries=ca2Entries(race);
 return {...evaluateRaw(entries,rr.rankings.map(h=>String(h.n)),date,model_id===CA2_CALLS_ID?parse:parseLegacyLocked),model_id};
}
