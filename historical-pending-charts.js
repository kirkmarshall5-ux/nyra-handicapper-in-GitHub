// Retain parsed chart evidence independently of PP availability.
export function chartIdentity(chart){
 const ids=chart?.parsed?.identities||[],norm=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const first=ids[0],track=norm(first?.track),date=first?.date;
 if(!track||!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!ids.length||ids.some(i=>norm(i.track)!==track||i.date!==date||!Number.isInteger(Number(i.race))||Number(i.race)<1)||new Set(ids.map(i=>Number(i.race))).size!==ids.length)throw Error('Invalid chart identity');
 return track+'|'+date;
}
export function mergePendingCharts(existing,incoming){
 const records=new Map();
 for(const chart of [...existing,...incoming]){
  const identity=chartIdentity(chart);
  if(!/^[a-f0-9]{64}$/i.test(chart.sha256||''))throw Error('Missing chart fingerprint');
  const key=identity+'|'+chart.sha256.toLowerCase();
  if(!records.has(key))records.set(key,structuredClone(chart));
 }
 return [...records.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([,chart])=>chart);
}

 // Combine only disjoint race inventories. Overlapping distinct sources require review.
export function combineComplementaryCharts(charts){
 const unique=mergePendingCharts([],charts);
 if(!unique.length)throw Error('No chart evidence');
 if(new Set(unique.map(chartIdentity)).size!==1)throw Error('Chart dates or tracks differ');
 const seen=new Set();
 for(const chart of unique)for(const id of chart.parsed.identities){
  const n=Number(id.race);
  if(seen.has(n))throw Error('Overlapping chart evidence requires review');
  seen.add(n);
 }
 return {identity:chartIdentity(unique[0]),charts:unique,raceNumbers:[...seen].sort((a,b)=>a-b)};
}
