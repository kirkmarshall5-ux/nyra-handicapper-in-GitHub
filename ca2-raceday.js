import {activeRunner} from './active-field.js';
import {rankBrisnetResearch} from './brisnet-research.js';
import {evaluateRaw} from './ca2-profile.mjs';
export function rankCA2(race,date){
 const pass=reason=>({decision:'PASS',reason,order:[]});
 if(!race||!Array.isArray(race.horses)||!/^\d{4}-\d{2}-\d{2}$/.test(date??''))return pass('Missing dated Brisnet race');
 const rr=rankBrisnetResearch(race);
 if(rr?.decision!=='RATEABLE')return pass(rr?.reason||'RR unavailable');
 const entries=race.horses.map(h=>({id:String(h.n),status:activeRunner(h)?'ACTIVE':'SCR',fts:!(Number(h.life_starts??h.lifeStarts)>0),lines:h.ratings?.lines??[]}));
 return evaluateRaw(entries,rr.rankings.map(h=>String(h.n)),date);
}
