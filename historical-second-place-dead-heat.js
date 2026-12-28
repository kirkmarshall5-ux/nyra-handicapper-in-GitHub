// Explicitly reviewed second-place dead heats: isolated retrospective research.
// Do NOT enable the standard official/archival gate with this module. Its
// consumers still assume one runner-up and one scalar exacta payout.
import {paperEligibility} from './paper-results.js';
export const SECOND_PLACE_DEAD_HEAT='SECOND_PLACE_DEAD_HEAT_RESEARCH_V1';
const p=h=>String(h?.n??h?.program??'').trim();
const name=h=>String(h?.name??h?.horse??'').replace(/\s*\([A-Za-z]{2,3}\)\s*$/,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const validProgram=n=>typeof n==='string'&&/^\d+$/.test(n);
const cents=x=>Math.round(x*100)/100;
const positiveMoney=x=>typeof x==='number'&&Number.isFinite(x)&&x>0&&cents(x)===x;
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exactKeys=(obj,keys)=>record(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const sameField=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length>=3&&a.length===b.length&&[a,b].every(z=>z.every(h=>validProgram(p(h))&&name(h))&&new Set(z.map(p)).size===z.length&&new Set(z.map(name)).size===z.length)&&a.every(h=>b.some(x=>p(h)===p(x)&&name(h)===name(x)));
const fail=reason=>{throw Error('Second-place dead-heat research: '+reason);};

export function verifySecondPlaceDeadHeat(r,o){
 if(!o||o.verified!==true||o.nonstandard!==true||o.nonstandardKind!==SECOND_PLACE_DEAD_HEAT||o.reviewScope!=='RESEARCH_ONLY'||typeof o.sourceRef!=='string'||!o.sourceRef.trim()||!(/^[a-f0-9]{64}$/).test(o.sourceSha256??''))fail('explicit reviewed chart reference and source hash required');
 if(o.chartIssue||o.refund||o.cancelled||o.coupled||o.disqualifications?.length||Object.hasOwn(o,'exactaPay'))fail('unsupported exception or ambiguous scalar payout');
 if(!r?.race||!r.race.track||!r.race.date||o.track!==r.race.track||o.date!==r.race.date||!Number.isInteger(Number(o.race))||Number(o.race)<1||Number(o.race)!==Number(r.race.number)||o.surface!==r.race.surface||!o.surface||!o.distance||String(o.distance)!==String(r.race.distance))fail('chart and corrected snapshot identity/conditions differ');
 if(!sameField(r.field,o.field))fail('complete matching uncoupled starter roster required');
 const finish=o.finish;
 if(!Array.isArray(finish)||finish.length!==r.field.length||finish.some(n=>!validProgram(n))||new Set(finish).size!==finish.length||finish.some(n=>!r.field.some(h=>p(h)===n)))fail('complete unique chart listing required');
 const [winner,...rest]=finish,seconds=rest.slice(0,2),tie=o.finishTies?.[0];
 if(!Array.isArray(o.finishTies)||o.finishTies.length!==1||tie?.place!==2||!Array.isArray(tie.programs)||tie.programs.length!==2||new Set(tie.programs).size!==2||tie.programs.some(n=>!validProgram(n)||!seconds.includes(n)))fail('exactly two explicitly tied second-place programs required');
 if(!exactKeys(o.officialPositions,finish)||finish.some((n,i)=>o.officialPositions[n]!== (i===2?2:i+1)))fail('official positions must show two seconds and no third');
 const placePrograms=[winner,...seconds], exactaKeys=seconds.map(n=>winner+'-'+n);
 if(!positiveMoney(o.win2)||!positiveMoney(o.exactaBase)||!exactKeys(o.place2,placePrograms)||placePrograms.some(n=>!positiveMoney(o.place2[n]))||!exactKeys(o.exactaPayouts,exactaKeys)||exactaKeys.some(k=>!positiveMoney(o.exactaPayouts[k])))fail('all three place payouts and both separate winning exacta payouts required');
 return {winner,seconds:[...seconds].sort((a,b)=>Number(a)-Number(b)),placePrograms,exactaKeys};
}

export function settleReviewedSecondPlace(r,o,model,{win=0,place=0,exacta=0,tickets=[]}={}){
 const result=verifySecondPlaceDeadHeat(r,o);
 if([win,place,exacta].some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0||cents(n)!==n)||!Array.isArray(tickets)||(!win&&!place&&(!exacta||!tickets.length))||(exacta===0&&tickets.length)||(exacta>0&&!tickets.length))fail('invalid or empty wager configuration');
 const base={track:r.race.track,date:r.race.date,race:Number(r.race.number),model:model.id,modelVersion:model.model_id??null,scope:'RESEARCH_ONLY',actualWinner:result.winner,actualSeconds:result.seconds,actualSecond:null,sourceRef:o.sourceRef};
 const excluded=reason=>({...base,included:false,reason,stake:0,returned:0,wagers:[],exactaHit:false,exactaWinningTickets:0});
 if(r.cancelled||r.race.cancelled)return excluded('Race cancelled');
 if(r.field.some(h=>Object.hasOwn(r.fts_research??{},name(h))))return excluded('First-time starter race: research only');
 const eligibility=paperEligibility(model,r.field,r.race);
 if(!eligibility.included)return excluded(eligibility.reasons.join('; '));
 if(!model.rankings.every((h,i)=>h.rank===i+1))return excluded('Sequential model ranks required');
 const ranks=model.rankings.map(p),first=ranks[0],pairs=new Set(),wagers=[];
 const add=(type,cost,pay,selection)=>wagers.push({type,cost,hit:pay>0,returned:cents(pay),selection});
 if(win)add('win',win,first===result.winner?o.win2*win/2:0,[first]);
 if(place)add('place',place,Object.hasOwn(o.place2,first)?o.place2[first]*place/2:0,[first]);
 for(const pair of tickets){
  if(!Array.isArray(pair)||pair.length!==2||pair.some(n=>!Number.isInteger(n)||n<1)||pair[0]===pair[1])fail('invalid rank ticket');
  const [a,b]=pair.map(n=>ranks[n-1]);if(!a||!b)return excluded('Requested exacta rank unavailable');
  const k=a+'-'+b;
  if(pairs.has(k))continue; // same as ordinary custom wagers
  pairs.add(k);
  add('exacta',exacta,Object.hasOwn(o.exactaPayouts,k)?o.exactaPayouts[k]*exacta/o.exactaBase:0,[a,b]);
 }
 const stake=cents(wagers.reduce((s,w)=>s+w.cost,0)),returned=cents(wagers.reduce((s,w)=>s+w.returned,0));
 const exactaWinningTickets=wagers.filter(w=>w.type==='exacta'&&w.hit).length;
 return {...base,included:true,stake,returned,net:cents(returned-stake),roi:100*(returned/stake-1),firstChoiceWinner:first===result.winner,exactaHit:exactaWinningTickets>0,exactaWinningTickets,wagers,theoreticalScaling:true};
}
