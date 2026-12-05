import assert from 'node:assert/strict';
import {getDocument,version} from 'pdfjs-dist/legacy/build/pdf.mjs';
assert.equal(version,'4.10.38');
const stream='BT /F1 12 Tf 40 100 Td (Research PDF smoke fixture) Tj ET';
const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream'];
let pdf='%PDF-1.4\n';const offsets=[0];
for(const [i,obj] of objects.entries()){offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';}
const xref=Buffer.byteLength(pdf);
pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
const doc=await getDocument({data:new Uint8Array(Buffer.from(pdf)),disableFontFace:true}).promise;
try{assert.equal(doc.numPages,1);const page=await doc.getPage(1);await page.getOperatorList();const content=await page.getTextContent({disableNormalization:true});assert.ok(content.items.some(i=>i.str==='Research PDF smoke fixture'));console.log('Pinned PDF dependency and extraction API passed');}finally{await doc.destroy();}
