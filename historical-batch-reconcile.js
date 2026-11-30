import {reconcileChartStarters} from './historical-chart-reconcile.js';
import {historicalStarterSelection} from './historical-starter-selection.js';
import {correctRaceConditions} from './manual-race-conditions.js';
import {cardProvider,pairedRace} from './dual-pp-cards.js';
import {buildRaceDashboard} from './race-day-dashboard.js?v=20261115-beyer';
import {historicalSnapshot} from './historical-results.js';
import {matchEquibaseResults} from './equibase-results-parser.js';

export function reconcileBatchPair(pair,strategyId='WIN_EXACTA'){
 const card=pair.pp.card,provider=cardProvider(card),parsed=pair.chart.parsed;
 const dashboards=[],issues=[],officials={};
 const sources=[{provider,name:card.sourceName||pair.pp.file,sha256:card.source_sha256,parserVersion:card.parser_version}];
 for(const original of Object.values(card.races)){
  const number=Number(original.race),o=parsed.races.find(x=>x.race===number);
  try{
   if(!o)throw Error(parsed.pending.find(x=>x.race===number)?.reason||'Official race unavailable');
   if(!parsed.identities.some(x=>x.race===number&&x.date===card.date&&String(x.track).toLowerCase().replace(/[^a-z0-9]/g,'')===String(card.track).toLowerCase().replace(/[^a-z0-9]/g,'')))throw Error('Chart identity mismatch');
   const checked=reconcileChartStarters(original.horses,o.field);
   if(!checked.ok)throw Error(checked.reason);
   let prepared=historicalStarterSelection({[provider]:{...card,races:{[number]:original}}},provider,number,checked.starters);
   const race=prepared[provider].races[number];
   if(race.surface!==o.surface||Number(o.distanceFurlongs)!==race.distance_furlongs){
    prepared=correctRaceConditions(prepared,provider,number,{surface:o.surface,furlongs:o.distanceFurlongs});
    // Preserve the recognized override source used by the single-card scorer.
    prepared[provider].races[number].manual_conditions.provenance='AUTOMATIC_EQUIBASE_CHART';
   }
   const anchor=prepared[provider].races[number];
   const dashboard=buildRaceDashboard({anchor,sources:{BRISNET:pairedRace(prepared,'BRISNET',anchor),DRF:pairedRace(prepared,'DRF',anchor)}});
   const single=historicalSnapshot({dashboards:[dashboard],sources});
   const matched=matchEquibaseResults(single,parsed,strategyId);
   if(!matched.officials[number])throw Error(matched.pending.find(x=>x.race===number)?.reason||'Official result not verified');
   dashboards.push(dashboard);officials[number]={...matched.officials[number],sourceSha256:pair.chart.sha256};
  }catch(e){issues.push({track:card.track,date:card.date,race:number,reason:e.message});}
 }
 return {snapshot:dashboards.length?historicalSnapshot({dashboards,sources}):null,officials,issues,expectedRaces:Object.keys(card.races).length};
}
