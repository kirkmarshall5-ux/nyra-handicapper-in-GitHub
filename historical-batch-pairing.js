const norm=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
function key(track,date){if(!norm(track)||!/^\d{4}-\d{2}-\d{2}$/.test(date||''))throw Error('Missing card identity');return norm(track)+'|'+date;}
export function pairHistoricalCards(pps,charts){
 const groups=new Map(),issues=[],pairs=[];
 for(const pp of pps){const k=key(pp.card.track,pp.card.date);if(!groups.has(k))groups.set(k,{pps:[],charts:[]});groups.get(k).pps.push(pp);}
 for(const chart of charts){
  const ids=chart.parsed.identities||[],keys=new Set(ids.map(i=>key(i.track,i.date)));
  if(keys.size!==1){issues.push({file:chart.file,reason:'Chart must contain one track/date'});continue;}
  const k=[...keys][0];if(!groups.has(k))groups.set(k,{pps:[],charts:[]});groups.get(k).charts.push(chart);
 }
 for(const [identity,g] of groups){
  if(g.pps.length!==1||g.charts.length!==1){issues.push({identity,reason:'Exactly one PP and one chart required',pps:g.pps.map(p=>p.file),charts:g.charts.map(c=>c.file)});continue;}
  const pp=g.pps[0],chart=g.charts[0],expected=Object.values(pp.card.races).map(r=>Number(r.race)),actual=chart.parsed.identities.map(i=>Number(i.race));
  if(!expected.length||new Set(expected).size!==expected.length||new Set(actual).size!==actual.length||expected.length!==actual.length||expected.some(n=>!actual.includes(n))){issues.push({identity,reason:'PP and chart race inventories differ'});continue;}
  pairs.push({identity,pp,chart});
 }
 return {pairs,issues};
}
