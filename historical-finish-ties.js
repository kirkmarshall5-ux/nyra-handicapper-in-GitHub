// A single explicitly adjudicated two-horse tie below fourth is compatible
// with the existing win/place/exacta-only engines. Never infer ties from order.
export const LOWER_DEAD_HEAT='LOWER_FINISH_DEAD_HEAT_V1';
export function verifyFinishTiePolicy(o){
 const flagged=o?.nonstandard||o?.nonstandardKind!==undefined||o?.finishTies!==undefined||o?.officialPositions!==undefined;
 if(!flagged)return;
 const fail=()=>{throw Error('Dead heat, coupled entry or nonstandard payout requires manual adjudication; excluded from automatic ROI.');};
 if(o?.chartIssue||o.nonstandard!==true||o.nonstandardKind!==LOWER_DEAD_HEAT||!Array.isArray(o.finishTies)||o.finishTies.length!==1||!Array.isArray(o.finish)||!o.officialPositions||typeof o.officialPositions!=='object'||Array.isArray(o.officialPositions))fail();
 const tie=o.finishTies[0],finish=o.finish.map(String),positions=o.officialPositions;
 if(!tie||!Number.isInteger(tie.place)||tie.place<5||tie.place>=finish.length||!Array.isArray(tie.programs)||tie.programs.length!==2||tie.programs.some(n=>typeof n!=='string'||!/^\d+$/.test(n))||new Set(tie.programs).size!==2)fail();
 if(new Set(finish).size!==finish.length||finish.some(n=>!/^\d+$/.test(n))||Object.keys(positions).length!==finish.length)fail();
 if(!tie.programs.every(n=>finish.slice(tie.place-1,tie.place+1).includes(n)))fail();
 if(finish.some((n,i)=>positions[n]!==((i===tie.place)?tie.place:i+1)))fail();
 // No generic exception to refunds or unclear payoffs. The limited scope
 // must be explicitly recorded and supported by ordinary positive payoffs.
 if(o.refund||o.cancelled||o.coupled||o.disqualifications?.length||o.win2<=0||!Number.isFinite(o.win2)||!Number.isFinite(o.exactaBase)||o.exactaBase<=0||!Number.isFinite(o.exactaPay)||o.exactaPay<=0||Object.keys(o.place2||{}).length!==2||finish.slice(0,2).some(n=>!Number.isFinite(o.place2[n])||o.place2[n]<=0))fail();
}
