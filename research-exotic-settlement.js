import {verifyOfficial} from './historical-results.js';
import {paperEligibility} from './paper-results.js';
import {settleVertical} from './research-vertical-exotics.js';
// Research-only adapter. Require a separately validated payout record.
export function settleResearchExotic(r,o,m,{type,positions,base,evidence}){
 const excluded=reason=>({included:false,reason,stake:0,returned:0,wagers:[]});
 try{
 if(!['trifecta','superfecta'].includes(type)||positions.length!==(type==='trifecta'?3:4))throw Error('Invalid exotic structure');
 if(r.cancelled||!paperEligibility(m,r.field,r.race).included)throw Error('Race or model ineligible');
 if(r.fts_research&&r.field.some(h=>Object.hasOwn(r.fts_research,String(h.name??h.horse??'').replace(/\s*\([A-Za-z]{2,3}\)\s*$/,'').toLowerCase().replace(/[^a-z0-9]/g,''))))throw Error('First-time starter race: research only');
 const finish=verifyOfficial(r,o);
 if(!evidence||evidence.verified!==true||!String(evidence.sourceRef||'').trim()||evidence.type!==type||evidence.track!==r.race.track||evidence.date!==r.race.date||Number(evidence.race)!==Number(r.race.number)||JSON.stringify(evidence.finish?.map(String))!==JSON.stringify(finish.slice(0,positions.length)))throw Error('Verified matching exotic payout unavailable');
 const rankings=m.rankings.map(h=>String(h.n??h.program??'').trim());
 const result=settleVertical({positions,rankings,finish,base,payout:evidence.payout,payoutBase:evidence.base});
 return {...result,included:true,firstChoiceWinner:rankings[0]===finish[0],roi:100*result.net/result.stake,wagers:[{type,cost:result.stake,returned:result.returned,hit:result.hits>0}],theoreticalScaling:true};
 }catch(e){return excluded(e.message);}
}
