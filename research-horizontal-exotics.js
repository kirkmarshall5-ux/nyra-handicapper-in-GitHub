// Research-only horizontal ticket arithmetic. One selection per leg.
export function settleHorizontal({legs,base,payout,payoutBase}){
 if(!Array.isArray(legs)||legs.length<2||legs.length>6)throw Error('Two to six consecutive legs required');
 if(!Number.isFinite(base)||base<=0||Math.abs(base*100-Math.round(base*100))>1e-8||!Number.isFinite(payout)||payout<=0||!Number.isFinite(payoutBase)||payoutBase<=0)throw Error('Verified payout and valid denominations required');
 let tickets=1,hit=true;
 for(const [i,leg] of legs.entries()){
 if(!Number.isInteger(leg.race)||leg.race<1||!leg.track||!leg.date||i&&(leg.track!==legs[0].track||leg.date!==legs[0].date||leg.race!==legs[i-1].race+1))throw Error('Legs must be consecutive on the same card');
 if(leg.verified!==true||leg.nonstandard||!Array.isArray(leg.rankings)||!leg.rankings.length||new Set(leg.rankings.map(String)).size!==leg.rankings.length||!leg.rankings.map(String).includes(String(leg.winner)))throw Error('Verified standard leg and complete rankings required');
 if(!Array.isArray(leg.ranks)||!leg.ranks.length||leg.ranks.some(n=>!Number.isInteger(n)||n<1||n>leg.rankings.length))throw Error('Unavailable leg rank');
 const selections=[...new Set(leg.ranks)].map(n=>String(leg.rankings[n-1]));
 tickets*=selections.length;hit=hit&&selections.includes(String(leg.winner));
 if(!Number.isSafeInteger(tickets))throw Error('Too many combinations');
 }
 const stake=Math.round(tickets*base*100)/100,returned=hit?Math.round(payout*base/payoutBase*100)/100:0;
 return {tickets,stake,returned,net:Math.round((returned-stake)*100)/100,hit};
}
