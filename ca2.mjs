// Frozen profile-level CA-2 port. RR order must be freshly computed.
export function recalculate(active, profiles) {
 const pass=reason=>({decision:'PASS',reason});
 if(active.length<2||new Set(active).size!==active.length)return pass('Invalid active field');
 if(active.some(n=>!Object.hasOwn(profiles,n)))return pass('Missing active horse profile');
 const p=active.map(n=>[n,...profiles[n]]), N=p.length;
 if(p.some(x=>x.length!==9||!x.slice(1).every(Number.isFinite)||![1,3].every(j=>x[j]>=0&&x[j]<=1)||x[1]-x[2]<0||x[1]-x[2]>1))return pass('Invalid active horse profile');
 const pct=(x,j,sg=1)=>p.reduce((a,y)=>a+(sg*y[j]<sg*x[j]?1:0)+(y[j]===x[j]?.5:0),0)/N;
 const fp=x=>{const f=p.reduce((a,y)=>a+(y[1]-y[2]>x[1]-x[2]?1:0)+(y[1]-y[2]===x[1]-x[2]?.5:0),0)/N,g=pct(x,2);return ((pct(x,1,-1)+pct(x,4)+(x[3]<=1/3?f:x[3]<=2/3?(f+g)/2:g))/3+pct(x,5))/2;};
 const fp1=[...p].sort((a,b)=>fp(b)-fp(a)).map(x=>x[0]),rs3=[...p].sort((a,b)=>b[8]-a[8]).map(x=>x[0]);
 const scores=Object.fromEntries(p.map(x=>[x[0],[(pct(x,3,-1)+pct(x,6))/2,(pct(x,1,-1)+pct(x,7))/2,1-(fp1.indexOf(x[0])+rs3.indexOf(x[0])+1)/(2*N)]]));
 const contenders=[...active].sort((a,b)=>scores[b][1]-scores[a][1]).slice(0,2), sum=n=>fp1.indexOf(n)+rs3.indexOf(n),ca1=[...fp1].sort((a,b)=>sum(a)-sum(b)),winner=ca1.find(n=>contenders.includes(n));
 return {decision:'RATEABLE',order:[winner,...ca1.filter(n=>n!==winner)],fp1,rs3,scores};
}
export function evaluate(entries,rr,profiles){const pass=reason=>({decision:'PASS',reason});if(new Set(entries.map(e=>e.id)).size!==entries.length||entries.some(e=>!['ACTIVE','SCR','AE'].includes(e.status)))return pass('Invalid field inventory');const a=entries.filter(e=>e.status==='ACTIVE');if(a.some(e=>e.fts!==false))return pass('First-time starter or unknown experience');if(rr.length!==a.length||new Set(rr).size!==rr.length||rr.some(n=>!a.some(e=>e.id===n)))return pass('RR ranking does not match active field');return recalculate(rr,profiles);}
