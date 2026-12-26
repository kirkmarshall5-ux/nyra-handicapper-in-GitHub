import fs from 'node:fs/promises';
import {parseForwardPP,draftCardConfirmation} from '../combo-forward-card.mjs';
const [ppFile,outputFile,...extra]=process.argv.slice(2);
if(!ppFile||!outputFile||extra.length)throw Error('Usage: node scripts/combo-forward-prepare-card.mjs original-pp.pdf new-draft.json');
const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
const card=await parseForwardPP(ppFile,pdfjs);
await fs.writeFile(outputFile,JSON.stringify(draftCardConfirmation(card,pdfjs.version),null,2)+'\n',{flag:'wx',mode:0o600});
console.log(JSON.stringify({outputFile,track:card.track,date:card.date,races:Object.keys(card.races).length,status:'UNCONFIRMED_DRAFT_ONLY'},null,2));
