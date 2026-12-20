import {importHistoricalSnapshot,evaluateHistoricalCard,summarizeHistorical,summarizeCommonRaces,STRATEGIES} from './historical-results.js?v=20261207-adaptive';
const cents=n=>Math.round(n*100);
export function bankrollMetrics(rows,exactaBasis=1){
 let balance=0,peak=0,drawdown=0,streak=0,longest=0,negative=0,longestNegative=0;
 const payouts=[];let exactaMiss=0,longestExactaMiss=0,gap20=0,longestGap20=0;
 for(const r of rows.filter(r=>r.included)){
  balance+=cents(r.returned)-cents(r.stake);peak=Math.max(peak,balance);drawdown=Math.max(drawdown,peak-balance);
  streak=r.returned===0?streak+1:0;longest=Math.max(longest,streak);
  negative=r.returned<r.stake?negative+1:0;longestNegative=Math.max(longestNegative,negative);
  const exactas=r.wagers.filter(w=>w.type.startsWith('exacta'));
  if(exactas.length){const hits=exactas.filter(w=>w.hit).map(w=>w.returned*exactaBasis/w.cost);payouts.push(...hits);exactaMiss=hits.length?0:exactaMiss+1;longestExactaMiss=Math.max(longestExactaMiss,exactaMiss);gap20=hits.some(p=>p>=20)?0:gap20+1;longestGap20=Math.max(longestGap20,gap20);}

 }
 payouts.sort((a,b)=>a-b);const n=payouts.length;
 const total=payouts.reduce((a,b)=>a+b,0),buckets=[[0,5],[5,10],[10,20],[20,50],[50,100],[100,Infinity]].map(([lo,hi])=>({label:hi===Infinity?'100+':lo+'–'+hi,count:payouts.filter(p=>p>=lo&&p<hi).length}));
 return {longestExactaMiss,longestGap20,buckets,topThreeExactaShare:total?100*payouts.slice(-3).reduce((a,b)=>a+b,0)/total:null,maxDrawdown:drawdown/100,longestNoReturn:longest,longestNetLoss:longestNegative,exactaPayouts:payouts,medianExacta:n?(payouts[(n-1)>>1]+payouts[n>>1])/2:null,meanExacta:n?payouts.reduce((a,b)=>a+b,0)/n:null,frequency:Object.fromEntries([10,20,50,100].map(t=>[t,payouts.filter(p=>p>=t).length]))};
}
export function evaluateHistoricalBatch(cards,strategyId='WIN_EXACTA'){
 if(!STRATEGIES[strategyId]||!Array.isArray(cards)||!cards.length)throw Error('Cards and valid strategy required');
 const seen=new Set(),rows=[],pending=[],accepted=[];
 const sorted=cards.map(c=>({...c,snapshot:importHistoricalSnapshot(c.snapshot)})).sort((a,b)=>a.snapshot.date.localeCompare(b.snapshot.date)||a.snapshot.track.localeCompare(b.snapshot.track));
 for(const c of sorted){
  const s=c.snapshot,key=JSON.stringify([s.track,s.date]);if(seen.has(key))throw Error('Duplicate track/date card');seen.add(key);
  const result=evaluateHistoricalCard(s,c.officials||{},strategyId);
  rows.push(...result.rows.sort((a,b)=>Number(a.race)-Number(b.race)).map(row=>{const race=s.races.find(r=>Number(r.race.number)===Number(row.race));return {...row,surface:race.race.surface,distance:race.race.distance};}));
  pending.push(...result.pending.map(p=>({...p,track:s.track,date:s.date})));
  accepted.push({snapshot:s,officials:structuredClone(c.officials||{}),...(c.pendingInputs?{pendingInputs:structuredClone(c.pendingInputs)}:{})});
 }
 const summary=summarizeHistorical(rows).map(s=>({...s,bankroll:bankrollMetrics(rows.filter(r=>r.model===s.id))}));
 const breakdowns=Object.fromEntries(['track','surface','distance'].map(field=>[field,[...new Set(rows.map(r=>r[field]||'Unknown'))].map(value=>({value,summary:summarizeHistorical(rows.filter(r=>(r[field]||'Unknown')===value))}))]));
 return {schema:'nyra-historical-batch-v1',strategyId,cards:accepted,rows,pending,summary,breakdowns,commonComparisons:rows.some(r=>r.model==='brisAdaptive')?[summarizeCommonRaces(rows,['brisResearch','brisAdaptive'])]:[],notice:'Retrospective research; same-day tracks ordered alphabetically, not actual post-time order.'};
}

