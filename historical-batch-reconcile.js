import {rankCA2Validated} from './ca2-raceday.js';
import {captureCombinedValidation} from './historical-combined-validation.js';
import {captureHistoricalCA2} from './ca2-historical-capture.js';
import {reconcileChartStarters} from './historical-chart-reconcile.js';
import {historicalStarterSelection} from './historical-starter-selection.js';
import {correctRaceConditions} from './manual-race-conditions.js';
import {cardProvider,pairedRace} from './dual-pp-cards.js';
import {buildRaceDashboard} from './race-day-dashboard.js?v=20261207-adaptive';
import {historicalSnapshot} from './historical-results.js?v=20261207-adaptive';
import {matchEquibaseResults} from './equibase-results-parser.js';

const trackKey=s=>{const k=String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');return k==='losalamitostb'?'losalamitosracecourse':k;};
export function reconcileBatchPair(pair,strategyId='WIN_EXACTA'){
 const card=pair.pp.card,provider=cardProvider(card),charts=pair.charts??(pair.chart?[pair.chart]:[]);
 const dashboards=[],issues=[],officials={};
 const inputs=pair.pps||[pair.pp];
 const sources=inputs.map(p=>({provider:cardProvider(p.card),name:p.card.sourceName||p.file,sha256:p.card.source_sha256,parserVersion:p.card.parser_version}));
 for(const original of Object.values(card.races)){
  const number=Number(original.race),chart=charts.find(c=>c.parsed.identities.some(i=>Number(i.race)===number)),parsed=chart?.parsed,o=parsed?.races.find(x=>x.race===number);
  try{
   if(!parsed){
    const slots=Object.fromEntries(inputs.map(p=>[cardProvider(p.card),p.card]));
    const dashboard=buildRaceDashboard({anchor:original,sources:{BRISNET:pairedRace(slots,'BRISNET',original),DRF:pairedRace(slots,'DRF',original)}});
    historicalSnapshot({dashboards:[dashboard],sources});dashboards.push(dashboard);continue;
   }
   if(!o)throw Error(parsed.pending.find(x=>x.race===number)?.reason||'Official race unavailable');
   if(!parsed.identities.some(x=>x.race===number&&x.date===card.date&&trackKey(x.track)===trackKey(card.track)))throw Error('Chart identity mismatch');
   const checked=reconcileChartStarters(original.horses,o.field);
   if(!checked.ok)throw Error(checked.reason);
   const slots={};
   for(const p of inputs){const source=cardProvider(p.card),r=Object.values(p.card.races).find(r=>Number(r.race)===number);const check=reconcileChartStarters(r?.horses||[],o.field);if(!check.ok)throw Error(source+': '+check.reason);slots[source]={...p.card,races:{[number]:r}};}
   let prepared=historicalStarterSelection(slots,provider,number,checked.starters);
   const race=prepared[provider].races[number];
   if(Object.values(prepared).some(c=>c.races[number].surface!==o.surface||Number(o.distanceFurlongs)!==c.races[number].distance_furlongs)){
    prepared=correctRaceConditions(prepared,provider,number,{surface:o.surface,furlongs:o.distanceFurlongs});
    // Preserve the recognized override source used by the single-card scorer.
    for(const c of Object.values(prepared))c.races[number].manual_conditions.provenance='AUTOMATIC_EQUIBASE_CHART';
    // A surface correction deliberately clears MTO admissions. The verified official
    // roster is authoritative here, so reapply it after the correction.
    prepared=historicalStarterSelection(prepared,provider,number,checked.starters);
   }
   const anchor=prepared[provider].races[number];
   const dashboard=buildRaceDashboard({anchor,sources:{BRISNET:pairedRace(prepared,'BRISNET',anchor),DRF:pairedRace(prepared,'DRF',anchor)}});
   // Capture only after official starter and condition reconciliation.
   const bris=pairedRace(prepared,'BRISNET',anchor);
   if(bris.race&&dashboard.models.some(m=>m.id==='brisResearch'&&m.available)){
    const capture=captureHistoricalCA2(dashboard,bris.race);
    if(capture.race.ca2)dashboard.ca2=capture.race.ca2;
   }
   if(bris.race){
    const ca=rankCA2Validated(bris.race,bris.race.date);
    const validation=captureCombinedValidation(dashboard,bris.race,ca);
    if(validation)dashboard.models.push(validation);
   }
   const single=historicalSnapshot({dashboards:[dashboard],sources});
   const matched=matchEquibaseResults(single,parsed,strategyId);
   if(!matched.officials[number])throw Error(matched.pending.find(x=>x.race===number)?.reason||'Official result not verified');
   dashboards.push(dashboard);officials[number]={...matched.officials[number],sourceSha256:chart.sha256};
  }catch(e){issues.push({track:card.track,date:card.date,race:number,reason:e.message});
   if(parsed){try{const slots=Object.fromEntries(inputs.map(p=>[cardProvider(p.card),p.card]));const fallbackDashboard=buildRaceDashboard({anchor:original,sources:{BRISNET:pairedRace(slots,'BRISNET',original),DRF:pairedRace(slots,'DRF',original)}});historicalSnapshot({dashboards:[fallbackDashboard],sources});dashboards.push(fallbackDashboard);}catch(fallback){issues.push({track:card.track,date:card.date,race:number,reason:'Pending snapshot unavailable: '+fallback.message});}}
  }
 }
 return {snapshot:dashboards.length?historicalSnapshot({dashboards,sources}):null,officials,...(!charts.length||issues.length||Object.keys(officials).length<Object.keys(card.races).length?{pendingInputs:structuredClone(inputs)}:{}),issues,expectedRaces:Object.keys(card.races).length};
}
