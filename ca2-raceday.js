import {activeRunner} from './active-field.js';
import {rankBrisnetResearch} from './brisnet-research.js';
import {evaluateRaw,parseLegacyLocked,parse} from './ca2-profile.mjs';
export const CA2_LOCKED_ID='CA2-v1.0';
export const CA2_CALLS_ID='CA2-v1.0-input-v4';
export function ca2InputVersion(race){return race?.ca2_input_revision==='OPERATOR_CALLS_V1'||race?.horses?.some(h=>h.ratings?.lines?.some(l=>Object.hasOwn(l.source??{},'ca2_calls')))?CA2_CALLS_ID:CA2_LOCKED_ID;}
// Keep the established CA-2 column and its archived identity on the locked reader.
export function rankCA2(race,date){return scoreCA2(race,date,CA2_LOCKED_ID);}
// The verified parser is a prerequisite of the separate Combined validation model.
export function rankCA2Validated(race,date){return scoreCA2(race,date,ca2InputVersion(race));}
function scoreCA2(race,date,model_id){
 const pass=reason=>({model_id,decision:'PASS',reason,order:[]});
 if(!race||!Array.isArray(race.horses)||!/^\d{4}-\d{2}-\d{2}$/.test(date??''))return pass('Missing dated Brisnet race');
 const rr=rankBrisnetResearch(race);
 if(rr?.decision!=='RATEABLE')return pass(rr?.reason||'RR unavailable');
 const entries=race.horses.map(h=>({id:String(h.n),status:activeRunner(h)?'ACTIVE':'SCR',fts:!(Number(h.life_starts??h.lifeStarts)>0),lines:h.ratings?.lines??[]}));
 return {...evaluateRaw(entries,rr.rankings.map(h=>String(h.n)),date,model_id===CA2_CALLS_ID?parse:parseLegacyLocked),model_id};
}
