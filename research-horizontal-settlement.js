import {settleHorizontal} from './research-horizontal-exotics.js';
import {verifyOfficial} from './historical-results.js';
import {paperEligibility} from './paper-results.js';
// One official pool, one model/version, consecutive verified races.
export function settleResearchHorizontal(entries,{ranks,base,evidence}){
 const excluded=reason=>({included:false,reason,stake:0,returned:0});
 try{
 if(!Array.isArray(entries)||entries.length<2||entries.length>6||ranks.length!==entries.length)throw Error('Invalid leg count');
 const first=entries[0],last=entries.at(-1),type=entries.length===2?'double':'pick'+entries.length;
 if(!evidence||evidence.verified!==true||evidence.nonstandard||!String(evidence.sourceRef||'').trim()||evidence.type!==type||evidence.track!==first.r.race.track||evidence.date!==first.r.race.date||Number(evidence.startRace)!==Number(first.r.race.number)||Number(evidence.endRace)!==Number(last.r.race.number))throw Error('Matching verified pool evidence required');
 const legs=entries.map(({r,o,m},i)=>{
 if(m.id!==first.m.id||m.model_id!==first.m.model_id||r.cancelled||!paperEligibility(m,r.field,r.race).included)throw Error('Ineligible or inconsistent model leg');
 if(r.fts_research&&r.field.some(h=>Object.hasOwn(r.fts_research,String(h.name??h.horse??'').replace(/\s*\([A-Za-z]{2,3}\)\s*$/,'').toLowerCase().replace(/[^a-z0-9]/g,''))))throw Error('First-time starter leg');
 const finish=verifyOfficial(r,o);
 return {race:Number(r.race.number),track:r.race.track,date:r.race.date,verified:true,rankings:m.rankings.map(h=>String(h.n??h.program??'').trim()),winner:finish[0],ranks:ranks[i]};
 });
 if(JSON.stringify(evidence.winners?.map(String))!==JSON.stringify(legs.map(l=>l.winner)))throw Error('Pool winning sequence differs from official results');
 const result=settleHorizontal({legs,base,payout:evidence.payout,payoutBase:evidence.base});
 return {...result,included:true,roi:100*result.net/result.stake};
 }catch(e){return excluded(e.message);}
}
