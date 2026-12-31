// Research-only CLI. It accepts one original pre-race PP and a manually confirmed
// roster, never a result chart. The local digest checks saved record integrity; there is no independent timestamp.
import fs from 'node:fs/promises';
import path from 'node:path';
import {homedir} from 'node:os';
import {createHash} from 'node:crypto';
import {restoredPage} from '../release-card-parser.js';
import {premiumPrintedIntegers} from '../brisnet-positioned-operators-candidate.mjs';
import {parsePPCard} from '../pp-format-router.js';
import {captureForward} from '../combo-forward-validation.mjs';
import {registerCapture} from '../combo-forward-registry.mjs';
const [ppFile,confirmationFile,...extra]=process.argv.slice(2);
if(!ppFile||!confirmationFile||extra.length)throw Error('Usage: node scripts/combo-forward-capture.mjs original-pp.pdf confirmation.json');
const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
if(pdfjs.version!=='4.10.38')throw Error('Pinned PDF.js 4.10.38 required');
const confirmation=JSON.parse(await fs.readFile(confirmationFile,'utf8'));
const bytes=await fs.readFile(ppFile),pdf=await pdfjs.getDocument({data:new Uint8Array(bytes)}).promise,pages=[];
try{
 for(let i=1;i<=pdf.numPages;i++){
  const pg=await pdf.getPage(i),c=await pg.getTextContent({disableNormalization:true}),ops=await pg.getOperatorList();
  const fonts=Object.fromEntries(Object.keys(c.styles).map(k=>[k,pg.commonObjs.get(k)?.name||'']));
  pages.push({...restoredPage(c.items,i,fonts),items:c.items,printedIntegers:premiumPrintedIntegers(c.items,ops,pdfjs.OPS)});
 }
}finally{await pdf.destroy();}
const card={...parsePPCard(pages,{sourceName:path.basename(ppFile)}),source_sha256:createHash('sha256').update(bytes).digest('hex')};
// Capture time is taken after parsing, and never accepted from command-line inputs.
const seal=captureForward({card,number:confirmation.race,confirmation,pdfjsVersion:pdfjs.version});
const {path:out}=await registerCapture(path.join(homedir(),'.nyra-combo-forward','captures'),seal,{beforePublish:()=>{if(Date.now()>=Date.parse(confirmation.postTimeEvidence.scheduledPost))throw Error('Scheduled post passed before publication');}});
console.log(JSON.stringify({output:out,digestSha256:seal.digestSha256,notice:'Local pre-race research capture. Save this record before the race; no external receipt or registration required. Not independently timestamped.'},null,2));


