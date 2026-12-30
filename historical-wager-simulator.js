import {officialPlacePrograms,officialExactaPayout} from './historical-finish-ties.js';
import {verifyOfficial} from './historical-results.js';
import {paperEligibility} from './paper-results.js';
const cents=x=>Math.round(x*100)/100;
const program=h=>String(h?.n??h?.program??'').trim();
export function settleCustomWagers(r,official,model,config){
 const {win=0,place=0,exacta=0,tickets=[]}=config;
 for(const x of [win,place,exacta])if(!Number.isFinite(x)||x<0||cents(x)!==x)throw Error('Invalid wager amount');
 if(!Array.isArray(tickets)||(!win&&!place&&(!exacta||!tickets.length)))throw Error('No active wagers');
 const excluded=reason=>({included:false,reason,stake:0,returned:0,wagers:[]});
 const activeFTS=!!r.fts_research&&r.field.some(h=>Object.prototype.hasOwnProperty.call(r.fts_research,String(h?.name??h?.horse??'').replace(/\s*\([A-Za-z]{2,3}\)\s*$/,'').toLowerCase().replace(/[^a-z0-9]/g,'')));
 if(activeFTS)return excluded('First-time starter race: research only');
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
 const [winner]=official.finish.map(String),placed=officialPlacePrograms(official),wagers=[];
 const add=(type,cost,hit,payout,selection)=>wagers.push({type,cost,hit,returned:hit?cents(payout):0,selection});
 if(win)add('win',win,first===winner,official.win2*win/2,[first]);
 if(place)add('place',place,placed.includes(first),official.place2?.[first]*place/2,[first]);
 for(const [a,b] of pairs.values()){const payout=officialExactaPayout(official,a,b);add('exacta',exacta,payout!==null,payout*exacta/official.exactaBase,[a,b]);}
 const stake=cents(wagers.reduce((s,w)=>s+w.cost,0)),returned=cents(wagers.reduce((s,w)=>s+w.returned,0));
 return {included:true,stake,returned,net:cents(returned-stake),roi:100*(returned/stake-1),firstChoiceWinner:first===winner,exactaHit:wagers.some(w=>w.type==='exacta'&&w.hit),wagers,theoreticalScaling:true};
}

export function primePowerHybrid(r,model,config,{includeSecond=true}={}){
 const pp=r.models.find(m=>m.id==='primePower');
 if(!pp||!paperEligibility(pp,r.field,r.race).included)return {available:false,reason:'Complete Prime Power reference unavailable'};
 const ranks=model.rankings.map(program),excluded=new Set(ranks.slice(0,includeSecond?2:1));
 const extra=pp.rankings.find(h=>!excluded.has(program(h)));
 const rank=extra?ranks.indexOf(program(extra))+1:0;
 if(!rank)return {available:false,reason:'Distinct Prime Power companion unavailable'};
 return {available:true,config:{...config,tickets:[...(includeSecond?[[1,2]]:[]),[1,rank]]}};
}

export function historicalPP60D15(r,model){
 const base={win:2,place:2,exacta:0,tickets:[]};
 if(model.id!=='brisResearch'||!paperEligibility(model,r.field,r.race).included)return {available:false,reason:'Eligible RR required'};
 if(!['Dirt','Turf','Synth'].includes(r.race.surface))return {available:true,config:base,reason:'Surface not eligible for exactas'};
 const pp=r.models.find(m=>m.id==='primePower');
 if(!pp||!paperEligibility(pp,r.field,r.race).included||pp.rankings.some(h=>!Number.isFinite(h.score)))return {available:false,reason:'Historical numerical Prime Power evidence missing'};
 const ranks=model.rankings.map(program),sorted=[...pp.rankings].sort((a,b)=>b.score-a.score||program(a).localeCompare(program(b),undefined,{numeric:true}));
 const second=sorted.find(h=>program(h)===ranks[1]);
 if(!second)return {available:false,reason:'RR second choice missing in PP'};
 const rank=1+sorted.filter(h=>h.score>second.score).length;
 if(rank>Math.ceil(r.field.length*.6)||sorted[0].score-second.score>15+1e-9)return {available:true,config:base,reason:'PP60-D15 threshold not met'};
 const extra=sorted.find(h=>!ranks.slice(0,2).includes(program(h)));
 if(!extra)return {available:true,config:base,reason:'No distinct PP extra'};
 // Historical active-field ranks alone cannot certify original-anchor scratch protection.
 if(r.pp60OriginalAnchorVerified!==true)return {available:false,reason:'Original RR anchor scratch evidence unavailable'};
 return {available:true,config:{...base,exacta:2,tickets:[[1,2],[1,ranks.indexOf(program(extra))+1]]},reason:'PP60-D15 qualifies'};
}

