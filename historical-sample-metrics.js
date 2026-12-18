import {selectHistoricalSample} from './historical-common-sample.js';
export function compareHistoricalSamples(rows,models,mode='COMMON'){
 const sample=selectHistoricalSample(rows,models,mode);
 return {...sample,models:sample.models.map(m=>{
 const valid=r=>(r.actualPostTime?.verified===true||r.actualPostTime?.inferred===true)&&Number.isFinite(Date.parse(r.actualPostTime.utc));
 const precise=m.rows.length>0&&m.rows.every(valid)&&new Set(m.rows.map(r=>Date.parse(r.actualPostTime.utc))).size===m.rows.length;
 const ordered=[...m.rows].sort((a,b)=>(precise?Date.parse(a.actualPostTime.utc)-Date.parse(b.actualPostTime.utc):0)||a.date.localeCompare(b.date)||a.track.localeCompare(b.track)||Number(a.race)-Number(b.race));
 let net=0,peak=0,drawdown=0,streak=0,longest=0,winStreak=0,longestWin=0;
 for(const r of ordered){net+=r.returned-r.stake;peak=Math.max(peak,net);drawdown=Math.max(drawdown,peak-net);streak=r.returned<r.stake?streak+1:0;longest=Math.max(longest,streak);winStreak=r.returned>r.stake?winStreak+1:0;longestWin=Math.max(longestWin,winStreak);}
 const winners=ordered.filter(r=>r.firstChoiceWinner).length,exactas=ordered.filter(r=>r.exactaHit).length;
 const coverage={};for(const n of [2,3,4]){const known=ordered.filter(r=>Number.isInteger(r.winnerRank)&&r.winnerRank>0);coverage['winnerTop'+n]={races:known.length,hits:known.filter(r=>r.winnerRank<=n).length};}for(const k of ['top3ITM','top4ITM','top4FirstFour']){const known=ordered.filter(r=>Number.isInteger(r[k]));coverage[k]={races:known.length,counts:Array.from({length:k==='top4FirstFour'?5:4},(_,i)=>known.filter(r=>r[k]===i).length)};}return {...m,coverage,winners,winRate:m.races?100*winners/m.races:null,exactas,exactaRate:m.races?100*exactas/m.races:null,net:m.returned-m.stake,roi:m.stake?100*(m.returned/m.stake-1):null,maximumDrawdown:drawdown,longestLosingStreak:longest,longestWinningStreak:longestWin,chronology:precise?(m.rows.every(r=>r.actualPostTime.verified===true)?'Verified actual post times':'Estimated: inferred actual post times'):'Approximate: date, track, race number'};
 }),equalSpend:sample.models.every(m=>Math.abs(m.stake-sample.models[0].stake)<0.000001)};
}
