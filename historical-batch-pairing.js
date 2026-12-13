import {combineComplementaryCharts} from './historical-pending-charts.js';
import {cardProvider} from './dual-pp-cards.js';
const norm=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const trackKey=s=>{const k=String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');return k==='losalamitostb'?'losalamitosracecourse':k;};
function key(track,date){if(!norm(track)||!/^\d{4}-\d{2}-\d{2}$/.test(date||''))throw Error('Missing card identity');return trackKey(track)+'|'+date;}
export function pairHistoricalCards(pps,charts,{allowPending=false}={}){
 const groups=new Map(),issues=[],pairs=[];
 for(const pp of pps){const k=key(pp.card.track,pp.card.date);if(!groups.has(k))groups.set(k,{pps:[],charts:[]});groups.get(k).pps.push(pp);}
 for(const chart of charts){
  const ids=chart.parsed.identities||[],keys=new Set(ids.map(i=>key(i.track,i.date)));
  if(keys.size!==1){issues.push({file:chart.file,reason:'Chart must contain one track/date'});continue;}
  const k=[...keys][0];if(!groups.has(k))groups.set(k,{pps:[],charts:[]});groups.get(k).charts.push(chart);
 }
 for(const [identity,g] of groups){
  if(!g.pps.length||g.pps.length>2||new Set(g.pps.map(p=>cardProvider(p.card))).size!==g.pps.length||(!allowPending&&g.charts.length!==1)){issues.push({identity,reason:'One PP per provider and exactly one chart required',pps:g.pps.map(p=>p.file),charts:g.charts.map(c=>c.file)});continue;}
  const pp=g.pps.find(p=>cardProvider(p.card)==='BRISNET')||g.pps[0],chart=g.charts[0]||null;
  if(!chart){pairs.push({identity,pp,pps:g.pps,chart:null});continue;}
  let selected=g.charts;
  if(selected.length>1){try{selected=combineComplementaryCharts(selected).charts;}catch(e){issues.push({identity,reason:e.message});continue;}}
  const actual=selected.flatMap(c=>c.parsed.identities.map(i=>Number(i.race)));
  if(g.pps.some(p=>{const expected=Object.values(p.card.races).map(r=>Number(r.race));return !expected.length||new Set(expected).size!==expected.length||new Set(actual).size!==actual.length||(allowPending?actual.some(n=>!expected.includes(n)):expected.length!==actual.length||expected.some(n=>!actual.includes(n)));})){issues.push({identity,reason:'PP and chart race inventories differ'});continue;}
  pairs.push({identity,pp,pps:g.pps,chart:selected[0],charts:selected});
 }
 return {pairs,issues};
}
