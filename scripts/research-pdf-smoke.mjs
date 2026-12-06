import assert from 'node:assert/strict';
import {getDocument,version} from 'pdfjs-dist/legacy/build/pdf.mjs';
assert.equal(version,'4.10.38');
import {parsePPCard} from '../pp-format-router.js';
const lines=[[20,180,"Premium Plus PP's"],[140,180,"Belmont"],[205,180,"Race 1 December 5, 2026 6 Furlongs"],[20,165,"BRISNET"],[65,140,"Fixture Horse (NA 0)"],[190,140,"Life: 0 0-0-0"],[20,135,"1"],[20,126,"5/2"]];
const stream=lines.map(([x,y,t])=>'BT /F1 8 Tf '+x+' '+y+' Td ('+t.replace(/[()]/g,c=>'\\'+c)+') Tj ET').join('\n');
const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream'];
let pdf='%PDF-1.4\n';const offsets=[0];
for(const [i,obj] of objects.entries()){offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';}
const xref=Buffer.byteLength(pdf);
pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
const doc=await getDocument({data:new Uint8Array(Buffer.from(pdf)),disableFontFace:true,standardFontDataUrl:new URL('../node_modules/pdfjs-dist/standard_fonts/',import.meta.url).pathname}).promise;
try{assert.equal(doc.numPages,1);const page=await doc.getPage(1);await page.getOperatorList();const content=await page.getTextContent({disableNormalization:true});console.log('Fixture extracted items:',JSON.stringify(content.items.map(i=>({str:i.str,x:i.transform?.[4],y:i.transform?.[5]}))));assert.ok(content.items.some(i=>i.str.trim()==="Premium Plus PP's"));const card=parsePPCard([{pageNumber:1,items:content.items}],{sourceName:'synthetic-fixture.pdf'});assert.equal(card.track,'Belmont');assert.equal(card.date,'2026-12-05');assert.equal(card.races[1].distance_furlongs,6);assert.equal(card.races[1].horses[0].name,'Fixture Horse');assert.equal(card.races[1].horses[0].n,'1');assert.equal(card.races[1].horses[0].ml,'5/2');assert.equal(card.races[1].horses[0].life_starts,0);console.log('Production Premium Plus importer fixture passed');}finally{await doc.destroy();}
