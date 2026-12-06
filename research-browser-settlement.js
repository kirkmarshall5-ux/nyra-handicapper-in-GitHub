import {evaluateHistoricalCard,STRATEGIES} from './historical-results.js';
import {paperEligibility} from './paper-results.js';

export function verifyBrowserSettlement(snapshot,officials,strategyId){
 const s=STRATEGIES[strategyId];if(!s)throw Error('Unknown strategy');
 const production=evaluateHistoricalCard(snapshot,officials,strategyId);
 const checks=[],totals=new Map();
 const cents=x=>Math.round(x*100);
 for(const r of snapshot.races){
 const o=officials[String(r.race.number)];
 for(const m of r.models){
 const actual=production.rows.find(x=>String(x.race)===String(r.race.number)&&x.model===m.id);
 if(!o?.verified||!actual){checks.push({race:r.race.number,model:m.id,pass:false,reason:'Missing verified settlement'});continue;}
 const included=!r.cancelled&&paperEligibility(m,r.field,r.race).included;
 const [a,b]=m.rankings.map(h=>String(h.n??h.program??''));
 const [w,p]=o.finish.map(String);
 const tickets=[];
 const add=(type,cost,hit,pay,base)=>{if(cost)tickets.push({type,cost:cents(cost),hit,returned:hit?cents(pay*cost/base):0});};
 if(included){
 add('win',s.win,a===w,o.win2,2);
 add('place',s.place,a===w||a===p,o.place2?.[a],2);
 add('exacta12',s.exacta,a===w&&b===p,o.exactaPay,o.exactaBase);
 add('exacta21',s.exacta,b===w&&a===p,o.exactaPay,o.exactaBase);
 }
 const stake=tickets.reduce((n,t)=>n+t.cost,0),returned=tickets.reduce((n,t)=>n+t.returned,0);
 const pass=actual.included===included&&cents(actual.stake)===stake&&cents(actual.returned)===returned&&actual.wagers.length===tickets.length&&tickets.every(t=>actual.wagers.some(v=>v.type===t.type&&cents(v.cost)===t.cost&&v.hit===t.hit&&cents(v.returned)===t.returned));
 checks.push({race:r.race.number,model:m.id,pass,stake:stake/100,returned:returned/100,included});
 const total=totals.get(m.id)||{stake:0,returned:0,races:0,excluded:0,exactaHits:0,winners:0};total.excluded+=Number(!included);total.exactaHits+=Number(tickets.some(t=>t.type.startsWith('exacta')&&t.hit));total.winners+=Number(included&&a===w);total.stake+=stake;total.returned+=returned;total.races+=Number(included);totals.set(m.id,total);
 }
 }
 const summary=[...totals].map(([id,t])=>{const roi=t.stake?100*(t.returned/t.stake-1):null,a=production.summary.find(x=>x.id===id);return {id,races:t.races,excluded:t.excluded,exactaHits:t.exactaHits,winners:t.winners,stake:t.stake/100,returned:t.returned/100,roi,pass:!!a&&a.races===t.races&&a.excluded===t.excluded&&a.exactaHits===t.exactaHits&&a.winners===t.winners&&cents(a.stake)===t.stake&&cents(a.returned)===t.returned&&(roi===null?a.roi===null:Math.abs(a.roi-roi)<1e-9)};});
 return {pass:checks.length>0&&checks.every(c=>c.pass)&&summary.every(c=>c.pass)&&!production.pending.length,checks,summary,pending:production.pending,method:'Separate ticket arithmetic; shared production eligibility policy'};
}
