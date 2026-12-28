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

// Sequence risk is distinct from a race-level hit. Stakes are debited before
// the starting leg, returns credited after the final leg. Post times are a
// proxy for purchase/settlement time, so cash drawdown is estimated.
export function summarizeHorizontalRisk(rows){
 const timed=t=>t?.verified===true&&Number.isFinite(Date.parse(t.utc));
 const precise=rows.length>0&&rows.every(r=>timed(r.startTime)&&timed(r.endTime)&&Date.parse(r.startTime.utc)<Date.parse(r.endTime.utc));
 const order=(a,b)=>(precise?Date.parse(a.time.utc)-Date.parse(b.time.utc):0)
   ||a.date.localeCompare(b.date)||a.track.localeCompare(b.track)||a.race-b.race||a.phase-b.phase;
 const cash=[],closed=[];
 let stake=0,returned=0,hits=0;
 const cents=n=>Math.round(n*100);
 for(const r of rows){
  if(!Number.isFinite(r.stake)||r.stake<=0||!Number.isFinite(r.returned)||r.returned<0||
     !r.date||!r.track||!Number.isInteger(r.startRace)||!Number.isInteger(r.endRace)||r.startRace>=r.endRace)
   throw Error('Invalid settled sequence for risk calculation');
  const s=cents(r.stake),p=cents(r.returned);
  stake+=s;returned+=p;hits+=Number(r.hit===true);
  const key={date:r.date,track:r.track};
  cash.push({...key,race:r.startRace,time:r.startTime,phase:0,delta:-s});
  const end={...key,race:r.endRace,time:r.endTime,phase:1};
  cash.push({...end,delta:p});
  closed.push({...end,delta:p-s});
 }
 let cashNet=0,cashPeak=0,cashDrawdown=0,win=0,loss=0,longestWin=0,longestLoss=0;
 for(const e of cash.sort(order)){
  cashNet+=e.delta;cashPeak=Math.max(cashPeak,cashNet);cashDrawdown=Math.max(cashDrawdown,cashPeak-cashNet);
 }
 for(const e of closed.sort(order)){
  win=e.delta>0?win+1:0;loss=e.delta<0?loss+1:0;
  longestWin=Math.max(longestWin,win);longestLoss=Math.max(longestLoss,loss);
 }
 return {stake:stake/100,returned:returned/100,hits,maximumDrawdown:cashDrawdown/100,
  longestWinningStreak:longestWin,longestLosingStreak:longestLoss,
  chronology:precise?'Estimated cash flow using verified post times':'Approximate cash flow using date, track and race order'};
}
