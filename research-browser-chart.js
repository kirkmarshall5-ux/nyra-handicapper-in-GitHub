import {canonicalTieResult,officialPlacePrograms} from './historical-finish-ties.js';
import {parseEquibaseResults,matchEquibaseResults} from './equibase-results-parser.js';
import {STRATEGIES} from './historical-results.js';

export function verifyBrowserChart(pages,card,sourceRef){
 if(!STRATEGIES[card.strategyId])throw Error('Unknown saved strategy');
 const parsed=parseEquibaseResults(pages,{sourceRef});
 const matched=matchEquibaseResults(card.snapshot,parsed,card.strategyId);
 const checks=[];
 const canonical=x=>JSON.stringify(x);
 const field=o=>o.field.map(h=>[String(h.n),String(h.name).trim().toLowerCase()]).sort((a,b)=>a[0].localeCompare(b[0]));
 for(const r of card.snapshot.races){
 const n=String(r.race.number),a=canonicalTieResult(matched.officials[n]),b=canonicalTieResult(card.officials[n]);
 const differences=[];
 if(!a?.verified||!b?.verified)differences.push('Missing verified official record');
 else{
 for(const k of ['track','date','race','surface','distance','distanceFurlongs','win2','exactaPay','exactaBase'])if(a[k]!==b[k])differences.push(k);
 if(canonical(field(a))!==canonical(field(b)))differences.push('field');
 if(canonical(a.finish.map(String))!==canonical(b.finish.map(String)))differences.push('finish');
 for(const h of officialPlacePrograms(a))if(a.place2?.[h]!==b.place2?.[h])differences.push('place2:'+h);
 if(Boolean(a.nonstandard)!==Boolean(b.nonstandard))differences.push('nonstandard');
 for(const k of ['nonstandardKind','finishTies','officialPositions','exactaPayouts'])if(canonical(a[k])!==canonical(b[k]))differences.push(k);
 }
 checks.push({race:n,pass:!differences.length,differences});
 }
 const expected=new Set(card.snapshot.races.map(r=>Number(r.race.number)));
 const identities=parsed.identities||[];
 const coverage=identities.length===expected.size&&new Set(identities.map(i=>i.race)).size===expected.size&&identities.every(i=>expected.has(i.race)&&i.date===card.snapshot.date&&i.track.toLowerCase().replace(/[^a-z0-9]/g,'')===card.snapshot.track.toLowerCase().replace(/[^a-z0-9]/g,''));
 return {pass:coverage&&checks.length>0&&checks.every(c=>c.pass)&&!matched.pending.length&&!parsed.pending.length,coverage,checks,pending:[...parsed.pending,...matched.pending],officials:matched.officials,method:'Fresh production chart parse; not an independent parser implementation'};
}

