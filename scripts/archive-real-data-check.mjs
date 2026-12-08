import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {mergeEvidence,settleEvidence,exportEvidence,restoreEvidence} from '../historical-archive-evidence.js';
import {evidenceInventory} from '../historical-evidence-inventory.js';
const paths=process.argv.slice(2);
if(!paths.length)throw Error('Supply historical batch JSON files locally');
const cards=[];
for(const path of paths){
 const b=JSON.parse(await readFile(path,'utf8'));
 const rows=b.cards??b.records??(b.snapshot?[b]:null);
 if(!Array.isArray(rows))throw Error('Unsupported batch: '+path);
 cards.push(...rows);
}
const e=mergeEvidence([],cards),backup=JSON.parse(JSON.stringify(exportEvidence(e.records))),restored=restoreEvidence([],backup);
assert.deepEqual(restored,e);
const original=settleEvidence(e.records),again=settleEvidence(restored.records,cards);
assert.deepEqual(again.rows,original.rows);
assert.equal(again.records.length,e.records.length);
const included=original.rows.filter(r=>r.included);
console.log(JSON.stringify({inventory:evidenceInventory(e.records),settledModelRows:included.length,stake:included.reduce((s,r)=>s+r.stake,0),returned:included.reduce((s,r)=>s+r.returned,0),quarantinedRaces:original.quarantinedRaces,issues:original.issues,conflicts:e.conflicts},null,2));

for(const strategy of ['WIN_EXACTA','WIN_PLACE_EXACTA','WIN_PLACE']){
 const forward=settleEvidence(cards,[],strategy),reverse=settleEvidence([...cards].reverse(),[],strategy);
 const project=z=>z.rows.map(r=>({key:JSON.stringify([r.track,r.date,Number(r.race),r.model,r.modelVersion]),included:r.included,stake:r.stake,returned:r.returned,wagers:r.wagers,firstChoiceWinner:r.firstChoiceWinner})).sort((a,b)=>a.key.localeCompare(b.key));
 assert.deepEqual(project(forward),project(reverse),'Import order changes settlement: '+strategy);
 const rows=project(forward);assert.equal(new Set(rows.map(r=>r.key)).size,rows.length);
 console.log(JSON.stringify({strategy,included:rows.filter(r=>r.included).length,excluded:rows.filter(r=>!r.included).length,stake:rows.reduce((s,r)=>s+r.stake,0),returned:rows.reduce((s,r)=>s+r.returned,0),quarantined:forward.quarantinedRaces,issues:forward.issues.length}));
}

const {compareHistoricalSamples}=await import('../historical-sample-metrics.js');
const settled=settleEvidence(cards,[],'WIN_PLACE_EXACTA');
const models=[...new Map(settled.rows.filter(r=>r.modelVersion).map(r=>[JSON.stringify([r.model,r.modelVersion]),{model:r.model,modelVersion:r.modelVersion}])).values()];
for(const rr of models.filter(m=>m.model==='brisResearch'))for(const ml of models.filter(m=>m.model==='morningLine')){
 const sample=compareHistoricalSamples(settled.rows,[rr,ml]);
 console.log(JSON.stringify({comparison:'RR versus Morning Line',commonRaces:sample.commonRaceKeys.length,equalSpend:sample.equalSpend,models:sample.models.map(({rows,excluded,...m})=>({...m,excludedCount:excluded.length}))}));
}
