import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {parsePPCard} from '../pp-format-router.js';
import {rankBrisnetModels,isBrisnetRace} from '../brisnet-models.js';
import {rankBrisnetResearch,BRISNET_RESEARCH_PROFILE} from '../brisnet-research.js';
import {nativeFeatures,rankTapetaNative} from '../tapeta-native-adapter.mjs';
import {activeRunner} from '../active-field.js';
import {MODEL} from '../contender-model.js';

const [output,...files]=process.argv.slice(2);
if(!output||!files.length||!output.endsWith('.json'))throw Error('Usage: node scripts/export-research-inputs.mjs output.json card.pdf ...');
const cards=[];
const seen=new Set();
for(const file of files){
 const bytes=fs.readFileSync(file),sha256=createHash('sha256').update(bytes).digest('hex');
 if(seen.has(sha256))throw Error('Duplicate PDF: '+file);
 seen.add(sha256);
 const doc=await getDocument({data:new Uint8Array(bytes),disableFontFace:true}).promise,pages=[];
 try{
 for(let p=1;p<=doc.numPages;p++){const page=await doc.getPage(p);await page.getOperatorList();const c=await page.getTextContent({disableNormalization:true});pages.push({pageNumber:p,items:c.items});}
 const card=parsePPCard(pages,{sourceName:file});
 const races=Object.values(card.races).map(r=>{
 if(!isBrisnetRace(r))throw Error('Not a Brisnet race: '+file);
 const rr=rankBrisnetResearch(r),contender=rankBrisnetModels(r)?.contender??null,native=rankTapetaNative(r);
 return {race:r.race,surface:r.surface,distance:r.distance_furlongs,active_field:r.horses.filter(activeRunner).map(h=>String(h.n)),race_input:r,native_inputs:r.horses.map(h=>nativeFeatures(h,r.date)),models:{rr,contender,native}};
 });
 cards.push({file,sha256,track:card.track,date:card.date,parser:card.parser_version,races});
 }finally{await doc.destroy();}
}
let revision=null,dirty=null;
try{revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();dirty=!!execFileSync('git',['status','--porcelain','--untracked-files=no'],{encoding:'utf8'}).trim();}catch{}
const result={schema:'NYRA-RESEARCH-INPUTS-1',created_at:new Date().toISOString(),revision,dirty,field_status:'AS_IMPORTED_NOT_OFFICIALLY_RECONCILED',research_only:true,coefficients:MODEL,rr_profile:BRISNET_RESEARCH_PROFILE,cards};
fs.writeFileSync(output,JSON.stringify(result,null,2),{flag:'wx'});
console.log('Exported '+cards.length+' cards. Official field, results and independent score parity still require validation.');
