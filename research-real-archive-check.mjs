import fs from 'node:fs';import assert from 'node:assert/strict';
import {expandEvidenceBackup} from './historical-evidence-storage.js';
import {projectRecoveredCA2} from './ca2-key3-archive.js';
import {settleEvidence} from './historical-archive-evidence.js';
import {settleResearchExotic} from './research-exotic-settlement.js';
import {settleResearchHorizontal} from './research-horizontal-settlement.js';
import {summarizeHorizontalRisk} from './research-horizontal-exotics.js';
import {indexExoticEvidence} from './research-exotic-evidence.js';
import {indexHorizontalEvidence} from './research-horizontal-evidence.js';
if(process.argv.length!==5)throw Error('Usage: node research-real-archive-check.mjs archive.json vertical-payouts.json horizontal-payouts.json');
const archive=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const {records}=expandEvidenceBackup(archive);
const {records:projected,added}=projectRecoveredCA2(records);
console.log('retrospective CA-2 added',added);
const modelVersions=[['ca2','CA2-v1.0'],['brisResearch','BRISNET-BEST063400-LATE25-EARLY75-20261104']];
const index=new Map(),k=(track,date,race,id,version)=>JSON.stringify([track,date,Number(race),id,version]);
const projectedResult=settleEvidence(projected,[],'WIN_EXACTA',(r,o,m)=>{
 if(modelVersions.some(([id,v])=>id===m.id&&v===m.model_id)) index.set(k(r.race.track,r.race.date,r.race.number,m.id,m.model_id),{r,o,m});
 return {included:false};
});
console.log('projected entries',index.size,'quarantined',projectedResult.quarantinedRaces);
const v=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
const h=JSON.parse(fs.readFileSync(process.argv[4],'utf8'));
const vi=indexExoticEvidence(v),hi=indexHorizontalEvidence(h);
const sum=rows=>({n:rows.length,stake:Math.round(rows.reduce((s,r)=>s+r.stake,0)*100)/100,returned:Math.round(rows.reduce((s,r)=>s+r.returned,0)*100)/100,hits:rows.reduce((s,r)=>s+Number(r.hits>0||r.hit===true),0)});
for(const type of ['trifecta','superfecta']){
 const n=type==='trifecta'?3:4,base=type==='trifecta'?.5:.1;
 const positions=Array.from({length:n},()=>Array.from({length:4},(_,i)=>i+1));
 const totals=[[],[]];let evidenceCount=0;const excluded={};
 for(const ev of v.filter(r=>r.type===type)){
  evidenceCount++;const rows=modelVersions.map(([id,version])=>{
   const entry=index.get(k(ev.track,ev.date,ev.race,id,version));if(!entry)return {included:false,reason:'No reconciled model record'};
   return settleResearchExotic(entry.r,entry.o,entry.m,{type,positions,base,evidence:vi.get(ev)});
  });
  if(!rows.every(r=>r.included)){for(const r of rows.filter(r=>!r.included))excluded[r.reason]=(excluded[r.reason]||0)+1;continue;}
  rows.forEach((r,i)=>totals[i].push(r));
 }
 console.log(type,JSON.stringify({evidenceCount,models:totals.map(sum),excluded}));
 assert.equal(totals[0].length,totals[1].length);
 assert.equal(sum(totals[0]).stake,sum(totals[1]).stake);
}
for(const type of ['double','pick3','pick4','pick5','pick6']){
 const n=type==='double'?2:Number(type.slice(4)),ranks=Array.from({length:n},()=>[1,2,3]),base=.5,totals=[[],[]],excluded={};
 const pools=hi.records().filter(p=>p.type===type);
 for(const evidence of pools){
  const rows=modelVersions.map(([id,version])=>{
   const entries=Array.from({length:n},(_,j)=>index.get(k(evidence.track,evidence.date,evidence.startRace+j,id,version)));
   if(entries.some(e=>!e))return {included:false,reason:'No reconciled model leg'};
   const r=settleResearchHorizontal(entries,{ranks,base,evidence});
   return {...r,track:evidence.track,date:evidence.date,startRace:evidence.startRace,endRace:evidence.endRace,startTime:entries[0].o.actualPostTime,endTime:entries.at(-1).o.actualPostTime};
  });
  if(!rows.every(r=>r.included)){for(const r of rows.filter(r=>!r.included))excluded[r.reason]=(excluded[r.reason]||0)+1;continue;}
  rows.forEach((r,i)=>totals[i].push(r));
 }
 const results=totals.map(summarizeHorizontalRisk);assert.equal(results[0].stake,results[1].stake);assert.equal(totals[0].length,totals[1].length);
 console.log(type,JSON.stringify({supplied:pools.length,n:totals[0].length,results,excluded}));
}
