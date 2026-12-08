import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const base='http://127.0.0.1:8765/';
for(let i=0;i<30;i++){try{if((await fetch(base+'historical-evidence-check.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({acceptDownloads:true}),p=await context.newPage();
 await p.goto(base+'historical-evidence-check.html');
 await p.locator('#run').click();await p.waitForFunction(()=>document.querySelector('#out').textContent.startsWith('PASS'));
 await p.reload();await p.locator('#verify').click();await p.waitForFunction(()=>document.querySelector('#out').textContent.startsWith('PASS'));
 await p.goto(base+'historical-database-management.html');
 await p.waitForFunction(()=>document.querySelector('#inventory').children.length>0);
 const before=await p.locator('#inventory').innerText();
 const pending=p.waitForEvent('download');await p.locator('#download').click();const download=await pending;
 const bytes=await readFile(await download.path());const backup=JSON.parse(bytes);assert.equal(backup.records.length,1);
 const clean=await browser.newContext(),q=await clean.newPage();
 await q.goto(base+'historical-database-management.html');
 await q.waitForFunction(()=>document.querySelector('#inventory').children.length>0);
 const upload=async buffer=>{await q.locator('#upload').setInputFiles({name:'backup.json',mimeType:'application/json',buffer});await q.waitForFunction(()=>!document.querySelector('#upload').disabled);};
 await upload(bytes);assert.equal(await q.locator('#inventory').innerText(),before);
 await upload(bytes);assert.equal(await q.locator('#inventory').innerText(),before);
 await upload(Buffer.from('{broken'));assert.match(await q.locator('#status').innerText(),/Error:/);assert.equal(await q.locator('#inventory').innerText(),before);
 await q.reload();await q.waitForFunction(()=>document.querySelector('#inventory').children.length>0);assert.equal(await q.locator('#inventory').innerText(),before);
 const restored=await q.evaluate(async()=>{const m=await import('/historical-evidence-storage.js');return m.downloadEvidenceData();});assert.deepEqual(restored,backup);
 const realistic=await q.evaluate(async()=>{
 const m=await import('/historical-evidence-storage.js');
 const cards=Array.from({length:250},(_,i)=>{
 const date=new Date(Date.UTC(2021,0,1+i)).toISOString().slice(0,10);
 const field=Array.from({length:12},(_,j)=>({n:String(j+1),name:'Horse '+(j+1)}));
 const races=Array.from({length:9},(_,j)=>({race:{track:'Capacity Test',date,number:j+1,surface:'Dirt',distance:'6F'},field,models:['brisResearch','brisContender','drfV44c','primePower','morningLine'].map(id=>({id,model_id:'test-v1',available:true,decision:'RATEABLE',rankings:field.map((h,k)=>({...h,rank:k+1,score:100-k}))}))}));
 return {snapshot:{schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',track:'Capacity Test',date,capturedAt:date+'T23:00:00Z',races},officials:{}};
 });
 await m.appendEvidence(cards);const b=await m.downloadEvidenceData();return {count:b.records.length,bytes:new TextEncoder().encode(JSON.stringify(b)).length};
 });
 assert.equal(realistic.count,251);await q.reload();await q.waitForFunction(()=>document.querySelector('#inventory').children.length>0);
 const count=await q.evaluate(async()=> (await (await import('/historical-evidence-storage.js')).readEvidence()).length);assert.equal(count,251);
 console.log('PASS: realistic full-field browser storage',realistic);
 console.log('PASS: migration, reload, actual download, clean restore, duplicate import, malformed import, restored record equality');
}finally{await browser.close();}
