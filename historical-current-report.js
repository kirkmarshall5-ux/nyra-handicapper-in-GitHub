import {officialSecondPrograms} from './historical-finish-ties.js';
import {bankrollMetrics} from './historical-batch.js?v=20261220-current-report';
import {settleCustomWagers} from './historical-wager-simulator.js';
import {historicalCombinedModel,historicalSurfaceDistance,COMBINED_MODEL_ID,COMBINED_MODEL_LABEL,COMBINED_MODEL_VERSION} from './historical-combined-model.js?v=20261222-compact-distance';

import {historicalValidationModel,VALIDATION_MODEL_KEY} from './historical-combined-validation.js';
import {VALIDATION_ID,VALIDATION_LABEL} from './combined-validation.mjs';
import {settleEvidence} from './historical-archive-evidence.js';

export const CURRENT_REPORT_MODELS=Object.freeze([
 ['morningLine','M/L'],['primePower','Prime Power'],['ca2','CA-2'],[COMBINED_MODEL_ID,COMBINED_MODEL_LABEL],[VALIDATION_MODEL_KEY,VALIDATION_LABEL],
 ['brisResearch','Brisnet RR'],['brisContender','Brisnet Contender'],['brisTapetaNative','Tapeta Native'],['drfV44c','DRF V4.4c']
]);
export const CURRENT_REPORT_WAGERS=Object.freeze([
 ['win','Win ($2)',{win:2}],
 ['exacta12','Exacta 1→2 ($2)',{exacta:2,tickets:[[1,2]]}],
 ['exacta123','Exacta 1→2,3 ($4)',{exacta:2,tickets:[[1,2],[1,3]]}],
 ['exacta1234','Exacta 1→2,3,4 ($6)',{exacta:2,tickets:[[1,2],[1,3],[1,4]]}],
 ['combined12','Win + 1→2 ($4)',{win:2,exacta:2,tickets:[[1,2]]}],
 ['combined123','Win + 1→2,3 ($6)',{win:2,exacta:2,tickets:[[1,2],[1,3]]}]
]);
const cents=n=>Math.round(n*100);
const program=h=>String(h?.n??h?.program??'').trim();
function totals(rows,key){
 const eligible=rows.map(r=>r.wagers[key]).filter(r=>r?.included);
 const stake=eligible.reduce((s,r)=>s+cents(r.stake),0),returned=eligible.reduce((s,r)=>s+cents(r.returned),0);
 return {races:eligible.length,hits:eligible.filter(r=>r.wagers.some(w=>w.hit)).length,stake:stake/100,returned:returned/100,roi:stake?100*(returned-stake)/stake:null};
}
function summarize(rows,models=CURRENT_REPORT_MODELS){
 return models.map(([id,label])=>{
  const modelRows=rows.filter(r=>r.model===id);
  const wagers=Object.fromEntries(CURRENT_REPORT_WAGERS.map(([key])=>[key,totals(modelRows,key)]));
  const eligible=modelRows.filter(r=>r.wagers.win.included);
  return {id,label,wagers,winPct:wagers.win.races?100*wagers.win.hits/wagers.win.races:null,exactSecond:eligible.filter(r=>r.exactSecond).length,winnerTopFour:eligible.filter(r=>r.winnerTopFour).length,bothTopFour:eligible.filter(r=>r.bothTopFour).length,standardRisk:Object.fromEntries(CURRENT_REPORT_WAGERS.slice(0,4).map(([k])=>[k,bankrollMetrics(modelRows.map(r=>r.wagers[k]),2)])),
   bankroll12:bankrollMetrics(modelRows.map(r=>r.wagers.combined12),2),
   bankroll123:bankrollMetrics(modelRows.map(r=>r.wagers.combined123),2),
   exactaStats:bankrollMetrics(modelRows.map(r=>r.wagers.exacta123),2)};
 });
}
// Reporting only: accepted source cards and legacy archive data are never modified.
export function evaluateCurrentReport(cards){
 const rows=[],seen=new Set(),combinedEvidence=[],validationEvidence=[];
 for(const c of [...cards].sort((a,b)=>a.snapshot.date.localeCompare(b.snapshot.date)||a.snapshot.track.localeCompare(b.snapshot.track))){
  const {snapshot,officials={}}=c;
  for(const r of [...snapshot.races].sort((a,b)=>Number(a.race.number)-Number(b.race.number))){
   const key=JSON.stringify([snapshot.track,snapshot.date,Number(r.race.number)]);
   if(seen.has(key))throw Error('Duplicate report race');seen.add(key);
   const official=officials[r.race.number];
   const combined=historicalCombinedModel(r);
   const evidence=combined?{track:snapshot.track,date:snapshot.date,race:r.race.number,modelVersion:COMBINED_MODEL_VERSION,decision:combined.decision,reason:combined.reason,segment:combined.segment??null,roles:combined.roles,sourceVersions:combined.sourceVersions??{},order:combined.rankings.map(program)}:null;
   if(evidence)combinedEvidence.push(evidence);
   const validation=historicalValidationModel(r);
   const ve=validation?{track:snapshot.track,date:snapshot.date,race:r.race.number,modelVersion:VALIDATION_ID,decision:validation.decision,reason:validation.reason,segment:validation.segment??null,roles:validation.roles??[],order:validation.rankings.map(program)}:null;
   if(ve)validationEvidence.push(ve);
   for(const [id] of CURRENT_REPORT_MODELS){
    const model=id===COMBINED_MODEL_ID?combined:id===VALIDATION_MODEL_KEY?validation:r.models.find(m=>m.id===id);
    if(!model||id==='brisTapetaNative'&&r.race.surface!=='Synth')continue;
    const wagers=Object.fromEntries(CURRENT_REPORT_WAGERS.map(([k,,config])=>[k,settleCustomWagers(r,official,model,config)]));
    if(id===COMBINED_MODEL_ID&&evidence){evidence.settlementIncluded=wagers.win.included;evidence.settlementReason=wagers.win.reason??null;}
    if(id===VALIDATION_MODEL_KEY&&ve){ve.settlementIncluded=wagers.win.included;ve.settlementReason=wagers.win.reason??null;}
    const top=model.rankings.slice(0,4).map(program),finish=official?.finish?.map(String)??[];
    rows.push({winnerTopFour:top.includes(finish[0]),bothTopFour:top.includes(finish[0])&&officialSecondPrograms(official).some(n=>top.includes(n)),model:id,track:snapshot.track,date:snapshot.date,race:r.race.number,surface:r.race.surface,distance:r.race.distance,surfaceDistance:historicalSurfaceDistance(r.race),
     exactSecond:officialSecondPrograms(official).includes(program(model.rankings[1])),wagers});
   }
  }
 }
 const summary=summarize(rows);
 const breakdowns=Object.fromEntries(['track','surface','distance','surfaceDistance'].map(field=>[field,[...new Set(rows.map(r=>r[field]||'Unknown'))].sort().map(value=>({value,summary:summarize(rows.filter(r=>(r[field]||'Unknown')===value))}))]));
 // Matched sample: all six Brisnet/reference models have all four standard wagers settled.
 const commonModels=CURRENT_REPORT_MODELS.filter(([id])=>['morningLine','primePower','ca2',COMBINED_MODEL_ID,'brisResearch','brisContender'].includes(id));
 const byRace=new Map();
 for(const row of rows){const key=JSON.stringify([row.track,row.date,row.race]);if(!byRace.has(key))byRace.set(key,[]);byRace.get(key).push(row);}
 const standard=['win','exacta12','exacta123','exacta1234'];
 const common=[...byRace.values()].filter(a=>commonModels.every(([id])=>a.some(r=>r.model===id&&standard.every(k=>r.wagers[k].included)))).flatMap(a=>a.filter(r=>commonModels.some(([id])=>id===r.model)));
 const newModels=CURRENT_REPORT_MODELS.filter(([id])=>[VALIDATION_MODEL_KEY,'morningLine','primePower','ca2','brisResearch','brisContender'].includes(id));
 const newCommon=[...byRace.values()].filter(a=>newModels.every(([id])=>a.some(r=>r.model===id&&standard.every(k=>r.wagers[k].included)))).flatMap(a=>a.filter(r=>newModels.some(([id])=>id===r.model)));
 return {schema:'nyra-current-historical-report-v1',summary,breakdowns,commonSummary:summarize(common,commonModels),validationCommonSummary:summarize(newCommon,newModels),combinedEvidence,validationEvidence};
}

