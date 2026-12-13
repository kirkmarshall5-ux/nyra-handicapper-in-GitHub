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

// Accept overlapping verified races only when all substantive evidence agrees.
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
function evidence(r){
 const {track,sourceRef,sourcePages,recordedAt,sourceSha256,...rest}=r;
 // Deliberately retain all other fields, including post-time metadata.
 if(rest.actualPostTime && typeof rest.actualPostTime==='object'){
  const {sourceRef:timeSource,...time}=rest.actualPostTime;
  rest.actualPostTime=time;
 }
 return JSON.stringify(stable(rest));
}
export function combineComplementaryCharts(charts){
 const unique=mergePendingCharts([],charts);
 if(!unique.length)throw Error('No chart evidence');
 if(new Set(unique.map(chartIdentity)).size!==1)throw Error('Chart dates or tracks differ');
 const seen=new Map(),selected=[];
 for(const chart of unique){
  const keep=new Set();
  for(const id of chart.parsed.identities){
   const n=Number(id.race),race=chart.parsed.races?.find(r=>Number(r.race)===n);
   if(seen.has(n)){
    const prior=seen.get(n);
    if(prior?.verified!==true||race?.verified!==true||evidence(prior)!==evidence(race))throw Error('Overlapping chart evidence requires review');
   }else{seen.set(n,race);keep.add(n);}
  }
  if(keep.size===chart.parsed.identities.length)selected.push(chart);
  else if(keep.size)selected.push({...chart,parsed:{...chart.parsed,identities:chart.parsed.identities.filter(i=>keep.has(Number(i.race))),races:(chart.parsed.races||[]).filter(i=>keep.has(Number(i.race))),pending:(chart.parsed.pending||[]).filter(i=>keep.has(Number(i.race)))}});
 }
 return {identity:chartIdentity(unique[0]),charts:selected,raceNumbers:[...seen.keys()].sort((a,b)=>a-b)};
}
