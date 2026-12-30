// Narrowly supported ties: one two-way tie below fourth, or an explicit
// two-way second-place dead heat with every independent payout. No inferred ties.
export const LOWER_DEAD_HEAT='LOWER_FINISH_DEAD_HEAT_V1';
export const SECOND_DEAD_HEAT='SECOND_PLACE_DEAD_HEAT_V1';
export const isSecondPlaceDeadHeat=o=>o?.nonstandardKind===SECOND_DEAD_HEAT;
const positive=n=>typeof n==='number'&&Number.isFinite(n)&&n>0;
const monetary=n=>positive(n)&&Number.isSafeInteger(Math.round(n*100))&&Math.abs(n*100-Math.round(n*100))<1e-7;
const exactKeys=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export function verifyFinishTiePolicy(o){
 const flagged=o?.nonstandard||o?.nonstandardKind!==undefined||o?.finishTies!==undefined||o?.officialPositions!==undefined||o?.exactaPayouts!==undefined;
 if(!flagged)return;
 const fail=()=>{throw Error('Dead heat, coupled entry or nonstandard payout requires manual adjudication; excluded from automatic ROI.');};
 const second=isSecondPlaceDeadHeat(o);
 if(o?.chartIssue||o.nonstandard!==true||(!second&&o.nonstandardKind!==LOWER_DEAD_HEAT)||!Array.isArray(o.finishTies)||o.finishTies.length!==1||!Array.isArray(o.finish)||!o.officialPositions||typeof o.officialPositions!=='object'||Array.isArray(o.officialPositions))fail();
 const tie=o.finishTies[0],finish=o.finish.map(String),positions=o.officialPositions;
 if(!tie||!Number.isInteger(tie.place)||(second?tie.place!==2:tie.place<5)||tie.place>=finish.length||!Array.isArray(tie.programs)||tie.programs.length!==2||tie.programs.some(n=>typeof n!=='string'||!/^\d+$/.test(n))||new Set(tie.programs).size!==2)fail();
 if(new Set(finish).size!==finish.length||finish.some(n=>!/^\d+$/.test(n))||!exactKeys(positions,finish))fail();
 if(!tie.programs.every(n=>finish.slice(tie.place-1,tie.place+1).includes(n)))fail();
 if(finish.some((n,i)=>positions[n]!==((i===tie.place)?tie.place:i+1)))fail();
 if(o.refund||o.cancelled||o.coupled||o.disqualifications?.length||!positive(o.win2)||!positive(o.exactaBase))fail();
 if(second){
  const place=finish.slice(0,3),pairs=place.slice(1).map(n=>place[0]+'-'+n);
  // Only an explicit positioned-chart result, never a manual scalar edit or
  // a previously experimental RESEARCH_ONLY record, can enter this path.
  if(o.verified!==true||o.verification!=='AUTOMATIC_EQUIBASE_CHART'||!String(o.sourceRef||'').trim()||o.reviewScope==='RESEARCH_ONLY'||Object.hasOwn(o,'exactaPay')||
   !monetary(o.win2)||!monetary(o.exactaBase)||!exactKeys(o.place2,place)||place.some(n=>!monetary(o.place2[n]))||!exactKeys(o.exactaPayouts,pairs)||pairs.some(k=>!monetary(o.exactaPayouts[k])))fail();
 }else if(o.exactaPayouts!==undefined||!positive(o.exactaPay)||Object.keys(o.place2||{}).length!==2||finish.slice(0,2).some(n=>!positive(o.place2[n])))fail();
}
// Call only after verification (or use the outputs for display, never admission).
export const officialSecondPrograms=o=>(Array.isArray(o?.finish)?o.finish:[]).slice(1,isSecondPlaceDeadHeat(o)?3:2).map(String);
export const officialPlacePrograms=o=>(Array.isArray(o?.finish)?o.finish:[]).slice(0,isSecondPlaceDeadHeat(o)?3:2).map(String);
export function officialExactaPayout(o,a,b){
 if(isSecondPlaceDeadHeat(o)){const k=String(a)+'-'+String(b);return Object.hasOwn(o.exactaPayouts??{},k)?o.exactaPayouts[k]:null;}
 return String(a)===String(o.finish?.[0])&&String(b)===String(o.finish?.[1])?o.exactaPay:null;
}
// Normalize chart listing only inside the explicitly tied pair. Keep all raw
// records immutable; no different payout map or position map can deduplicate.
export function canonicalTieResult(o){
 if(!isSecondPlaceDeadHeat(o))return o;
 try{verifyFinishTiePolicy(o);}catch{return o;}
 const seconds=officialSecondPrograms(o).sort();
 return {...o,finish:[String(o.finish[0]),...seconds,...o.finish.slice(3)],field:[...(Array.isArray(o.field)?o.field:[])].sort((a,b)=>String(a.n).localeCompare(String(b.n))),finishTies:[{place:2,programs:seconds}]};
}
