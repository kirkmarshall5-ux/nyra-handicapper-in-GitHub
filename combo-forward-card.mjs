// Research workflow only. No chart or result inputs are accepted.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {restoredPage} from './release-card-parser.js';
import {premiumPrintedIntegers} from './brisnet-positioned-operators-candidate.mjs';
import {parsePPCard} from './pp-format-router.js';
import {PREMIUM_CALLS_PARSER_ID} from './brisnet-premium-parser.js';
import {activeRunner} from './active-field.js';
import {captureForward} from './combo-forward-validation.mjs';
import {registerCapture} from './combo-forward-registry.mjs';
export const BUNDLE_SCHEMA='nyra-combo-forward-card-confirmation-v1';
function requireCard(card,pdfjsVersion){
 if(pdfjsVersion!=='4.10.38'||card?.parser_version!==PREMIUM_CALLS_PARSER_ID||!card.sourceName||!/^[a-f0-9]{64}$/.test(card.source_sha256??'')||!card.track||!/^\d{4}-\d{2}-\d{2}$/.test(card.date??''))throw Error('Original hashed Brisnet PP and pinned PDF.js required');
}
export async function parseForwardPP(ppFile,pdfjs){
 if(pdfjs.version!=='4.10.38')throw Error('Pinned PDF.js 4.10.38 required');
 const bytes=await fs.readFile(ppFile),pdf=await pdfjs.getDocument({data:new Uint8Array(bytes)}).promise,pages=[];
 try{for(let i=1;i<=pdf.numPages;i++){const pg=await pdf.getPage(i),c=await pg.getTextContent({disableNormalization:true}),ops=await pg.getOperatorList();const fonts=Object.fromEntries(Object.keys(c.styles).map(k=>[k,pg.commonObjs.get(k)?.name||'']));pages.push({...restoredPage(c.items,i,fonts),items:c.items,printedIntegers:premiumPrintedIntegers(c.items,ops,pdfjs.OPS)});}}
 finally{await pdf.destroy();}
 const card={...parsePPCard(pages,{sourceName:path.basename(ppFile)}),source_sha256:createHash('sha256').update(bytes).digest('hex')};
 requireCard(card,pdfjs.version);return card;
}
export function draftCardConfirmation(card,pdfjsVersion){
 requireCard(card,pdfjsVersion);
 return {schema:BUNDLE_SCHEMA,sourceSha256:card.source_sha256,sourceName:card.sourceName,track:card.track,date:card.date,notice:'DRAFT ONLY: printed entries and conditions are not confirmed. Compare each race against official current entries, scratches, conditions and scheduled post. Do not enter a past observation or capture time.',confirmations:Object.values(card.races).sort((a,b)=>Number(a.race)-Number(b.race)).map(r=>({
  track:card.track,date:card.date,race:Number(r.race),surface:r.surface,distanceFurlongs:r.distance_furlongs,printedPost:r.post??null,
  field:r.horses.filter(activeRunner).map(h=>({n:String(h.n),name:h.name})),allPrintedEntries:r.horses.map(h=>({n:String(h.n),name:h.name,entryStatus:h.original_entry_status||h.entry_status||'',printedOdds:h.odds??null})),
  manualAdmissions:[],verifiedByUser:false,confirmedBy:'',observedAt:'',rosterSource:'',postTimeEvidence:{sourceType:'TRACK_OFFICIAL',sourceUrl:'',scheduledPost:'',observedAt:'',verifiedByUser:false}
 }))};
}
export async function captureConfirmedCard({card,bundle,pdfjsVersion,directory,clock=Date.now}){
 requireCard(card,pdfjsVersion);
 if(bundle?.schema!==BUNDLE_SCHEMA||bundle.sourceSha256!==card.source_sha256||bundle.track!==card.track||bundle.date!==card.date||!Array.isArray(bundle.confirmations)||!bundle.confirmations.length)throw Error('Confirmation bundle must match the original PP hash and card identity');
 const numbers=bundle.confirmations.map(c=>Number(c?.race));
 if(numbers.some(n=>!Number.isSafeInteger(n)||!card.races[n])||new Set(numbers).size!==numbers.length)throw Error('Invalid or duplicate race confirmation');
 const report=[];
 // Each capture is timed and checked separately; subsequent races can still
 // be captured if an earlier race is already closed, PASS or unconfirmed.
 for(const c of [...bundle.confirmations].sort((a,b)=>Number(a.race)-Number(b.race))){
  try{
   const seal=captureForward({card,number:Number(c.race),confirmation:c,pdfjsVersion,now:clock()});
   // Ranking computation can take time: never publish if the post has since passed.
   if(clock()>=Date.parse(c.postTimeEvidence.scheduledPost))throw Error('Scheduled post passed during capture');
   const saved=await registerCapture(directory,seal,{beforePublish:()=>{if(clock()>=Date.parse(c.postTimeEvidence.scheduledPost))throw Error('Scheduled post passed before publication');}});
   report.push({race:Number(c.race),status:'CAPTURED',key:saved.key,digestSha256:seal.digestSha256,commonRateable:seal.record.models.every(m=>m.decision==='RATEABLE')});
  }catch(e){report.push({race:Number(c.race),status:'NOT_CAPTURED',reason:e.message});}
 }
 return {schema:'nyra-combo-forward-card-capture-report-v1',track:card.track,date:card.date,sourceSha256:card.source_sha256,captures:report,notice:'Local capture only, not independently timestamped. A captured race is not a settled race.'};
}
