// Research-only aggregation. Re-evaluate sealed captures against official charts;
// never accept retrospective model rankings or a caller-supplied ROI.
import {evaluateForwardCandidate,validateSeal,VERSIONS} from './combo-forward-validation.mjs';
import {registryKey} from './combo-forward-registry.mjs';
export const CHECKPOINT=100;
const ids=Object.keys(VERSIONS);
const currencies=['USD','CAD'];
const currency=r=>/^woodbine$/i.test(r.track.trim())?'CAD':'USD';
const order=(a,b)=>a.race.date.localeCompare(b.race.date)||a.race.track.localeCompare(b.race.track)||a.race.number-b.race.number;
export function summarizeForwardCohort(entries,{now=Date.now(),openingCents=20000}={}){
 if(!Array.isArray(entries)||!Number.isSafeInteger(openingCents)||openingCents<0)throw Error('Invalid cohort input');
 const groups=new Map(),invalid=[];
 for(const entry of entries){
  try{
   const race=validateSeal(entry.seal).race,key=registryKey(race);
   const group=groups.get(key)??[];group.push({...entry,race,key});groups.set(key,group);
  }catch(e){invalid.push(e.message);}
 }
 const settled=[],blocked=[],pending=[];
 for(const group of groups.values()){
  const first=group[0];
  // No replacement if the same identity has two different frozen captures.
  if(group.some(x=>x.seal.digestSha256!==first.seal.digestSha256)){blocked.push({race:first.race,reason:'Conflicting frozen captures'});continue;}
  const withChart=group.filter(x=>x.official);
  if(!withChart.length){pending.push(first.race);continue;}
  try{
   const evaluated=withChart.map(x=>({result:evaluateForwardCandidate(x.seal,x.official,{now}),official:x.official}));
   const sig=x=>JSON.stringify([x.result,x.official.finish,x.official.win2,x.official.exactaPay,x.official.exactaBase,x.official.sourceRef,x.official.sourceSha256??null,x.official.actualPostTime?.verified?x.official.actualPostTime.utc:null]);
   if(evaluated.some(x=>sig(x)!==sig(evaluated[0])))throw Error('Conflicting verified settlements');
   settled.push({race:first.race,key:first.key,currency:currency(first.race),...evaluated[0].result,winPayCents:Math.round(evaluated[0].official.win2*100),exactaPayCents:Math.round(evaluated[0].official.exactaPay*200/evaluated[0].official.exactaBase)});
  }catch(e){blocked.push({race:first.race,reason:e.message});}
 }
 settled.sort(order);
 const common=settled.filter(x=>x.common),byCurrency={};
 for(const c of currencies){
  const cohort=common.filter(x=>x.currency===c),models={};
  for(const id of ids){
   let stake=0,returned=0,wins=0,exactas=0,winReturned=0,exactaReturned=0,balance=openingCents,peak=openingCents,drawdown=0,run=0,longestLoss=0,noPay=0,longestNoPay=0;
   for(const x of cohort){
    const m=x.results.find(y=>y.model===id),net=m.returnedCents-m.stakeCents;
    stake+=m.stakeCents;returned+=m.returnedCents;wins+=Number(m.win);exactas+=Number(m.exacta);winReturned+=m.win?x.winPayCents:0;exactaReturned+=m.exacta?x.exactaPayCents:0;
    balance+=net;peak=Math.max(peak,balance);drawdown=Math.max(drawdown,peak-balance);
    run=net<0?run+1:0;longestLoss=Math.max(longestLoss,run);
    noPay=m.returnedCents===0?noPay+1:0;longestNoPay=Math.max(longestNoPay,noPay);
   }
   models[id]={races:cohort.length,stakeCents:stake,returnedCents:returned,roi:stake?(returned-stake)/stake:null,wins,winPct:cohort.length?wins/cohort.length:null,exactas,winROI:cohort.length?winReturned/(200*cohort.length)-1:null,exactaROI:cohort.length?exactaReturned/(600*cohort.length)-1:null,drawdownCents:drawdown,longestLoss,longestNoPay};
  }
  byCurrency[c]={common:cohort.length,models};
 }
 return {status:'LOCAL_FORWARD_RESEARCH_NOT_INDEPENDENTLY_TIMESTAMPED',checkpoint:CHECKPOINT,commonSettled:common.length,remaining:Math.max(0,CHECKPOINT-common.length),checkpointReached:common.length>=CHECKPOINT,uniqueCaptures:groups.size,settled:settled.length,noncommon:settled.length-common.length,pending,blocked,invalid,byCurrency,commonKeys:common.map(x=>x.key),order:'Date, track, race number; not actual cross-track post-time order'};
}
