// Offline, additive research replay. Never writes the supplied archive or touches live models.
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {restoredPage} from '../release-card-parser.js';
import {premiumPrintedIntegers} from '../brisnet-positioned-operators-candidate.mjs';
import {parsePPCard} from '../pp-format-router.js';
import {PREMIUM_CALLS_PARSER_ID} from '../brisnet-premium-parser.js';
import {rankCA2Validated} from '../ca2-raceday.js';
import {captureCombinedValidation} from '../historical-combined-validation.js';
import {buildRaceDashboard} from '../race-day-dashboard.js';
import {historicalStarterSelection} from '../historical-starter-selection.js';
import {reconcileChartStarters} from '../historical-chart-reconcile.js';
import {correctRaceConditions} from '../manual-race-conditions.js';
import {historicalSnapshot,verifyOfficial} from '../historical-results.js';
import {distanceIdentity,mergeEvidence} from '../historical-archive-evidence.js';
import {expandEvidenceBackup} from '../historical-evidence-storage.js';
import {projectCertifiedRecovery,validateCertifiedRecoveryPlan} from '../historical-certified-recovery.js';
const identity=(t,d,n)=>JSON.stringify([t,d,Number(n)]);
export const PDFJS_VERSION='4.10.38';
export function requirePinnedPdfVersion(version){if(version!==PDFJS_VERSION)throw Error('Combined backfill requires PDF.js '+PDFJS_VERSION+'; found '+version);}
export async function officialIndex(archive){
 if(!['nyra-historical-archive-compact-v1','nyra-historical-archive-evidence-v1'].includes(archive?.schema))throw Error('Use a complete historical archive backup');
 const plan=await validateCertifiedRecoveryPlan(archive.recoveryPlan);
 const evidence=mergeEvidence(projectCertifiedRecovery(expandEvidenceBackup(archive).records,plan),[]);
 const blocked=new Set(evidence.conflicts.map(c=>c.race)),index=new Map();
 for(const c of evidence.records)for(const r of c.snapshot.races){
  const n=r.race.number,k=identity(r.race.track,r.race.date,n),o=c.officials?.[n];
  if(blocked.has(k)||!o?.verified||r.cancelled)continue;
  try{if(distanceIdentity(o.distance)!==distanceIdentity(r.race.distance))continue;verifyOfficial(r,{...o,distance:r.race.distance});}
  catch{continue;}
  index.set(k,o);
 }
 return {index,blocked};
}
export function replayCombinedRace(card,number,official){
 const original=card.races?.[number];
 if(card.parser_version!==PREMIUM_CALLS_PARSER_ID||!card.source_sha256||!original)throw Error('Original operator-captured Brisnet Premium Plus required');
 if(!official?.verified||official.track!==card.track||official.date!==card.date||Number(official.race)!==Number(number))throw Error('No matching verified official chart');
 const checked=reconcileChartStarters(original.horses,official.field);if(!checked.ok)throw Error(checked.reason);
 // Ranking only receives the verified roster and conditions; not finish or payouts.
 let slots=historicalStarterSelection({BRISNET:{...card,races:{[number]:original}}},'BRISNET',number,checked.starters);
 const surface=official.surface==='Synthetic'?'Synth':official.surface;
 const furlongs=official.distanceFurlongs??(distanceIdentity(official.distance).startsWith('f:')?Number(distanceIdentity(official.distance).slice(2)):null);
 if(!Number.isFinite(furlongs))throw Error('Verified official distance required');
 if(original.surface!==surface||original.distance_furlongs!==furlongs){
  slots=correctRaceConditions(slots,'BRISNET',number,{surface,furlongs});
  slots.BRISNET.races[number].manual_conditions.provenance='AUTOMATIC_EQUIBASE_CHART';
  slots=historicalStarterSelection(slots,'BRISNET',number,checked.starters);
 }
 const race=slots.BRISNET.races[number];
 const dashboard=buildRaceDashboard({anchor:race,sources:{BRISNET:{race}}});
 const ca=rankCA2Validated(race,race.date),model=captureCombinedValidation(dashboard,race,ca);
 if(!model)throw Error('Combined capture unavailable');
 dashboard.models.push(model);
 const snapshot=historicalSnapshot({dashboards:[dashboard],sources:[{provider:'BRISNET',name:card.sourceName,sha256:card.source_sha256,parserVersion:card.parser_version}]});
 // Additive model-only export: do not generate alternative rankings for existing models.
 snapshot.races[0].models=snapshot.races[0].models.filter(m=>m.id===model.id);
 const info=snapshot.races[0].race;
 if(distanceIdentity(official.distance)!==distanceIdentity(info.distance))throw Error('Official distance mismatch');
 verifyOfficial(snapshot.races[0],{...official,distance:info.distance});
 return {snapshot,officials:{[number]:structuredClone(official)}};
}
async function parseOriginal(file,pdfjs){
 requirePinnedPdfVersion(pdfjs.version);
 const bytes=await fs.readFile(file),pdf=await pdfjs.getDocument({data:new Uint8Array(bytes)}).promise,pages=[];
 try{for(let p=1;p<=pdf.numPages;p++){
  const pg=await pdf.getPage(p),content=await pg.getTextContent({disableNormalization:true}),operators=await pg.getOperatorList();
  const fonts=Object.fromEntries(Object.keys(content.styles).map(k=>[k,pg.commonObjs.get(k)?.name||'']));
  pages.push({...restoredPage(content.items,p,fonts),items:content.items,printedIntegers:premiumPrintedIntegers(content.items,operators,pdfjs.OPS)});
 }}finally{await pdf.destroy();}
 return {...parsePPCard(pages,{sourceName:path.basename(file)}),source_sha256:createHash('sha256').update(bytes).digest('hex')};
}
async function main(){
 const [archiveFile,out,...files]=process.argv.slice(2);
 if(!archiveFile||!out||!files.length)throw Error('Usage: node scripts/combined-backfill.mjs archive.json new-output.json original-pp.pdf ...');
 const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');requirePinnedPdfVersion(pdfjs.version);
 const {index,blocked}=await officialIndex(JSON.parse(await fs.readFile(archiveFile,'utf8')));
 const cards=[],report=[],seen=new Set();
 for(const file of files){
  const card=await parseOriginal(file,pdfjs);
  for(const number of Object.keys(card.races)){
   const k=identity(card.track,card.date,number);if(seen.has(k))throw Error('Duplicate original PP race in replay: '+k);seen.add(k);
   try{if(blocked.has(k))throw Error('Disputed archive race');const c=replayCombinedRace(card,number,index.get(k));cards.push(c);const m=c.snapshot.races[0].models[0];report.push({track:card.track,date:card.date,race:Number(number),decision:m.decision,reason:m.reason??null});}
   catch(e){report.push({track:card.track,date:card.date,race:Number(number),decision:'BLOCKED',reason:e.message});}
  }
 }
 if(!cards.length)throw Error('No verified Combined decisions; no export was written');
 const exportData={schema:'nyra-historical-batch-v1',cards,rows:[],notice:'Retrospective Combined validation supplement only; does not overwrite source archive.',replay:{pdfjs:PDFJS_VERSION,report}};
 await fs.writeFile(out,JSON.stringify(exportData),{flag:'wx'});
 console.log(JSON.stringify({output:out,rateable:report.filter(r=>r.decision==='RATEABLE').length,pass:report.filter(r=>r.decision==='PASS').length,blocked:report.filter(r=>r.decision==='BLOCKED').length,report},null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)main().catch(e=>{console.error(e.message);process.exitCode=1;});
