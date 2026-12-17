import {verifyOfficial} from './historical-results.js';
import {key3Plan} from './race-day-dashboard.js';
// Accept only a frozen CA-2 result for the reconciled snapshot field.
export function settleKey3(r,official,ca2){
 const base={track:r.race.track,date:r.race.date,race:r.race.number,model:'ca2Key3'};
 const pass=reason=>({...base,included:false,reason,stake:0,returned:0,wagers:[],exactaHit:false});
 if(r.cancelled)return pass('Race cancelled');
 const name=h=>String(h.name??'').replace(/\s*\([A-Za-z]{2,3}\)\s*$/,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 if(r.field.some(h=>Object.prototype.hasOwnProperty.call(r.fts_research??{},name(h))))return pass('First-time starter race: research only');
 const plan=key3Plan(ca2,r.field.map(h=>String(h.n)));
 if(plan.decision!=='RATEABLE')return pass(plan.reason);
 const [winner,second]=verifyOfficial(r,official,{exacta:2});
 const wagers=plan.tickets.map(t=>{const hit=t.first===winner&&t.second===second;return {...t,hit,cost:t.amount,returned:hit?official.exactaPay*t.amount/official.exactaBase:0};});
 return {...base,included:true,stake:plan.total,returned:wagers.reduce((s,w)=>s+w.returned,0),wagers,exactaHit:wagers.some(w=>w.hit),sourceRef:official.sourceRef};
}
export function summarizeKey3(rows){
 const seen=new Set();let stake=0,returned=0,hits=0,races=0;
 for(const r of rows){const k=JSON.stringify([r.track,r.date,Number(r.race)]);if(seen.has(k))throw Error('Duplicate Key 3 race');seen.add(k);if(!r.included)continue;races++;stake+=r.stake;returned+=r.returned;hits+=Number(r.exactaHit);}
 return {races,excluded:rows.length-races,hits,hitRate:races?100*hits/races:null,stake,returned,profit:returned-stake,roi:stake?100*(returned-stake)/stake:null};
}
