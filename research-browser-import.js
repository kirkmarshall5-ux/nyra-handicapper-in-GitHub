import {premiumPrintedIntegers} from './brisnet-positioned-operators-candidate.mjs';
import {parsePPCard} from './pp-format-router.js';
import {rankBrisnetModels,isBrisnetRace} from './brisnet-models.js';
import {rankBrisnetResearch} from './brisnet-research.js';
import {nativeFeatures,rankTapetaNative} from './tapeta-native-adapter.mjs';
import {activeRunner} from './active-field.js';

export async function importResearchPDF(file,getDocument,pdfPages){
 if(!file||typeof getDocument!=='function')throw Error('Original PDF and production PDF loader required');
 if(typeof pdfPages==='function')return scorePages(await pdfPages(file,()=>{}),file);
 const task=getDocument({data:new Uint8Array(await file.arrayBuffer()),disableFontFace:true});
 try{
 const doc=await task.promise,pages=[];
 for(let p=1;p<=doc.numPages;p++){
 const page=await doc.getPage(p);
 const operators=await page.getOperatorList();
 const c=await page.getTextContent({disableNormalization:true});
 pages.push({pageNumber:p,items:c.items,printedIntegers:premiumPrintedIntegers(c.items,operators)});
 }
 return scorePages(pages,file);
 }finally{await task.destroy();}
}
function scorePages(pages,file){
 const card=parsePPCard(pages,{sourceName:file.name});
 const races=Object.values(card.races).map(r=>{
 if(!isBrisnetRace(r))throw Error('Not a Brisnet race');
 return {race:r.race,surface:r.surface,distance:r.distance_furlongs,active_field:r.horses.filter(activeRunner).map(h=>String(h.n)),race_input:r,native_inputs:r.horses.map(h=>nativeFeatures(h,r.date)),models:{rr:rankBrisnetResearch(r),contender:rankBrisnetModels(r)?.contender??null,native:rankTapetaNative(r)}};
 });
 if(!races.length)throw Error('No imported races');
 return {file:file.name,track:card.track,date:card.date,parser:card.parser_version,races,field_status:'AS_IMPORTED_NOT_OFFICIALLY_RECONCILED'};
}
