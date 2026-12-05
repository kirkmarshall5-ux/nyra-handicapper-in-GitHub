import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {parsePPCard} from '../pp-format-router.js';
import {nativeFeatures,rankTapetaNative} from '../tapeta-native-adapter.mjs';
const files=process.argv.slice(2);
if(!files.length)throw Error('Supply original Brisnet PDF paths');
const cards=[];
for(const file of files){
 const bytes=fs.readFileSync(file),doc=await getDocument({data:new Uint8Array(bytes),disableFontFace:true}).promise,pages=[];
 try{
 for(let p=1;p<=doc.numPages;p++){const page=await doc.getPage(p);await page.getOperatorList();const c=await page.getTextContent({disableNormalization:true});pages.push({pageNumber:p,items:c.items});}
 const card=parsePPCard(pages,{sourceName:file});
 cards.push({file,sha256:createHash('sha256').update(bytes).digest('hex'),track:card.track,date:card.date,parser:card.parser_version,races:Object.values(card.races).map(r=>({race:r.race,surface:r.surface,distance:r.distance_furlongs,runners:r.horses.map(h=>({n:h.n,name:h.name,entry_status:h.entry_status,life_starts:h.life_starts,features:nativeFeatures(h,r.date),lines:(h.ratings?.lines||[]).map(l=>({date:l.date,speed:l.speed,e2:l.e2,lp:l.late,furlongs:l.furlongs,source:l.source}))})),native:rankTapetaNative(r)}))});
 }finally{await doc.destroy();}
}
fs.writeFileSync('NATIVE_IMPORT_AUDIT.json',JSON.stringify({cards},null,2));
console.log('Exported production evidence for '+cards.length+' cards; numerical comparison still required.');
