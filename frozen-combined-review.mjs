// Research-only frozen Combined candidate evaluator. No production imports or changes.
// Result data must not enter predict(). Full verified pre-race field/score or contextual
// trace evidence must be supplied by the calling workflow. This module checks consistency;
// it does not establish external source provenance.
export const VERSION='combined-frozen-2026-12-31-rs3tie-pp07';
const routes={'Dirt sprint':['RR','PP'],'Dirt route':['calendar90','RR within four'],'Turf sprint':['calendar45','RR within four'],'Turf route':['RR','PP'],'Synthetic sprint':['weighted5','RR full field'],'Synthetic route':['calendar90','RR within four']};
const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>x===b[i]);
const full=(a,field)=>Array.isArray(a)&&a.length===field.length&&new Set(a).size===a.length&&a.every(x=>field.includes(x));
const withheld=reason=>({version:VERSION,status:'WITHHELD',reason,baseline:null,candidate:null,trigger:null});
const cents=v=>Number.isSafeInteger(v)&&v>0;
function route(z,rr,pp,kind){
 if(kind==='PP')return [z[0],...pp.filter(n=>n!==z[0])];
 if(kind==='RR full field')return [z[0],...rr.filter(n=>n!==z[0])];
 return [z[0],...rr.filter(n=>z.slice(1,4).includes(n)),...z.slice(4)];
}
export function predict(i){
 if(!i||typeof i!=='object')return withheld('Missing input');
 if(i.baselineDecision!=='RATEABLE')return withheld('Baseline PASS or unavailable');
 if(i.verifiedField!==true||i.verifiedSource!==true||i.baselineParity!==true)return withheld('Unverified field, source or baseline parity');
 const {field,baseline,rr,contender,segment}=i,rule=routes[segment];
 if(!rule||!Array.isArray(field)||field.length<4||field.some(n=>typeof n!=='string'||!n.trim())||new Set(field).size!==field.length)return withheld('Unsupported or invalid field');
 if(!full(baseline,field)||!full(rr,field)||!full(contender,field))return withheld('Incomplete baseline or component order');
 let candidate=[...baseline],trigger=null;
 if(rule[0]==='RR'){
  const {pp,ppScores}=i;if(!full(pp,field)||!ppScores||!field.every(n=>Number.isFinite(ppScores[n])))return withheld('Prime Power evidence incomplete');
  if(pp.some((n,j)=>j&&ppScores[pp[j-1]]<ppScores[n]))return withheld('Prime Power score/order mismatch');
  if(!same(route(rr,rr,pp,rule[1]),baseline))return withheld('Prime Power baseline route mismatch');
  const [a,b]=baseline.slice(2,4),gap=Math.round((ppScores[a]-ppScores[b])*1e6)/1e6;
  if(gap>=0&&gap<=0.7&&rr.indexOf(b)<rr.indexOf(a)&&contender.indexOf(b)<contender.indexOf(a)){
   [candidate[2],candidate[3]]=[candidate[3],candidate[2]];trigger='PP_CLOSE_RR_CONTENDER';
  }
 }else{
  const t=i.context;if(!t||t.method!==rule[0]||!full(t.fp1,field)||!full(t.rs3,field)||!t.gateScores||!field.every(n=>Number.isFinite(t.gateScores[n])&&t.gateScores[n]>=0&&t.gateScores[n]<=1))return withheld('Verified contextual CA-2 trace incomplete');
  const {fp1,rs3,gateScores}=t,gate=[...rr].sort((a,b)=>gateScores[b]-gateScores[a]).slice(0,2);
  const sum=n=>fp1.indexOf(n)+rs3.indexOf(n),ordered=[...fp1].sort((a,b)=>sum(a)-sum(b)),winner=ordered.find(n=>gate.includes(n)),other=gate.find(n=>n!==winner),caOrder=n=>[n,...ordered.filter(h=>h!==n)];
  if(!same(gate,t.gate)||!same(caOrder(winner),t.baselineOrder)||!same(route(caOrder(winner),rr,null,rule[1]),baseline))return withheld('Contextual gate or baseline route mismatch');
  if(sum(winner)===sum(other)&&rs3.indexOf(other)<rs3.indexOf(winner)){
   candidate=route(caOrder(other),rr,null,rule[1]);trigger='CA2_EXACT_SUM_TIE_RS3';
  }
 }
 if(!full(candidate,field))return withheld('Candidate field mismatch');
 return {version:VERSION,status:'EVALUATED',reason:null,baseline:[...baseline],candidate,trigger,field:[...field],segment,raceKey:i.raceKey??null};
}
export function settle(pred,result){
 const fail=reason=>({status:'WITHHELD',reason});
 if(pred?.version!==VERSION||pred.status!=='EVALUATED'||!result||result.verified!==true||result.ordinary!==true||result.currency!=='USD')return fail('Unverified or unsupported settlement');
 if(!Array.isArray(pred.raceKey)||!same(pred.raceKey,result.raceKey))return fail('Prediction and official race identity mismatch');
 if(!full(result.field,pred.field)||!Array.isArray(result.finish)||result.finish.length<2||result.finish[0]===result.finish[1]||!result.finish.slice(0,2).every(n=>pred.field.includes(n)))return fail('Official field or finish mismatch');
 if(!cents(result.winCents)||!cents(result.exactaCents)||!cents(result.baseCents))return fail('Payout evidence incomplete');
 const perf=z=>{let win=z[0]===result.finish[0],exacta=win&&z.slice(1,3).includes(result.finish[1]);return {win:Number(win),exacta:Number(exacta),stakeCents:600,grossCents:Number(win)*result.winCents+Number(exacta)*Math.round(result.exactaCents*200/result.baseCents)};};
 return {status:'SETTLED',baseline:perf(pred.baseline),candidate:perf(pred.candidate)};
}
