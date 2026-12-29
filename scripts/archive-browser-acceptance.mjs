import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const base='http://127.0.0.1:8765/';
for(let i=0;i<30;i++){try{if((await fetch(base+'historical-evidence-check.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
const browser=await chromium.launch({headless:true});
// Only this isolated Playwright fixture may be reset destructively between
// scenarios. Product restore must reject any removal of retained evidence.
async function resetFixture(page,backup){
 await page.evaluate(async backup=>{
  const storage=await import('/historical-evidence-storage.js');
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('nyra-historical-evidence-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{await new Promise((resolve,reject)=>{const tx=db.transaction('evidence','readwrite');tx.objectStore('evidence').clear();tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});}finally{db.close();}
  await storage.importEvidenceData(backup,{replace:true});
 },backup);
}
async function assertDestructiveRestoreRejected(page,backup){
 const result=await page.evaluate(async backup=>{
  const storage=await import('/historical-evidence-storage.js'),before=await storage.downloadEvidenceData();
  let error='';try{await storage.importEvidenceData(backup,{replace:true});}catch(e){error=String(e.message);}
  return {error,unchanged:JSON.stringify(before)===JSON.stringify(await storage.downloadEvidenceData())};
 },backup);
 assert.match(result.error,/remove verified official evidence|remove original historical source evidence|conflict-free backup/);
 assert.equal(result.unchanged,true);
}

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
 const retained=await q.evaluate(async backup=>{
  const storage=await import('/historical-evidence-storage.js');
  const pending=structuredClone(backup.records[0]);
  pending.officials={};
  pending.snapshot.sources=[{provider:'BRISNET',name:'fixture.pdf',sha256:'a'.repeat(64),parserVersion:'fixture-v1'}];
  pending.pendingInputs=[{file:'fixture.pdf',card:{source_format:'BRISNET',track:pending.snapshot.track,date:pending.snapshot.date,source_sha256:'a'.repeat(64),parser_version:'fixture-v1',races:{}}}];
  const {exportEvidence,restoreEvidence}=await import('/historical-archive-evidence.js');
  const exported=exportEvidence([pending]);
  const restored=restoreEvidence([],JSON.parse(JSON.stringify(exported)));
  let rejected=false;
  const bad=structuredClone(pending);bad.pendingInputs[0].card.source_sha256='wrong';
  try{exportEvidence([bad]);}catch{rejected=true;}
  const dual=structuredClone(pending);
  dual.snapshot.sources.push({provider:'DRF',name:'drf.pdf',sha256:'b'.repeat(64),parserVersion:'fixture-v1'});
  dual.pendingInputs.push({file:'drf.pdf',card:{...dual.pendingInputs[0].card,source_format:'DRF',source_sha256:'b'.repeat(64)}});
  const dualOK=restoreEvidence([],exportEvidence([dual])).records[0].pendingInputs.length===2;
  const rejects=mutate=>{const x=structuredClone(dual);mutate(x);try{exportEvidence([x]);return false;}catch{return true;}};
  return {same:JSON.stringify(restored.records[0].pendingInputs)===JSON.stringify(pending.pendingInputs),rejected,dualOK,missing:rejects(x=>x.pendingInputs.pop()),duplicate:rejects(x=>x.pendingInputs[1]=x.pendingInputs[0]),provider:rejects(x=>x.pendingInputs[0].card.source_format='DRF')};
 },backup);
 assert.deepEqual(retained,{same:true,rejected:true,dualOK:true,missing:true,duplicate:true,provider:true});
 console.log('PASS: retained pending PP backup round trip and fingerprint mismatch rejection');
 const comparison=await browser.newContext({viewport:{width:768,height:1024},hasTouch:true});
 const page=await comparison.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'historical-comparison.html');
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Archive empty'));
 const comparisonBackup=structuredClone(backup);
 const c=comparisonBackup.records[0],r=c.snapshot.races[0];
 r.models=['brisResearch','primePower'].map(id=>({id,model_id:'test-v1',available:true,decision:'RATEABLE',rankings:structuredClone(r.field)}));
 c.officials[1]={track:r.race.track,date:r.race.date,race:1,surface:r.race.surface,distance:r.race.distance,field:structuredClone(r.field),finish:['1','2'],win2:8,place2:{1:4,2:3},exactaPay:12,exactaBase:1,verified:true,sourceRef:'browser-fixture.pdf'};
 await page.evaluate(async backup=>{await (await import('/historical-evidence-storage.js')).importEvidenceData(backup);},comparisonBackup);
 await page.locator('#reload').click();
 await page.waitForFunction(()=>document.querySelector('#results').rows.length>1);
 const expected=await page.evaluate(async()=>{
 const records=await (await import('/historical-evidence-storage.js')).readEvidence();
 const models=[...document.querySelectorAll('#models input:checked')].map(e=>{const [model,modelVersion]=JSON.parse(e.value);return {model,modelVersion};});
 const s=(await import('/historical-comparison.js')).historicalComparison(records,models);
 return s.models.map(m=>m.roi===null?'—':m.roi.toFixed(2)+'%');
 });
 assert.deepEqual(expected,['300.00%','300.00%']);
 {
 // Consolidated research uses the same browser database and preserves it.
 const researchBackup=structuredClone(comparisonBackup);
 const rr=researchBackup.records[0].snapshot.races[0];
 // Four ranked starters permit every independent exacta structure; keep the original
 // two-horse comparison fixture unchanged for the archive verification above.
 const companions=[{n:'3',name:'Fixture Three'},{n:'4',name:'Fixture Four'}];
 rr.field.push(...companions);
 for(const model of rr.models)model.rankings.push(...companions.map(h=>({...h})));
 researchBackup.records[0].officials[1].field=structuredClone(rr.field);
 researchBackup.records[0].officials[1].finish=['1','2','3','4'];
 rr.models.push({...structuredClone(rr.models[0]),id:'drfBlend',label:'Retired test model'});
 const researchContext=await browser.newContext({viewport:{width:768,height:1024},hasTouch:true});
 const research=await researchContext.newPage(),researchErrors=[];
 research.on('pageerror',e=>researchErrors.push(e.message));
 await research.goto(base+'historical-roi-simulator.html');
 await research.evaluate(async b=>{await (await import('/historical-evidence-storage.js')).importEvidenceData(b);},researchBackup);
 await research.locator('#reload').click();
 await research.waitForFunction(()=>document.querySelector('#results').rows.length>1);
 assert.equal(await research.locator('#models input').count(),2);
 assert.equal(await research.locator('#otherModels input').count(),1);
 assert.equal(await research.locator('#otherModelDetails').getAttribute('open'),null);
 const beforeResearch=await research.evaluate(async()=> (await import('/historical-evidence-storage.js')).downloadEvidenceData());
 const metric=async name=>research.locator('#results tr').filter({has:research.getByText(name,{exact:true})}).locator('td').allTextContents();
 assert.deepEqual(await metric('ROI'),expected);
 assert.equal(await research.locator('#summaryCards article').count(),2);
 assert.deepEqual(await research.locator('#summaryCards strong').allTextContents(),expected);
 assert.equal(await research.locator('#bankroll svg polyline').count(),2);
 await research.locator('#compareStrategies').click();
 assert.equal(await research.locator('#strategyResults tr').count(),5);
 const strategyRows=await research.locator('#strategyResults tr').allTextContents();
 assert.match(strategyRows[1],/Win only1\$2\.00\$8\.00\$6\.00/);
 assert.match(strategyRows[2],/Exacta 1 with 21\$2\.00\$24\.00\$22\.00/);
 assert.match(strategyRows[3],/Exacta 1 with 2,31\$4\.00\$24\.00\$20\.00/);
 assert.match(strategyRows[4],/Exacta 1 with 2,3,41\$6\.00\$24\.00\$18\.00/);
 await research.locator('#strategyWin').fill('5');
 await research.locator('#strategyWin').press('Tab');
 assert.equal(await research.locator('#strategyResults tr').count(),0);
 await research.locator('#compareStrategies').click();
 assert.equal(await research.locator('#strategyResults tr').count(),5);
 // Unequal eligibility: add a two-starter race, which cannot settle the wider exactas.
 const extra=structuredClone(comparisonBackup),extraCard=extra.records[0],extraDate='2025-02-01';
 extraCard.snapshot.date=extraDate;
 for(const race of extraCard.snapshot.races){race.race.date=extraDate;race.models=race.models.filter(m=>m.id!=='primePower');}
 for(const official of Object.values(extraCard.officials))official.date=extraDate;
 await research.evaluate(async b=>{await (await import('/historical-evidence-storage.js')).importEvidenceData(b);},extra);
 await research.locator('#reload').click();
 await research.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('2 archive'));
 await research.locator('#strategyWin').fill('2');
 await research.locator('#compareStrategies').click();
 assert.match(await research.locator('#strategyStatus').innerText(),/1 common eligible races/);
 const strategyCells=await research.locator('#strategyResults tr').nth(1).locator('td').allTextContents();
 assert.deepEqual(strategyCells.slice(1),['1','$2.00','$8.00','$6.00','300.00%','$300.00']);
 await assertDestructiveRestoreRejected(research,researchBackup);
 await resetFixture(research,researchBackup);
 await research.locator('#reload').click();
 await research.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('1 archive'));
 console.log('PASS: independent wager totals, unequal rank eligibility and equal-budget net');
 // Quick amounts must never turn on an inactive wager.
 await research.locator('#preset').selectOption('winOnly');
 await research.locator('#quickAmounts button[data-amount="5"]').click();
 assert.equal(await research.locator('#win').inputValue(),'5');
 assert.equal(await research.locator('#place').inputValue(),'0');
 assert.equal(await research.locator('#exacta').inputValue(),'0');
 await research.locator('#preset').selectOption('wpbox');
 await research.locator('#quickAmounts button[data-amount="5"]').click();
 assert.equal(await research.locator('#win').inputValue(),'5');
 assert.equal(await research.locator('#place').inputValue(),'5');
 assert.equal(await research.locator('#exacta').inputValue(),'5');
 for(const [preset,stake,returned] of [['winOnly','$2.00','$8.00'],['exacta12','$2.00','$24.00'],['exacta123','$4.00','$24.00'],['exacta1234','$6.00','$24.00'],['wbox','$4.00','$20.00'],['wp','$4.00','$12.00'],['wpbox','$6.00','$24.00']]){
  await research.locator('#preset').selectOption(preset);
  await research.locator('#compare').click();
  assert.deepEqual(await metric('Stake'),[stake,stake]);
  assert.deepEqual(await metric('Return'),[returned,returned]);
 }
 await research.locator('#otherModelDetails summary').click();
 await research.locator('#otherModels input').check();
 await research.locator('#win').fill('5');
 await research.locator('#compare').click();
 await research.locator('summary').filter({hasText:'Saved strategies (this browser)'}).click();
 await research.locator('#saveName').fill('Custom research fixture');
 await research.locator('#saveStrategy').click();
 await research.reload();
 await research.waitForFunction(()=>document.querySelector('#results').rows.length>1);
 await research.locator('summary').filter({hasText:'Saved strategies (this browser)'}).click();
 await research.locator('#saved').selectOption('Custom research fixture');
 await research.locator('#restoreStrategy').click();
 assert.equal(await research.locator('#win').inputValue(),'5');
 assert.equal(await research.locator('#otherModels input').isChecked(),true);
 assert.equal((await metric('Stake')).length,3);
 assert.deepEqual(await research.evaluate(async()=> (await import('/historical-evidence-storage.js')).downloadEvidenceData()),beforeResearch);
 assert.deepEqual(researchErrors,[]);
 await researchContext.close();
 console.log('PASS: consolidated presets, retired model selection, saved custom strategy and database preservation');
 // Isolated second-place chart fixture, retaining both independently paid exactas.
 const tieBackup=structuredClone(researchBackup),tieOfficial=tieBackup.records[0].officials[1];
 Object.assign(tieOfficial,{nonstandard:true,nonstandardKind:'SECOND_PLACE_DEAD_HEAT_V1',finishTies:[{place:2,programs:['2','3']}],officialPositions:{1:1,2:2,3:2,4:4},verification:'AUTOMATIC_EQUIBASE_CHART',win2:3.6,place2:{1:2.2,2:2.4,3:2.4},exactaPayouts:{'1-2':2.9,'1-3':3.9}});
 delete tieOfficial.exactaPay;
 const tieContext=await browser.newContext({viewport:{width:768,height:1024},hasTouch:true});
 const tiePage=await tieContext.newPage(),tieErrors=[];
 tiePage.on('pageerror',e=>tieErrors.push(e.message));
 await tiePage.goto(base+'historical-roi-simulator.html');
 await tiePage.evaluate(async b=>{await (await import('/historical-evidence-storage.js')).importEvidenceData(b);},tieBackup);
 await tiePage.locator('#reload').click();
 await tiePage.waitForFunction(()=>document.querySelector('#results').rows.length>1);
 await tiePage.locator('#compareStrategies').click();
 const tieRows=await tiePage.locator('#strategyResults tr').allTextContents();
 assert.equal(tieRows.length,5);
 assert.match(tieRows[1],/Win only1\$2\.00\$3\.60\$1\.60/);
 assert.match(tieRows[2],/Exacta 1 with 21\$2\.00\$5\.80\$3\.80/);
 assert.match(tieRows[3],/Exacta 1 with 2,31\$4\.00\$13\.60\$9\.60/);
 assert.match(tieRows[4],/Exacta 1 with 2,3,41\$6\.00\$13\.60\$7\.60/);
 for(const [preset,stake,returned] of [['winOnly','$2.00','$3.60'],['exacta12','$2.00','$5.80'],['exacta123','$4.00','$13.60'],['exacta1234','$6.00','$13.60']]){
  await tiePage.locator('#preset').selectOption(preset);
  await tiePage.locator('#compare').click();
  const cells=async name=>tiePage.locator('#results tr').filter({has:tiePage.getByText(name,{exact:true})}).locator('td').allTextContents();
  assert.deepEqual(await cells('Stake'),[stake,stake]);
  assert.deepEqual(await cells('Return'),[returned,returned]);
 }
 await tiePage.evaluate(async b=>{await (await import('/historical-evidence-storage.js')).importEvidenceData(b);},tieBackup);
 await tiePage.locator('#reload').click();
 await tiePage.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('1 archive'));
 await tiePage.locator('#compareStrategies').click();
 assert.deepEqual(await tiePage.locator('#strategyResults tr').allTextContents(),tieRows);
 assert.deepEqual(tieErrors,[]);
 await tieContext.close();
 console.log('PASS: second-place dead heat independent win and exacta stakes, both payouts and duplicate import');

 }
 const dashboardContext=await browser.newContext({viewport:{width:768,height:1024},hasTouch:true});
 const dashboard=await dashboardContext.newPage();
 await dashboard.goto(base+'index.html?qa=1');
 await dashboard.waitForFunction(()=>typeof window.qaRenderHistoricalPerformance==='function');
 const rendered=await dashboard.evaluate(async backup=>{
  const records=backup.records;
  const r=records[0].snapshot.races[0];
  const target=document.createElement('div');
  const host=document.createElement('div');host.className='dashboard-readiness';target.append(host);
  const models=r.models.filter(m=>!['primePower','morningLine'].includes(m.id)).map(m=>({...m,label:'Brisnet RR'}));
  for(const m of models){const box=document.createElement('div'),heading=document.createElement('b');heading.textContent=m.label;box.append(heading);host.append(box);}
  const d={race:{...r.race,date:'2099-01-01',surface:'Synth',distance_furlongs:6},field:r.field,models};

  window.qaRenderHistoricalPerformance(target,d,records,{mode:'all'});
  return {periods:[...target.querySelectorAll('select option')].map(o=>o.textContent),text:target.textContent};
 },comparisonBackup);
 assert.deepEqual(rendered.periods,['All','30','15','7']);
 assert.match(rendered.text,/Turf · Sprint/);
 assert.match(rendered.text,/Dirt · Sprint/);
 assert.match(rendered.text,/Synth · Sprint/);
 const notification=await dashboard.evaluate(async backup=>{
  const storage=await import('/historical-evidence-storage.js');
  let events=0;
  const listener=()=>events++;
  await storage.importEvidenceData(backup);
  window.addEventListener('historical-evidence-changed',listener);
  try{
   await storage.importEvidenceData(backup);
   const duplicateEvents=events;
   const render=async()=>{
    const records=await storage.readEvidence();
    const r=backup.records[0].snapshot.races[0];
    const target=document.createElement('div'),host=document.createElement('div');
    host.className='dashboard-readiness';target.append(host);
    const models=r.models.filter(m=>m.id==='brisResearch').map(m=>({...m,label:'Brisnet RR'}));
    const box=document.createElement('div'),heading=document.createElement('b');
    heading.textContent='Brisnet RR';box.append(heading);host.append(box);
    window.qaRenderHistoricalPerformance(target,{race:{...r.race,date:'2099-01-01',distance_furlongs:6},field:r.field,models},records,{mode:'all'});
    return box.querySelector('.history-period').textContent;
   };
   const before=await render();
   const extra=structuredClone(backup);
   const card=extra.records[0],date='2025-01-02';
   card.snapshot.date=date;
   for(const race of card.snapshot.races)race.race.date=date;
   for(const official of Object.values(card.officials))official.date=date;
   await storage.importEvidenceData(extra);
   const newEvents=events-duplicateEvents;
   const after=await render();
   await storage.importEvidenceData(extra);
   const records=await storage.readEvidence();
   return {duplicateEvents,newEvents,events,count:records.length,before,after};
  }finally{window.removeEventListener('historical-evidence-changed',listener);}
 },comparisonBackup);
 assert.equal(notification.duplicateEvents,0);
 assert.equal(notification.newEvents,1);
 assert.equal(notification.events,1);
 assert.match(notification.before,/Win 1\/1/);
 assert.match(notification.after,/Win 2\/2/);
 assert.match(notification.after,/300\.0%/);
 assert.equal(notification.count,comparisonBackup.records.length+1);
 await dashboard.evaluate(async backup=>{
  const r=backup.records[0].snapshot.races[0];
  await window.qaSetHistoricalFixture({race:{...r.race,date:'2099-01-01',distance_furlongs:6},field:r.field,models:r.models.filter(m=>m.id==='brisResearch').map(m=>({...m,label:'Brisnet RR'}))});
 },comparisonBackup);
 await dashboard.waitForFunction(()=>document.querySelector('#raceDayDashboard .history-period')?.textContent.includes('Win 2/2'));
 await dashboard.evaluate(async backup=>{
  const extra=structuredClone(backup),card=extra.records[0],date='2025-01-03';
  card.snapshot.date=date;
  for(const race of card.snapshot.races)race.race.date=date;
  for(const official of Object.values(card.officials))official.date=date;
  await (await import('/historical-evidence-storage.js')).importEvidenceData(extra);
 },comparisonBackup);
 await dashboard.waitForFunction(()=>document.querySelector('#raceDayDashboard .history-period')?.textContent.includes('Win 3/3'));
 console.log('PASS: open Race Day dashboard automatically redraws after evidence import');
 const pendingCompletion=await dashboard.evaluate(async backup=>{
  const storage=await import('/historical-evidence-storage.js');
  const {settleEvidence}=await import('/historical-archive-evidence.js');
  const complete=structuredClone(backup),card=complete.records[0],date='2025-01-04';
  card.snapshot.date=date;
  for(const race of card.snapshot.races)race.race.date=date;
  for(const official of Object.values(card.officials))official.date=date;
  const pending=structuredClone(complete);pending.records[0].officials={};
  const count=async()=>settleEvidence(await storage.readEvidence()).rows.filter(r=>r.included&&r.model==='brisResearch').length;
  const before=await count();
  await storage.importEvidenceData(pending);
  const withoutResults=await count();
  await storage.importEvidenceData(complete);
  const withResults=await count();
  await storage.importEvidenceData(pending);
  await storage.importEvidenceData(complete);
  return {before,withoutResults,withResults,reimported:await count()};
 },comparisonBackup);
 assert.deepEqual(pendingCompletion,{before:3,withoutResults:3,withResults:4,reimported:4});
 console.log('PASS: pending PP evidence later reconciles without duplicate settlement');
 const beforeConflictFixture=await dashboard.evaluate(async()=> (await import('/historical-evidence-storage.js')).downloadEvidenceData());
 const conflictRecovery=await dashboard.evaluate(async backup=>{
  const storage=await import('/historical-evidence-storage.js');
  const {mergeEvidence,settleEvidence}=await import('/historical-archive-evidence.js');
  const original=structuredClone(backup.records[0]);
  const changed=structuredClone(original);
  changed.officials[1].win2+=2;
  const before=mergeEvidence([original],[]);
  const duplicate=mergeEvidence([original],[structuredClone(original)]);
  const conflict=mergeEvidence([original],[changed]);
  const settled=settleEvidence(conflict.records);
  const timeA=structuredClone(original),timeB=structuredClone(original);
  timeA.officials[1].actualPostTime={verified:true,utc:'2025-01-01T18:00:00Z'};
  timeB.officials[1].actualPostTime={verified:true,utc:'2025-01-01T18:01:00Z'};
  const timing=mergeEvidence([timeA],[timeB]);
  const clean=await storage.downloadEvidenceData();
  {
   await storage.importEvidenceData({schema:clean.schema,records:conflict.records,pendingCharts:[]});
   const saved=await storage.downloadEvidenceData();
   const restored=mergeEvidence([],JSON.parse(JSON.stringify(saved)).records);
   return {duplicate:duplicate.records.length===before.records.length,official:conflict.conflicts.some(c=>c.type==='OFFICIAL_RESULT'),timing:timing.conflicts.some(c=>c.type==='ACTUAL_POST_TIME'),quarantined:settled.quarantinedRaces,rows:settled.rows.length,retained:restored.conflicts.some(c=>c.type==='OFFICIAL_RESULT')};
  }
 },comparisonBackup);
 assert.deepEqual(conflictRecovery,{duplicate:true,official:true,timing:true,quarantined:1,rows:0,retained:true});
 await resetFixture(dashboard,beforeConflictFixture);
 console.log('PASS: conflicting official evidence and verified times detected; disputed race excluded; conflict survives backup');

 const restoration=await dashboard.evaluate(async()=>{
  const storage=await import('/historical-evidence-storage.js');
  const {settleEvidence,restoreEvidence}=await import('/historical-archive-evidence.js');
  const backup=await storage.downloadEvidenceData();
  const records=restoreEvidence([],JSON.parse(JSON.stringify(backup)));
  const list=Array.isArray(records)?records:records.records;
  const signature=rows=>JSON.stringify(rows.filter(r=>r.included).map(r=>JSON.stringify([r.track,r.date,r.race,r.model,r.modelVersion,r.stake,r.returned])).sort());
  const forward=settleEvidence(list),reverse=settleEvidence([...list].reverse());
  return {same:signature(forward.rows)===signature(reverse.rows),count:forward.rows.filter(r=>r.included&&r.model==='brisResearch').length,records:list.length,original:backup.records.length};
 });
 assert.equal(restoration.same,true);
 assert.equal(restoration.count,4);
 assert.equal(restoration.records,restoration.original);
 console.log('PASS: evidence backup round trip and reverse-order settlement');
 const chartRecovery=await dashboard.evaluate(async()=>{
  const storage=await import('/historical-evidence-storage.js');
  const chart={file:'chart-first.pdf',sha256:'d'.repeat(64),parsed:{identities:[{track:'Chart First Test',date:'2025-02-01',race:1}],races:[],pending:[]}};
  await storage.appendPendingCharts([chart]);
  await storage.appendPendingCharts([chart]);
  const saved=await storage.downloadEvidenceData();
  return {chart,count:(await storage.readPendingCharts()).filter(c=>c.sha256===chart.sha256).length,backup:saved.pendingCharts};
 });
 assert.equal(chartRecovery.count,1);
 assert.ok(chartRecovery.backup.some(c=>c.sha256===chartRecovery.chart.sha256));
 await dashboard.reload();
 const retainedCharts=await dashboard.evaluate(async()=> (await import('/historical-evidence-storage.js')).readPendingCharts());
 assert.ok(retainedCharts.some(c=>c.sha256===chartRecovery.chart.sha256));
 console.log('PASS: chart-first evidence persists across duplicate upload, backup and reload');
 const chartBackup=await dashboard.evaluate(async()=> (await import('/historical-evidence-storage.js')).downloadEvidenceData());
 await dashboard.locator('[data-recover]').evaluate(button=>button.click());
 await dashboard.waitForFunction(()=>document.querySelector('[data-status]')?.textContent.includes('0 cards reconciled from retained PPs'));
 assert.match(await dashboard.locator('div[data-report]').textContent(),/awaiting matching PP/);
 assert.equal(await dashboard.locator('[data-append]').isDisabled(),true);
 assert.match(await dashboard.locator('.historical-batch-actions [data-run]').textContent(),/Process selected files/);
 assert.match(await dashboard.locator('[data-append]').textContent(),/Save batch to database/);
 assert.ok(await dashboard.locator('div[data-report] details summary').count()>0);
 console.log('PASS: empty recovery disables save and presents collapsible diagnostics with clear action labels');
 assert.deepEqual(await dashboard.evaluate(async()=> (await import('/historical-evidence-storage.js')).downloadEvidenceData()),chartBackup);
 console.log('PASS: retained chart preview requires no file selection and leaves unmatched evidence unchanged');
 const attention=await dashboard.evaluate(async backup=>{
  const storage=await import('/historical-evidence-storage.js');
  const pending=structuredClone(backup.records[0]);
  pending.snapshot.date='2025-02-02';
  for(const race of pending.snapshot.races)race.race.date=pending.snapshot.date;
  pending.officials={};
  await storage.appendEvidence([pending]);
  const race=pending.snapshot.races[0].race;
  const chartTrack=pending.snapshot.track.slice(0,1)+' ? '+pending.snapshot.track.slice(1);
  const partialRace=Math.max(...pending.snapshot.races.map(r=>Number(r.race.number)))+1;
  await storage.appendPendingCharts([{file:'parser-issue.pdf',sha256:'e'.repeat(64),parsed:{identities:[{track:chartTrack,date:pending.snapshot.date,race:Number(race.number)},{track:chartTrack,date:pending.snapshot.date,race:partialRace}],races:[],pending:[{race:Number(race.number),reason:'Fixture parser issue'},{race:partialRace,reason:'Fixture partial parser issue'}]}}]);
  return pending.snapshot.date;
 },comparisonBackup);
 await dashboard.reload();
 await dashboard.waitForFunction(()=>document.querySelector('[data-coverage]')?.textContent.includes('Fixture parser issue'));
 const attentionText=await dashboard.locator('[data-coverage]').textContent();
 assert.ok(attentionText.includes(attention));
 assert.match(attentionText,/Retained chart; Fixture parser issue/);
 assert.match(attentionText,/Awaiting PPs/);
 assert.match(attentionText,/Partial cards needing review \(1 race days\)/);
 assert.match(attentionText,/Fixture partial parser issue; no race snapshot — review before requesting PP/);
 const trackKey=await dashboard.evaluate(async t=>(await import('/historical-track-identity.js')).trackKey(t),comparisonBackup.records[0].snapshot.track);
 const trackValues=await dashboard.locator('[data-coverage-track] option').evaluateAll(options=>options.map(o=>o.value));
 assert.equal(trackValues.filter(value=>value===trackKey).length,1);
 assert.equal(new Set(trackValues).size,trackValues.length);
 await dashboard.locator('[data-tab="historical"]').click();
 await dashboard.locator('[data-coverage-track]').selectOption(trackKey);
 assert.match(await dashboard.locator('[data-coverage]').textContent(),/Fixture partial parser issue/);
 assert.doesNotMatch(await dashboard.locator('[data-coverage]').textContent(),/Chart First Test/);
 await dashboard.locator('[data-coverage-track]').selectOption('');
 const csvEvent=dashboard.waitForEvent('download');
 await dashboard.locator('[data-coverage] button').evaluate(button=>{if(button.disabled)throw Error('Checklist unexpectedly empty');button.click();});
 const csvDownload=await csvEvent;
 const csv=await readFile(await csvDownload.path(),'utf8');
 assert.match(csv,/"Track","Date","Race","Action","Retained chart files"/);
 assert.match(csv,/Fixture parser issue/);
 assert.match(csv,/parser-issue\.pdf/);
 assert.match(csv,/Fixture partial parser issue; no race snapshot — review before requesting PP/);
 assert.match(csv,/Locate matching PP PDF/);
 console.log('PASS: missing-files CSV includes parser failures and missing PP actions');

 await assertDestructiveRestoreRejected(dashboard,chartBackup);
 await resetFixture(dashboard,chartBackup);
 console.log('PASS: inventory distinguishes retained parser failures and chart-only dates');
 const cleanChartContext=await browser.newContext();
 try{
  const cleanChartPage=await cleanChartContext.newPage();
  await cleanChartPage.goto(base+'historical-comparison.html');
  const restoredCharts=await cleanChartPage.evaluate(async backup=>{
   const storage=await import('/historical-evidence-storage.js');
   await storage.importEvidenceData(backup);
   await storage.importEvidenceData(backup);
   return {charts:await storage.readPendingCharts(),records:await storage.readEvidence()};
  },chartBackup);
  assert.deepEqual(restoredCharts.charts,chartBackup.pendingCharts);
  assert.equal(restoredCharts.records.length,chartBackup.records.length);
 }finally{await cleanChartContext.close();}
 console.log('PASS: unmatched chart evidence restored into clean browser storage without duplicates');
 const guarded=await dashboard.evaluate(async()=>{
  const storage=await import('/historical-evidence-storage.js');
  const before=await storage.downloadEvidenceData();
  const source=before.records.find(c=>Object.values(c.officials||{}).some(o=>o.verified&&Number(o.win2)>0));
  if(!source)throw Error('Missing verified fixture');
  const conflicting=structuredClone(source);
  const official=Object.values(conflicting.officials).find(o=>o.verified&&Number(o.win2)>0);
  official.win2=Number(official.win2)+2;
  let rejected=false;
  try{await storage.appendEvidence([conflicting],{rejectNewConflicts:true});}catch(e){rejected=/new conflict/.test(e.message);}
  const after=await storage.downloadEvidenceData();
  const repeat=await storage.appendEvidence([source],{rejectNewConflicts:true});
  return {rejected,unchanged:JSON.stringify(before)===JSON.stringify(after),duplicate:repeat.records.length===before.records.length,previousCount:repeat.previousRecordCount===before.records.length};
 });
 assert.deepEqual(guarded,{rejected:true,unchanged:true,duplicate:true,previousCount:true});
 console.log('PASS: guarded recovery rejects conflicting payouts atomically and deduplicates identical evidence');
 const savePanel=dashboard.locator('.historical-batch-actions');
 const batchFixture={schema:'nyra-historical-batch-v1',strategyId:'WIN_EXACTA',cards:[chartBackup.records[0]],importIssues:[]};
 await savePanel.locator('[data-open]').setInputFiles({name:'batch.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(batchFixture))});
 await dashboard.waitForFunction(()=>document.querySelector('.historical-batch-actions [data-status]').textContent.includes('Batch reopened and recalculated'));
 // The report calculates the six current wagers together; legacy batch files still open.
 assert.equal(await savePanel.locator('[data-strategy]').count(),0);
 const summaryTable=savePanel.locator('[data-report] table').first();
 assert.deepEqual(await summaryTable.locator('th').allTextContents(),['Model','Races','Winners','Win %','Win ($2) ROI','1→2 hits','Exacta 1→2 ($2) ROI','1→2,3 hits','Exacta 1→2,3 ($4) ROI','1→2,3,4 hits','Exacta 1→2,3,4 ($6) ROI','Win + 1→2 ($4) ROI','Win + 1→2,3 ($6) ROI','Median exacta ($2)']);
 assert.deepEqual(await summaryTable.locator('tr td:first-child').allTextContents(),['M/L','Prime Power','CA-2','Combined (Research)','Combined (Validation Needed)','Brisnet RR','Brisnet Contender','Tapeta Native','DRF V4.4c']);
 assert.equal(await savePanel.locator('[data-append]').isDisabled(),false);
 await savePanel.locator('[data-append]').evaluate(button=>button.click());
 await dashboard.waitForFunction(()=>document.querySelector('.historical-batch-actions [data-status]').textContent.includes('Batch saved successfully'));
 assert.match(await savePanel.locator('[data-status]').textContent(),/No new evidence records/);
 console.log('PASS: reopened duplicate batch displays explicit successful save and zero additions');
 const failureFixture=structuredClone(batchFixture);
 const verifiedSource=await dashboard.evaluate(async()=> (await (await import('/historical-evidence-storage.js')).downloadEvidenceData()).records.find(c=>Object.values(c.officials||{}).some(o=>o.verified&&Number(o.win2)>0)));
 const badSource=structuredClone(verifiedSource);
 const badOfficial=Object.values(badSource.officials).find(o=>o.verified&&Number(o.win2)>0);
 badOfficial.win2=Number(badOfficial.win2)+2;
 failureFixture.cards=[badSource];
 const beforeFailedSave=await dashboard.evaluate(async()=> (await import('/historical-evidence-storage.js')).downloadEvidenceData());
 await savePanel.locator('[data-open]').setInputFiles({name:'conflict.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(failureFixture))});
 await dashboard.waitForFunction(()=>document.querySelector('.historical-batch-actions [data-status]').textContent.includes('Batch reopened and recalculated'));
 await savePanel.locator('[data-append]').evaluate(button=>button.click());
 await dashboard.waitForFunction(()=>document.querySelector('.historical-batch-actions [data-status]').textContent.includes('Database save could not be confirmed'));
 assert.deepEqual(await dashboard.evaluate(async()=> (await import('/historical-evidence-storage.js')).downloadEvidenceData()),beforeFailedSave);
 console.log('PASS: rejected conflicting batch displays save failure and preserves archive');
 await savePanel.locator('[data-open]').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{broken')});
 await dashboard.waitForFunction(()=>document.querySelector('.historical-batch-actions [data-status]').textContent.includes('Batch could not be reopened'));
 assert.equal(await savePanel.locator('[data-append]').isDisabled(),true);
 assert.equal(await savePanel.locator('[data-save]').isDisabled(),true);
 assert.equal(await savePanel.locator('[data-report]').textContent(),'');
 assert.deepEqual(await dashboard.evaluate(async()=> (await import('/historical-evidence-storage.js')).downloadEvidenceData()),beforeFailedSave);
 const fresh=structuredClone(batchFixture);
 const freshCard=fresh.cards[0],freshDate='2024-11-17';
 freshCard.snapshot.date=freshDate;
 for(const race of freshCard.snapshot.races)race.race.date=freshDate;
 for(const official of Object.values(freshCard.officials||{}))official.date=freshDate;
 await savePanel.locator('[data-open]').setInputFiles({name:'fresh.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fresh))});
 await dashboard.waitForFunction(()=>document.querySelector('.historical-batch-actions [data-status]').textContent.includes('Batch reopened and recalculated'));
 await savePanel.locator('[data-append]').evaluate(button=>button.click());
 await dashboard.waitForFunction(()=>document.querySelector('.historical-batch-actions [data-status]').textContent.includes('Batch saved successfully'));
 assert.match(await savePanel.locator('[data-status]').textContent(),/\(1 added\)/);
 const afterRetry=await dashboard.evaluate(async()=> (await import('/historical-evidence-storage.js')).downloadEvidenceData());
 assert.equal(afterRetry.records.length,beforeFailedSave.records.length+1);
 await assertDestructiveRestoreRejected(dashboard,beforeFailedSave);
 await resetFixture(dashboard,beforeFailedSave);
 console.log('PASS: invalid reopen clears stale batch; subsequent valid batch saves exactly one new record');



 const interned=await dashboard.evaluate(async()=>{
  const {internPendingInputs}=await import('/historical-evidence-storage.js');
  const a={card:{source_sha256:'same',horses:[{name:'A'}]}};
  const b=structuredClone(a),c=structuredClone(a);c.card.horses[0].name='B';
  const original=[{pendingInputs:[a]},{pendingInputs:[b,c]},{officials:{}}];
  const packed=structuredClone(internPendingInputs(original));
  return {equal:JSON.stringify(original)===JSON.stringify(packed),shared:packed[0].pendingInputs[0]===packed[1].pendingInputs[0],distinct:packed[0].pendingInputs[0]!==packed[1].pendingInputs[1]};
 });
 assert.deepEqual(interned,{equal:true,shared:true,distinct:true});
 console.log('PASS: retained PP interning preserves content and shares only identical inputs');
 const compact=await dashboard.evaluate(async()=>{
  const storage=await import('/historical-evidence-storage.js');
  const before=await storage.downloadEvidenceData();
  const packed=storage.compactEvidenceBackup(before);
  const expanded=storage.expandEvidenceBackup(JSON.parse(JSON.stringify(packed)));
  const canon=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  const equal=canon(before)===canon(expanded);
  const malformed=structuredClone(packed);
  malformed.records[0].pendingInputRefs=[malformed.ppInputs.length];
  let rejected=false;
  try{await storage.importEvidenceData(malformed);}catch(e){rejected=/Invalid compact PP reference/.test(e.message);}
  const unchanged=canon(before)===canon(await storage.downloadEvidenceData());
  await storage.importEvidenceData(packed);
  const merged=canon(before)===canon(await storage.downloadEvidenceData());
  const input={card:{source_sha256:'same',payload:'x'.repeat(1000)}};
  const sample={schema:before.schema,records:[{pendingInputs:[input]},{pendingInputs:[structuredClone(input)]}],pendingCharts:[]};
  const small=storage.compactEvidenceBackup(sample);
  return {equal,rejected,unchanged,merged,smaller:JSON.stringify(small).length<JSON.stringify(sample).length,roundtrip:canon(sample)===canon(storage.expandEvidenceBackup(small))};
 });
 assert.deepEqual(compact,{equal:true,rejected:true,unchanged:true,merged:true,smaller:true,roundtrip:true});
 console.log('PASS: compact backup roundtrip, merge, invalid reference rejection and lossless size reduction');
 const compactRestoreContext=await browser.newContext();
 try{
  const page=await compactRestoreContext.newPage();
  await page.goto(base+'historical-comparison.html');
  const restored=await page.evaluate(async backup=>{
   const storage=await import('/historical-evidence-storage.js');
   const packed=storage.compactEvidenceBackup(backup);
   await storage.importEvidenceData(packed,{replace:true});
   const actual=await storage.downloadEvidenceData();
   const canon=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
   return canon(actual)===canon(backup);
  },chartBackup);
  assert.equal(restored,true);
 }finally{await compactRestoreContext.close();}
 console.log('PASS: compact complete restore in isolated browser preserves all evidence and charts');
 const atomic=await dashboard.evaluate(async backup=>{
  const storage=await import('/historical-evidence-storage.js');
  const before=await storage.downloadEvidenceData();
  const extra=structuredClone(backup),card=extra.records[0],date='2025-01-09';
  card.snapshot.date=date;
  for(const race of card.snapshot.races)race.race.date=date;
  for(const official of Object.values(card.officials))official.date=date;
  let events=0,rejected=false,attempted=false,evidenceWrite=false,errorMessage='';
  const listener=()=>events++;
  window.addEventListener('historical-evidence-changed',listener);
  const put=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(value,key){
   if(key==='records')evidenceWrite=true;
   if(key==='pendingCharts'){attempted=true;throw Error('Injected chart write failure');}
   return put.call(this,value,key);
  };
  try{await storage.importEvidenceData(extra);}catch(e){rejected=true;errorMessage=String(e?.message||e);}
  finally{IDBObjectStore.prototype.put=put;window.removeEventListener('historical-evidence-changed',listener);}
  return {rejected,attempted,evidenceWrite,errorMessage,events,unchanged:JSON.stringify(before)===JSON.stringify(await storage.downloadEvidenceData())};
 },comparisonBackup);
 assert.deepEqual(atomic,{rejected:true,attempted:true,evidenceWrite:true,errorMessage:'Injected chart write failure',events:0,unchanged:true});
 console.log('PASS: failed chart write rolls back evidence restore and emits no update');

 await assertDestructiveRestoreRejected(dashboard,comparisonBackup);
 const replacement=await dashboard.evaluate(async()=>{
  const storage=await import('/historical-evidence-storage.js');
  const before=await storage.downloadEvidenceData(),backup=structuredClone(before);
  let rejected=false,events=0;
  const listener=()=>events++;
  window.addEventListener('historical-evidence-changed',listener);
  const put=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(value,key){
   if(key==='pendingCharts')throw Error('Injected replacement failure');
   return put.call(this,value,key);
  };
  try{await storage.importEvidenceData(backup,{replace:true});}catch(e){rejected=true;}
  finally{IDBObjectStore.prototype.put=put;}
  const unchanged=JSON.stringify(before)===JSON.stringify(await storage.downloadEvidenceData());
  const failedEvents=events;
  const result=await storage.importEvidenceData(backup,{replace:true});
  const saved=await storage.downloadEvidenceData();
  const prior=await new Promise((resolve,reject)=>{
   const q=indexedDB.open('nyra-historical-evidence-v1',1);
   q.onerror=()=>reject(q.error);
   q.onsuccess=()=>{const db=q.result,tx=db.transaction('evidence'),get=tx.objectStore('evidence').get('preReplacementBackup');get.onsuccess=()=>resolve(get.result);get.onerror=()=>reject(get.error);tx.oncomplete=()=>db.close();};
  });
  window.removeEventListener('historical-evidence-changed',listener);
  return {rejected,unchanged,failedEvents,events,records:saved.records,charts:saved.pendingCharts,priorMatches:JSON.stringify(prior)===JSON.stringify(before),preserved:JSON.stringify(saved)===JSON.stringify(before),conflicts:result.conflicts.length};
 });
 assert.equal(replacement.rejected,true);
 assert.equal(replacement.unchanged,true);
 assert.equal(replacement.failedEvents,0);
 assert.equal(replacement.events,1);
 assert.equal(replacement.priorMatches,true);
 assert.equal(replacement.conflicts,0);
 assert.equal(replacement.preserved,true);
 console.log('PASS: replacement rejects destructive restore, preserves all evidence and prior backup, and rolls back on failure');
 await resetFixture(dashboard,comparisonBackup);
 const persistence=await dashboard.evaluate(async backup=>{
  const storage=await import('/historical-evidence-storage.js');
  const archive=await import('/historical-archive.js');
  const stale=structuredClone(backup.records[0]),date='2025-01-08';
  stale.snapshot.date=date;
  for(const race of stale.snapshot.races)race.race.date=date;
  for(const official of Object.values(stale.officials))official.date=date;
  await archive.appendArchive([stale]);
  const migrated=await storage.migrateLegacyEvidence();
  return {records:migrated.records,legacyRetained:(await archive.readArchive()).some(c=>c.snapshot.date===date)};
 },comparisonBackup);
 assert.deepEqual(persistence.records,comparisonBackup.records);
 assert.equal(persistence.legacyRetained,true);
 await dashboard.reload();
 const persisted=await dashboard.evaluate(async()=> (await import('/historical-evidence-storage.js')).migrateLegacyEvidence());
 assert.deepEqual(persisted.records,comparisonBackup.records);
 assert.equal(persisted.conflicts.length,0);
 console.log('PASS: complete restore suppresses legacy remerge across reload without deleting legacy evidence');
 const inventory=dashboard.locator('[data-archive-status]');
 await dashboard.waitForFunction(n=>document.querySelector('[data-archive-status]')?.textContent.startsWith(n+' evidence records'),comparisonBackup.records.length);
 const updatedCount=await dashboard.evaluate(async backup=>{
  const storage=await import('/historical-evidence-storage.js');
  const extra=structuredClone(backup.records[0]),date='2025-01-09';
  extra.snapshot.date=date;
  for(const race of extra.snapshot.races)race.race.date=date;
  for(const official of Object.values(extra.officials))official.date=date;
  return (await storage.appendEvidence([extra])).records.length;
 },comparisonBackup);
 assert.equal(updatedCount,comparisonBackup.records.length+1);
 await dashboard.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await dashboard.waitForFunction(n=>document.querySelector('[data-archive-status]')?.textContent.startsWith(n+' evidence records'),updatedCount);
 await assertDestructiveRestoreRejected(dashboard,comparisonBackup);
 await resetFixture(dashboard,comparisonBackup);
 await dashboard.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
 await dashboard.waitForFunction(n=>document.querySelector('[data-archive-status]')?.textContent.startsWith(n+' evidence records'),comparisonBackup.records.length);
 console.log('PASS: Historical Results inventory follows append and replacement without reload');
 await dashboard.close();
 console.log('PASS: Race Day historical period controls render');

 const raceDayStats=await page.evaluate(async()=>{
  const storage=await import('/historical-evidence-storage.js');
  const {archivePerformance,sprintRoute}=await import('/historical-archive.js');
  if(JSON.stringify([5,6,6.5,7,7.5,8,8.5,9,null].map(sprintRoute))!==JSON.stringify(['sprint','sprint','sprint','sprint','sprint','route','route','route',null]))throw Error('Sprint/route boundary regression');
  const {records}=await storage.migrateLegacyEvidence();
  const r=records[0].snapshot.races[0].race;
  const options={track:r.track,model:'brisResearch',version:'test-v1',surface:r.surface,distance:6};
  const first=archivePerformance(records,options);
  const extended=archivePerformance(records,{...options,distance:7});
  if(JSON.stringify(first.matched)!==JSON.stringify(extended.matched))throw Error('Sprint pooling regression');
  await storage.appendEvidence(records);
  const again=archivePerformance(await storage.readEvidence(),options);
  return {first,again};
 });
 assert.equal(raceDayStats.first.all.win.races,1);
 assert.equal(raceDayStats.first.all.win.roi,300);
 assert.equal(raceDayStats.first.all.exacta.races,1);
 assert.deepEqual(raceDayStats.first,raceDayStats.again);
 console.log('PASS: Race Day evidence statistics and duplicate import invariance');

 assert.deepEqual(await page.locator('#results tr').filter({has:page.getByRole('rowheader',{name:'ROI',exact:true})}).locator('td').allTextContents(),expected);
 await page.locator('#mode').selectOption('ALL');await page.locator('#strategy').selectOption('WIN_PLACE');await page.locator('#compare').click();
 assert.match(await page.locator('#coverage').innerText(),/matching races/);
 await page.locator('#from').fill('2099-01-01');await page.locator('#compare').click();
 assert.match(await page.locator('#coverage').innerText(),/^0 matching races/);
 assert.deepEqual(await page.evaluate(async()=> (await import('/historical-evidence-storage.js')).downloadEvidenceData()),comparisonBackup);
 await page.goto(base+'historical-roi-simulator.html');
 await page.waitForFunction(()=>document.querySelector('#results').rows.length>1);
 const metric=async name=>page.locator('#results tr').filter({has:page.getByRole('rowheader',{name,exact:true})}).locator('td').allTextContents();
 assert.deepEqual(await metric('ROI'),['300.00%','300.00%']);
 assert.deepEqual(await metric('Stake'),['$2.00','$2.00']);
 assert.equal(await page.locator('#preset').inputValue(),'winOnly');
 // Explicitly select the legacy custom box for the separate scaling regression.
 await page.locator('#strategy').selectOption('box');
 for(const amount of [1,2,5]){
  for(const id of ['win','place','exacta'])await page.locator('#'+id).fill(String(amount));
  await page.locator('#compare').click();
  assert.deepEqual(await metric('Stake'),Array(2).fill(String.fromCharCode(36)+(4*amount).toFixed(2)));
  assert.deepEqual(await metric('ROI'),['350.00%','350.00%']);
 }
 assert.deepEqual(await metric('Normalized return'),Array(2).fill(String.fromCharCode(36)+'450.00'));
 await page.locator('summary').filter({hasText:'Saved strategies (this browser)'}).click();
 await page.locator('#saveName').fill('Test strategy');await page.locator('#saveStrategy').click();
 await page.locator('#strategy').selectOption('none');await page.locator('#compare').click();
 assert.deepEqual(await metric('Stake'),Array(2).fill(String.fromCharCode(36)+'10.00'));
 await page.locator('#restoreStrategy').click();assert.equal(await page.locator('#strategy').inputValue(),'box');
 await page.locator('#win').fill('-1');await page.locator('#compare').click();
 assert.match(await page.locator('#coverage').innerText(),/valid nonnegative/);
 await page.locator('summary').filter({hasText:'Advanced date filters'}).click();
 await page.locator('#win').fill('2');await page.locator('#from').fill('2099-01-01');await page.locator('#compare').click();
 assert.match(await page.locator('#coverage').innerText(),/^0 matching races/);
 assert.deepEqual(await page.evaluate(async()=> (await import('/historical-evidence-storage.js')).downloadEvidenceData()),comparisonBackup);
 console.log('PASS: simulator scaling, saved strategies, normalized returns and archive immutability');
 assert.deepEqual(errors,[]);await comparison.close();
 console.log('PASS: comparison controls, ROI display, empty filter and archive immutability at tablet viewport');
 const realistic=await q.evaluate(async()=>{
 const m=await import('/historical-evidence-storage.js');
 const cards=Array.from({length:250},(_,i)=>{
 const date=new Date(Date.UTC(2021,0,1+i)).toISOString().slice(0,10);
 const field=Array.from({length:12},(_,j)=>({n:String(j+1),name:'Horse '+(j+1)}));
 const races=Array.from({length:9},(_,j)=>({race:{track:'Capacity Test',date,number:j+1,surface:'Dirt',distance:'6F'},field,models:['brisResearch','brisContender','drfV44c','primePower','morningLine'].map(id=>({id,model_id:'test-v1',available:true,decision:'RATEABLE',rankings:field.map((h,k)=>({...h,rank:k+1,score:100-k}))}))}));
 return {snapshot:{schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',track:'Capacity Test',date,capturedAt:date+'T23:00:00Z',races},officials:{}};
 });
 const start=performance.now();const added=await m.appendEvidence(cards);const appendMs=performance.now()-start;const repeatStart=performance.now();const repeat=await m.appendEvidence(cards);const duplicateMs=performance.now()-repeatStart;const b=await m.downloadEvidenceData();return {count:b.records.length,previous:added.previousRecordCount,duplicateCount:repeat.records.length,appendMs,duplicateMs,bytes:new TextEncoder().encode(JSON.stringify(b)).length};
 });
 assert.equal(realistic.count,251);assert.equal(realistic.previous,1);assert.equal(realistic.duplicateCount,251);await q.reload();await q.waitForFunction(()=>document.querySelector('#inventory').children.length>0);
 const count=await q.evaluate(async()=> (await (await import('/historical-evidence-storage.js')).readEvidence()).length);assert.equal(count,251);
 console.log('PASS: realistic full-field browser storage',realistic);
 console.log('PASS: migration, reload, actual download, clean restore, duplicate import, malformed import, restored record equality');
}finally{await browser.close();}

