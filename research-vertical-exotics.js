// Research-only ticket expansion and settlement.
export function expandRankTickets(positions,fieldSize){
 if(!Number.isInteger(fieldSize)||fieldSize<1||fieldSize>40||!Array.isArray(positions)||positions.length<2||positions.length>4)throw Error('Invalid ticket structure');
 const sets=positions.map(p=>{if(!Array.isArray(p)||!p.length||p.some(n=>!Number.isInteger(n)||n<1||n>fieldSize))throw Error('Unavailable rank');return [...new Set(p)];});
 const tickets=[];
 function walk(prefix){if(prefix.length===sets.length){tickets.push(prefix);return;}for(const n of sets[prefix.length])if(!prefix.includes(n))walk([...prefix,n]);}
 walk([]);if(!tickets.length)throw Error('No valid distinct-horse tickets');return tickets;
}
export function settleVertical({positions,rankings,finish,base,payout,payoutBase}){
 if(!Array.isArray(rankings)||!Array.isArray(finish)||finish.length<positions.length||new Set(rankings.map(String)).size!==rankings.length||new Set(finish.map(String)).size!==finish.length)throw Error('Invalid rankings or result');
 if(!Number.isFinite(base)||base<=0||Math.abs(base*100-Math.round(base*100))>1e-8||!Number.isFinite(payout)||payout<=0||!Number.isFinite(payoutBase)||payoutBase<=0)throw Error('Verified payout and valid denominations required');
 const tickets=expandRankTickets(positions,rankings.length);
 const hits=tickets.filter(t=>t.every((rank,i)=>String(rankings[rank-1])===String(finish[i]))).length;
 const stake=Math.round(tickets.length*base*100)/100,returned=Math.round(hits*payout*base/payoutBase*100)/100;
 return {stake,returned,net:Math.round((returned-stake)*100)/100,hits,tickets:tickets.length};
}
