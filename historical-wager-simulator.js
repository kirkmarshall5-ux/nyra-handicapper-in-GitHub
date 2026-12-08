import {verifyOfficial} from './historical-results.js';
import {paperEligibility} from './paper-results.js';
const cents=x=>Math.round(x*100)/100;
const program=h=>String(h?.n??'').trim();
export function settleCustomWagers(r,official,model,config){
 const {win=0,place=0,exacta=0,tickets=[]}=config;
 for(const x of [win,place,exacta])if(!Number.isFinite(x)||x<0||cents(x)!==x)throw Error('Invalid wager amount');
 if(!Array.isArray(tickets)||(!win&&!place&&(!exacta||!tickets.length)))throw Error('No active wagers');
 const excluded=reason=>({included:false,reason,stake:0,returned:0,wagers:[]});
 const eligibility=paperEligibility(model,r.field,r.race);
 if(r.cancelled||!eligibility.included)return excluded(r.cancelled?'Race cancelled':eligibility.reasons.join('; '));
 const ranks=model.rankings.map(program),first=ranks[0],pairs=new Map();
 if(exacta)for(const pair of tickets){
 if(!Array.isArray(pair)||pair.length!==2||pair.some(n=>!Number.isInteger(n)||n<1))throw Error('Invalid rank ticket');
 const [a,b]=pair.map(n=>ranks[n-1]);
 if(!a||!b||a===b)return excluded('Requested exacta rank unavailable or identical');
 pairs.set(JSON.stringify([a,b]),[a,b]);
 }
 try{verifyOfficial(r,official,{win,place,exacta:pairs.size?exacta:0});}catch(e){return excluded(e.message);}
 const [winner,second]=official.finish.map(String),wagers=[];
 const add=(type,cost,hit,payout,selection)=>wagers.push({type,cost,hit,returned:hit?cents(payout):0,selection});
 if(win)add('win',win,first===winner,official.win2*win/2,[first]);
 if(place)add('place',place,[winner,second].includes(first),official.place2?.[first]*place/2,[first]);
 for(const [a,b] of pairs.values())add('exacta',exacta,a===winner&&b===second,official.exactaPay*exacta/official.exactaBase,[a,b]);
 const stake=cents(wagers.reduce((s,w)=>s+w.cost,0)),returned=cents(wagers.reduce((s,w)=>s+w.returned,0));
 return {included:true,stake,returned,net:cents(returned-stake),roi:100*(returned/stake-1),firstChoiceWinner:first===winner,exactaHit:wagers.some(w=>w.type==='exacta'&&w.hit),wagers,theoreticalScaling:true};
}