// Aggregate only the frozen new model in the saved database; existing archive conflict and duplicate rules apply.
export function evaluateSavedValidation(records){
 const out=settleEvidence(records,[],'WIN_EXACTA',(r,official,m)=>{
  if(m.id!==VALIDATION_MODEL_KEY||m.model_id!==VALIDATION_ID)return {validationRow:null};
  const model=historicalValidationModel({...r,models:[m]});
  const wagers=Object.fromEntries(CURRENT_REPORT_WAGERS.map(([k,,config])=>[k,settleCustomWagers(r,official,model,config)]));
  const top=model.rankings.slice(0,4).map(program),finish=official?.finish?.map(String)??[];
  return {validationRow:{model:VALIDATION_MODEL_KEY,track:r.race.track,date:r.race.date,race:r.race.number,surfaceDistance:historicalSurfaceDistance(r.race),wagers,exactSecond:officialSecondPrograms(official).includes(program(model.rankings[1])),winnerTopFour:top.includes(finish[0]),bothTopFour:top.includes(finish[0])&&officialSecondPrograms(official).some(n=>top.includes(n))}};
 });
 const rows=out.rows.map(r=>r.validationRow).filter(Boolean).sort((a,b)=>a.date.localeCompare(b.date)||a.track.localeCompare(b.track)||Number(a.race)-Number(b.race));
 const models=[[VALIDATION_MODEL_KEY,VALIDATION_LABEL]];
 return {summary:summarize(rows,models)[0],breakdowns:[...new Set(rows.map(r=>r.surfaceDistance))].sort().map(value=>({value,summary:summarize(rows.filter(r=>r.surfaceDistance===value),models)[0]})),quarantinedRaces:out.quarantinedRaces};
}

