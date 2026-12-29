async function openPrep(page,recorder=false){await page.locator('[data-tab="public"]').click();if(recorder&&await page.locator('#structuredRecorder').isVisible()===false)await page.getByText('Advanced: verified race recorder',{exact:true}).click();}
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {parseEquibaseFeed} from '../equibase-feed.js';

// Automated Chromium checks only. The iPad profile emulates viewport/touch;
// it is NOT a real iPad Chrome or WebKit acceptance test.
const qaUrl=new URL(process.env.QA_URL||'http://127.0.0.1:8765/');qaUrl.searchParams.set('qa','1');const root=qaUrl.href;
const out='browser-qa-artifacts';mkdirSync(out,{recursive:true});
const profiles=[
 {name:'desktop-chromium',viewport:{width:1365,height:850},isMobile:false,hasTouch:false},
 {name:'ipad-chromium-emulation',viewport:{width:820,height:1180},deviceScaleFactor:2,isMobile:true,hasTouch:true}
];
const browser=await chromium.launch({headless:true,channel:'chromium'});
const results=[];let failures=0;
for(const profile of profiles){
 const context=await browser.newContext({viewport:profile.viewport,deviceScaleFactor:profile.deviceScaleFactor||1,isMobile:profile.isMobile,hasTouch:profile.hasTouch,acceptDownloads:true});
 await context.addInitScript(()=>{
  window.qaReadActive=async()=>{const m=await import(new URL('./dual-pp-cards.js',location.href));const session=await m.readProviderSession(),cards=await m.readProviderCards();return cards[session?.selectedProvider]||null;};
  window.qaSetActive=async card=>{if(!card)return;const m=await import(new URL('./dual-pp-cards.js',location.href));const session=await m.readProviderSession();await m.writeProviderSession(card,session?.state||{});};
 });
 const page=await context.newPage();const errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 const check=async(name,fn)=>{
  try{await fn();results.push({profile:profile.name,check,status:'PASS'});console.log('PASS',profile.name,name)}
  catch(e){failures++;results.push({profile:profile.name,check:name,status:'FAIL',message:String(e)});console.error('FAIL',profile.name,name,String(e));try{await page.screenshot({path:`${out}/${profile.name}-${name.replace(/[^a-z0-9]/gi,'-')}.png`,fullPage:true})}catch{}}
 };
 await check('D01-load-and-initialize',async()=>{
  const r=await page.goto(root,{waitUntil:'domcontentloaded',timeout:30000});assert.equal(r?.status(),200);
  await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
  await page.locator('#raceTitle').waitFor();
  assert.equal(errors.length,0,'Uncaught page errors: '+errors.join(' | '));
 });
 await check('D01-address-autolinks-disabled-with-real-links-preserved',async()=>{
  // Chromium verifies the page's opt-out and CSS fallback; iPadOS detection itself requires device acceptance.
  const detection=await page.locator('meta[name="format-detection"]').getAttribute('content');
  assert.match(detection,/address=no/);
  const states=await page.evaluate(()=>{
   const fixture=document.createElement('div');
   fixture.style.color='rgb(241, 245, 251)';
   fixture.innerHTML='<a x-apple-data-detectors="true" href="x-apple-data-detectors://1/0" style="color: blue; text-decoration: underline">#9 Maricamp Road</a><a x-apple-data-detectors-type="address" href="https://maps.apple.com/">#2 Example Street</a><a href="x-apple-data-detectors://2/0">#3 Example Avenue</a><a href="#raceContext">Normal app link</a>';
   document.body.append(fixture);
   try{return [...fixture.querySelectorAll('a')].map(el=>({text:el.textContent,pointer:getComputedStyle(el).pointerEvents,decoration:getComputedStyle(el).textDecorationLine,color:getComputedStyle(el).color}));}
   finally{fixture.remove();}
  });
  assert.deepEqual(states.slice(0,3).map(s=>s.pointer),['none','none','none']);
  assert.deepEqual(states.slice(0,3).map(s=>s.decoration),['none','none','none']);
  assert.equal(states[0].text,'#9 Maricamp Road');assert.equal(states[0].color,'rgb(241, 245, 251)');
  assert.equal(states[3].pointer,'auto','Intentional site links remain usable');
 });
 await check('D01a-shared-race-header-across-tabs',async()=>{
  for(const tab of ['raceday','pace','connections','public']){
   await page.locator(`[data-tab="${tab}"]`).click();
   assert.equal(await page.locator('#raceContext').isVisible(),true);
   assert.equal(await page.locator('#raceContext #raceConditions').count(),1);
   await page.evaluate(()=>window.scrollTo(0,900));
   const box=await page.locator('#raceContext').boundingBox(),header=await page.locator('body>header').boundingBox();
   assert.ok(box.y>=header.y+header.height-2,'Shared race header must not scroll behind app header');
   assert.ok(box.y+box.height<profile.viewport.height,'Header must leave room for content');
   const buttons=page.locator('#racebar button');
   if(await buttons.count()>1){
    await buttons.nth(1).click();assert.match(await page.locator('#raceTitle').textContent(),/Race 2/);
    assert.equal(await buttons.nth(1).getAttribute('class'),'racebtn active');
    assert.equal(await page.locator('#prepRaceSelect').inputValue(),'2');
    await buttons.first().click();
   }
   await page.screenshot({path:`${out}/${profile.name}-shared-header-${tab}.png`});
   await page.evaluate(()=>window.scrollTo(0,0));
  }
  await page.locator('[data-tab="knowledge"]').click();
  assert.equal(await page.locator('#raceContext').isVisible(),false);
  await page.locator('[data-tab="raceday"]').click();
  assert.equal(await page.locator('#raceContext').isVisible(),true);
 });
 await check('D01b-race-context-stays-visible-on-scroll',async()=>{
  const context=page.locator('#raceContext');
  const title=await page.locator('#raceTitle').textContent();
  await page.evaluate(()=>window.scrollTo(0,900));
  await page.waitForTimeout(100);
  const box=await context.boundingBox(),header=await page.locator('body>header').boundingBox();
  assert.ok(Math.abs(box.y-(header.y+header.height))<2,'Race context should stick immediately below app header');
  assert.ok(box.y+box.height<profile.viewport.height,'Sticky context must leave room for page content');
  assert.equal(await page.locator('#raceTitle').textContent(),title);
  assert.match(await page.locator('#raceCount').textContent(),/\d+ races on this card/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Race buttons must scroll inside context');
  const next=page.locator('#racebar button').nth(1);
  if(await next.count()){await next.click();assert.match(await page.locator('#raceTitle').textContent(),/Race 2/);}
  await page.screenshot({path:`${out}/${profile.name}-sticky-race-context.png`});
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.locator('#racebar button').first().click();
 });
 await check('D02-compact-comparison-and-hidden-panels',async()=>{
  for(const id of ['topContenders','finisherCandidates','contenderCandidates'])assert.equal(await page.locator('#'+id).count(),1);
  const detail=page.locator('details').filter({has:page.locator('.comparison-row')});assert.equal(await detail.getAttribute('open'),null);await detail.locator(':scope > summary').click();assert.equal(await page.locator('#contenderCandidates').isVisible(),false);
  const boxes=await Promise.all(['brisResearchCandidates','topMl'].map(id=>page.locator('#'+id).locator('..').boundingBox()));
  assert.ok(boxes.every(Boolean));assert.ok(boxes.every(b=>Math.abs(b.y-boxes[0].y)<2),'All individual model boxes share one row');assert.equal(await page.locator('#raceNotes').isVisible(),false);
  const sharedHeaders=await page.locator('#raceDayDashboard .dashboard-table').first().locator('thead th').allTextContents();assert.deepEqual(sharedHeaders.map(s=>s.replace(/\s+/g,'')),['Rank','Horse','PrimePower','CA-2','CombinedValidationNeeded','Brisnet-RR','BrisnetContender','M/Lrank']);
  assert.equal(await page.locator('#raceDayDashboard .dashboard-readiness > div').count(),6);
  assert.match(await page.locator('#raceDayDashboard .model-combined-summary').innerText(),/Matching Brisnet PP required/);
  const unranked=await page.locator('#raceDayDashboard .dashboard-table tbody tr').evaluateAll(rows=>rows.every(row=>[...row.querySelectorAll('td')].slice(0,6).every(cell=>cell.textContent.trim()==='—')));assert.equal(unranked,true,'Missing Brisnet source must leave the display rank and five Brisnet-dependent columns blank');
  assert.equal(await page.locator('#raceDayDashboard option[value=drfFinisher]').count(),0);
  for(const note of await page.locator('#raceday .model-evidence-note').all())assert.equal(await note.isVisible(),false,'Coverage and optional-gap boxes must not appear below models');
  assert.ok(boxes.every((b,i)=>i===0||boxes[i-1].x<b.x),'Panels match shared grid order across one scrollable row');
  assert.equal(await page.locator('#brisResearchCandidates').locator('..').locator('.kicker').textContent(),'Brisnet RR');
  assert.equal(await page.locator('#brisFinisherCandidates').count(),0);
  for(const id of ['brisContenderCandidates','tapetaModelCard','nativeModelCard'])assert.equal(await page.locator('#'+id).isVisible(),false,id+' must be hidden in compact view');
  for(const id of ['topJockeys','topTrainers','topPairings','topContenders','brisTopContenders','finisherCandidates'])assert.equal(await page.locator('#'+id).isVisible(),false,id+' must remain hidden');
  assert.equal(await page.getByText('Potentially overlooked angles',{exact:false}).isVisible(),false);
  assert.equal(await page.locator('[data-tab="pp"]').count(),0);assert.equal(await page.locator('#ppFile').count(),0);assert.equal(await page.locator('#manageSavedCards').count(),1);assert.equal(await page.locator('#uploadBrisnet').count(),1);assert.equal(await page.locator('#uploadDrf').count(),1);assert.equal(await page.locator('#raceDayUploadStatus').count(),1);assert.equal(await page.locator('#raceDayUploadStatus').getAttribute('aria-live'),'polite');
 });
 await check('D03-official-starter-input-controls',async()=>{
  for(const id of ['recorderStarterRoster','recorderStarterSource','recorderFreezeRace'])assert.equal(await page.locator('#'+id).count(),1);
  await openPrep(page,true); await page.locator('#recorderStarterRoster').fill('1 | QA Horse');
  await openPrep(page,true); await page.locator('#recorderStarterSource').fill('https://www.equibase.com/');
  assert.equal(await page.locator('#recorderStarterRoster').inputValue(),'1 | QA Horse');
  assert.equal(errors.length,0,'Starter evidence input caused page errors: '+errors.join(' | '));
  await openPrep(page,true); await page.locator('#recorderStarterRoster').fill('');
  await openPrep(page,true); await page.locator('#recorderStarterSource').fill('');
 });
 await check('D04-race-day-prep-layout',async()=>{
  assert.equal(await page.locator('[data-tab="public"]').innerText(),'Race Day Prep');
  await openPrep(page);
  for(const id of ['uploadBrisnet','uploadDrf','updateOddsScratches','printPicks','manualRaceSurface','freezeAllModels','ppSourceView']){
   assert.equal(await page.locator('#public #'+id).isVisible(),true);
   assert.equal(await page.locator('#raceday #'+id).count(),0);
  }
  assert.equal(await page.locator('#dashboardFreeze').count(),0);
  if(await page.locator('#structuredRecorder').isVisible())await page.getByText('Advanced: verified race recorder',{exact:true}).click();
  for(const id of ['exportBrisnetSourceAudit','recorderFreezeRace'])assert.equal(await page.locator('#'+id).isVisible(),false);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:`${out}/${profile.name}-race-day-prep.png`,fullPage:true});
  await page.locator('[data-tab="raceday"]').click();
 });
 await check('D05-notes-follow-race-and-reload',async()=>{
  await page.locator('[data-tab="raceday"]').click();
  const buttons=page.locator('#racebar button');
  assert.ok(await buttons.count()>0,'No race navigation');
  await buttons.nth(0).click();
  await page.locator('#raceNotes').evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},'QA smoke note race 1');
  if(await buttons.count()>1){
   await buttons.nth(1).click();
   assert.notEqual(await page.locator('#raceNotes').inputValue(),'QA smoke note race 1','Race 1 notes leaked to Race 2');
   await page.locator('#raceNotes').evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},'QA smoke note race 2');
   await buttons.nth(0).click();
   assert.equal(await page.locator('#raceNotes').inputValue(),'QA smoke note race 1');
  }
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
  await page.locator('#racebar button').first().click();
  assert.equal(await page.locator('#raceNotes').inputValue(),'QA smoke note race 1');
 });
 await check('D14-viewport-and-controls',async()=>{
  await page.locator('[data-tab="raceday"]').click();
  assert.equal(await page.locator('#raceTitle').isVisible(),true);
  for(const id of ['bets','researchFreeze','mix1Candidates','v44PaceCandidates','raceSelector','updateOddsSnapshot','manualOddsPanel'])assert.equal(await page.locator('#'+id).count(),0);
  await page.locator('[data-tab="pace"]').click();
  assert.equal(await page.locator('#hiddenWinnerComparison').isVisible(),true);
  assert.equal(await page.locator('#hiddenWinnerOverview, #paceMap, #paceSourceLabel').count(),0);
  assert.equal(await page.locator('#pace #transparentRatingRules, #pace #contenderRules').count(),0);
  await page.locator('[data-tab="knowledge"]').click();
  for(const id of ['transparentRatingRules','contenderRules','weights'])assert.equal(await page.locator('#knowledge #'+id).isVisible(),true);
  await page.locator('[data-tab="pace"]').click();

  assert.equal(errors.length,0,'Uncaught page errors: '+errors.join(' | '));
 });

 await check('D15-Brisnet-native-rankings-and-original-source-restore',async()=>{
  const original=await page.evaluate(async()=>JSON.stringify(await window.qaReadActive()));
  try{
   await page.evaluate(async()=>{
    const date='2026-10-16',track='Belmont Park';
    const horses=[1,2,3].map(n=>({n:String(n),name:'QA Brisnet Runner '+n,ml:'4/1',odds:'—',entry_status:'REGULAR',included_in_frozen_field:true,life_starts:n===3?0:1,lifeStarts:n===3?0:1,style:'UNKNOWN',beyer_figures:[],figs:[],last:null,best:null,timeform_early:null,timeform_late:null,parser_blockers:['BRISNET_SPEED_NOT_BEYER'],angles:[],source_context:{workout_text:'',pedigree_text:''},ratings:{provider:'BRISNET',run_style:n===3?'NA':'E/P',quirin_points:n===3?null:5,lines:n===3?[]:[{date:'2026-09-20',track:'Bel',surface:'Dirt',furlongs:8,e1:85+n,e2:90+n,late:80+n,speed:75+n,source:{provider:'BRISNET',page:1,text:'Synthetic QA source line'}}]}}));
    const race={race:1,date,track,surface:'Dirt',dist:'1 Mile',header:'1 Mile',distance_furlongs:8,cls:'QA maiden',post:'1:10 ET',horses,ratings_provider:'BRISNET',source_format:'BRISNET_PREMIUM_PLUS',parser_blockers:['BRISNET_SOURCE_MODEL_VALIDATION_PENDING']};
    await window.qaSetActive({id:'qa-native-brisnet',schemaVersion:2,track,date,races:{1:race},parser_version:'BRISNET-PREMIUM-PLUS-positioned-v3',source_format:'BRISNET_PREMIUM_PLUS',warnings:[]});
   });
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#brisTopContenders').getByText('V4.4c-Brisnet base · experimental',{exact:false}).waitFor({state:'attached',timeout:20000});
   for(const id of ['brisTopContenders','brisContenderCandidates']){
    const target=page.locator('#'+id);assert.equal(await target.locator('tbody tr').count(),2,id+' must rank the two experienced runners');
    assert.match(await target.textContent(),/Ranked 2\/3/);
    assert.match(await target.textContent(),/First-time starter/);
    assert.match(await target.textContent(),/probability conversion has not been validated/);
   }
   const ftsHeaders=await page.locator('#raceDayDashboard .dashboard-table').first().locator('thead th').allTextContents();assert.ok(!ftsHeaders.some(s=>/FTS/.test(s)));assert.match(await page.locator('#raceDayDashboard .fts-horizontal').innerText(),/QA Brisnet Runner 3/);assert.ok(ftsHeaders.some(s=>/Prime Power/.test(s)));assert.ok(!ftsHeaders.some(s=>/Models/.test(s)));assert.ok(!ftsHeaders.some(s=>/DRF V4\.4c/.test(s)));assert.equal(await page.locator('#raceDayDashboard [data-model-id="drfV44c"]').count(),0);
   assert.match(await page.locator('#brisResearchCandidates').textContent(),/ranked 2\/3 starters/i);
   assert.match(await page.locator('#brisResearchCandidates').textContent(),/PASS/);
   assert.equal(await page.locator('#brisResearchCandidates tbody tr').count(),2);assert.equal(await page.locator('#horseTable .compact-horse[data-program="3"] button[data-field-action="scratch"]').count(),1);
   assert.match(await page.locator('#releaseStatus').innerText(),/V44C-BRISNET-BASE/);
   assert.equal(await page.locator('#horseTable .compact-horse[data-program="1"] .compact-name').count(),1);
   assert.equal(await page.locator('#horseTable .compact-horse[data-program="1"] .compact-name').count(),1);
   await page.locator('[data-tab="pace"]').click();
   const paceRows=page.locator('#hiddenComparisonContent .runner-speed:has(.runner-pace)');
   assert.equal(await paceRows.count(),3);
   const runner=paceRows.filter({hasText:'QA Brisnet Runner 1'});
   assert.match(await runner.innerText(),/76[\s\S]*Pace comparison[\s\S]*E\/P[\s\S]*E1 rank \/ figure[\s\S]*E2 rank \/ figure[\s\S]*LP rank \/ figure[\s\S]*Turn rank \/ figure/);
   assert.match(await paceRows.filter({hasText:'QA Brisnet Runner 3'}).innerText(),/No verified recent speed figures[\s\S]*First-time starter/);
   assert.equal(await page.locator('#projectedRaceSetupCard').isVisible(),false);
   assert.equal(await page.locator('#paceSourceEvidence').getAttribute('open'),null);
   assert.equal(await page.locator('#evidenceSummary').isVisible(),false);
   await page.locator('#paceSourceEvidence > summary').click();
   assert.equal(await page.locator('#evidenceSummary').isVisible(),true);assert.equal(await page.locator('#brisnetEvidence table').count(),1);assert.match(await page.locator('#brisnetEvidence').innerText(),/91/);assert.match(await page.locator('#evidenceSummary').innerText(),/Brisnet Speed/);
   await page.evaluate(async()=>window.scrollTo(0,0));await page.screenshot({path:`${out}/${profile.name}-pace-source-evidence.png`,fullPage:true});
   await page.locator('#paceSourceEvidence > summary').click();
   await page.evaluate(async()=>window.scrollTo(0,0));await page.screenshot({path:`${out}/${profile.name}-pace-cleanup.png`,fullPage:true});

   assert.match(await page.locator('#weights').innerText(),/Pace has no weight/);


   assert.match(await page.locator('#contenderRules').innerText(),/Contender consumes early pace and LP/);
   assert.equal(errors.length,0,'Brisnet page errors: '+errors.join(' | '));
   await page.evaluate(async()=>{
    const c=(await window.qaReadActive()),h=c.races[1].horses[2];
    h.life_starts=1;h.lifeStarts=1;h.ratings.run_style='P';h.ratings.lines=structuredClone(c.races[1].horses[0].ratings.lines);h.ratings.lines[0].speed=82;
    await window.qaSetActive(c);
   });
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   assert.equal(await page.locator('#brisContenderCandidates tbody tr').count(),3);
   assert.equal(await page.locator('#brisResearchCandidates tbody tr').count(),3);
   assert.equal(errors.length,0,'Full-field core model errors: '+errors.join(' | '));
   await page.evaluate(async()=>{
    const c=(await window.qaReadActive());
    c.races[1].horses.forEach(h=>h.ratings.lines.forEach(l=>l.furlongs=6));
    await window.qaSetActive(c);
   });
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#brisTopContenders').getByText('V4.4c-Brisnet base · experimental',{exact:false}).waitFor({state:'attached',timeout:20000});
   await page.locator('[data-tab="pace"]').click();
   assert.match(await page.locator('#hiddenComparisonReadiness .runner-pace').first().innerText(),/0 matched starts/);
   await page.locator('[data-tab="pace"]').click();await page.locator('#paceSourceEvidence > summary').click();assert.match(await page.locator('#brisnetEvidence').innerText(),/Unmatched - context only/);assert.match(await page.locator('#brisnetEvidence').innerText(),/91/);await page.locator('#paceSourceEvidence > summary').click();
   assert.match(await page.locator('#hiddenComparisonReadiness .runner-pace').first().innerText(),/No qualifying pace line/);
   assert.equal(errors.length,0,'Unmatched Brisnet pace errors: '+errors.join(' | '));
   await page.evaluate(async()=>{const c=(await window.qaReadActive());c.parser_version='BRISNET-PREMIUM-PLUS-positioned-v1';await window.qaSetActive(c);});
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   assert.match(await page.locator('#ppStatus').innerText(),/saved card is preserved.*Re-upload/i);
   assert.equal(await page.locator('#brisTopContenders tbody tr').count(),0,'Retired parser must not silently rerank saved source');
   assert.equal(await page.locator('#brisResearchCandidates tbody tr').count(),0,'Finisher must hold retired parser evidence');
   assert.equal(await page.evaluate(async()=>(await window.qaReadActive()).races[1].horses[0].ratings.lines[0].e2),91);

  }finally{
   await page.evaluate(async value=>{if(value!==null)await window.qaSetActive(JSON.parse(value));},original);
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
  }
  assert.doesNotMatch(await page.locator('#releaseStatus').innerText(),/V44C-BRISNET-BASE/);
  await page.locator('[data-tab="pace"]').click();
  assert.equal(await page.locator('#callRanksTitle').innerText(),'Projected race set up');
  assert.match(await page.locator('#weights').innerText(),/Last verified Beyer/);

 });
 await check('D16-Finisher-DRF-scratches-FTS-and-full-field',async()=>{
  const original=await page.evaluate(async()=>JSON.stringify(await window.qaReadActive()));
  try{
   await page.evaluate(async()=>{
    const {PARSER_ID}=await import('./release-card-parser.js'),date='2026-10-18',track='Belmont Park';
    const horses=[1,2,3,4,5,6,7].map(n=>({n:String(n),name:'QA Finisher Runner '+n,ml:n===7?'6/5':'4/1',odds:n===5?'SCR':'—',entry_status:'REGULAR',included_in_frozen_field:true,life_starts:n===7?0:1,lifeStarts:n===7?0:1,beyer_figures:n===7?[]:[90-n],figs:n===7?[]:[90-n],timeform_early:n===7?null:85,timeform_late:n===7?null:90,parser_blockers:[],angles:[],source_context:{workout_text:'',pedigree_text:''},contender_evidence:{beyer_evidence:[],switch_evidence:{running_lines:[]}}}));
    const race={race:1,date,track,surface:'Dirt',header:'6 Furlongs',dist:'6 Furlongs',cls:'QA maiden',post:'1:10 ET',horses,parser_blockers:[]};
    const second=structuredClone(race);second.race=2;second.horses.forEach(h=>{h.name='QA Second Race Runner '+h.n;});
    await window.qaSetActive({id:'qa-finisher-drf',schemaVersion:3,track,date,races:{1:race,2:second},parser_version:PARSER_ID,warnings:[]});
   });
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   const target=page.locator('#finisherCandidates');assert.equal(await target.isVisible(),false);
   assert.equal(await target.locator('tbody tr').count(),0);
   assert.equal(await page.locator('#brisResearchCandidates tbody tr').count(),0,'DRF-only card must not produce RR-V2 rankings');
   const dashboard=page.locator('#raceDayDashboard');
   assert.match(await dashboard.innerText(),/5\/6 ranked · incomplete field · PASS/);
   assert.equal(await dashboard.locator('.dashboard-paper').count(),0);
   const dashboardBefore=await dashboard.locator('.dashboard-table').first().innerText();
   const downloading=page.waitForEvent('download');await openPrep(page); await page.locator('#freezeAllModels').click();
   const download=await downloading,record=JSON.parse(readFileSync(await download.path(),'utf8'));
   assert.equal(record.races.length,2);
   assert.equal(record.races[1].dashboard.race.number,2);
   assert.match(record.races[1].dashboard.field[0].name,/Second Race/);
   assert.equal(record.races[0].dashboard.schema,'nyra-race-dashboard-v1');
   assert.equal(record.races[0].dashboard.models.find(m=>m.id==='drfContender').rankings.length,5);
   const v=record.races[0].dashboard.models.find(m=>m.id==='drfV44c');assert.equal(v.rankings.length,5);assert.equal(v.decision,'PASS');assert.equal(v.complete,false);assert.ok(v.rankings.every(h=>Number.isFinite(h.score)));
   assert.equal(record.races[0].dashboard.morning_line.rankings[0].n,'7');
   assert.ok(record.races[0].dashboard.field.every(h=>h.n!=='5'));
   assert.equal(record.races[0].dashboard.source_cards.DRF.card_id,'qa-finisher-drf');
   assert.equal(record.races[0].dashboard.betting_enabled,false);
   const prepFreezeStatus=await page.locator('#freezeAllStatus').innerText();await page.locator('[data-tab="raceday"]').click();
   assert.equal(await dashboard.locator('.dashboard-table').first().innerText(),dashboardBefore,'Freeze must restore the selected race dashboard');
   assert.match(prepFreezeStatus,/exported: 2 races/);
   await page.evaluate(async()=>window.scrollTo(0,0));
   await page.screenshot({path:`${out}/${profile.name}-race-dashboard.png`,fullPage:true});
   await page.setViewportSize({width:390,height:844});
   assert.ok(await dashboard.evaluate(el=>el.getBoundingClientRect().width<=innerWidth));
   await page.evaluate(async()=>window.scrollTo(0,0));
   await page.screenshot({path:`${out}/${profile.name}-race-dashboard-narrow.png`,fullPage:true});
   await page.setViewportSize(profile.viewport);

   assert.equal(await target.textContent(),'','Retired panel must remain empty');
   const drfPanel=page.locator('#contenderCandidates');
   assert.equal(await drfPanel.isVisible(),false);assert.equal(await drfPanel.locator('details.remaining-ranked summary').textContent(),'Remaining Ranked Horses');
   await drfPanel.locator('details.remaining-ranked').evaluate(el=>{el.open=!el.open});assert.equal(await drfPanel.locator('details.remaining-ranked tbody tr').count(),1);for(const cell of await drfPanel.locator('details.remaining-ranked tbody td:nth-child(n+3)').all())assert.equal(await cell.isVisible(),false);
   assert.match(await drfPanel.locator('details.remaining-ranked').textContent(),/5\. #6 QA Finisher Runner 6/);await drfPanel.locator('details.remaining-ranked').evaluate(el=>{el.open=!el.open});
   assert.ok(await drfPanel.evaluate(el=>!!(el.querySelector('.remaining-ranked').compareDocumentPosition(el.querySelector('.model-evidence-note'))&Node.DOCUMENT_POSITION_FOLLOWING)));
   assert.equal(await page.locator('#topMl tbody tr').count(),4);
   assert.equal(await page.locator('.comparison-row > .card > details').count(),0);
   await page.locator('[data-tab="knowledge"]').click();assert.equal(await page.locator('#contenderModelDetails').isVisible(),true);assert.deepEqual(await page.locator('#contenderModelDetails [data-shared-model]').evaluateAll(rows=>rows.map(row=>row.dataset.sharedModel)),['brisContender','brisResearch','drfV44c']);assert.match(await page.locator('#contenderModelDetails').innerText(),/original coefficient × 0\.25/);assert.match(await page.locator('#contenderModelDetails').innerText(),/Original locked V4.4c ranking engine/);await page.locator('[data-tab="raceday"]').click();

   for(const id of ['topContenders','contenderCandidates']){const notice=page.locator('#'+id+' .model-evidence-note');assert.equal(await notice.getAttribute('open'),null);if(await notice.isVisible())await notice.locator(':scope > summary').click();else await notice.evaluate(el=>{el.open=true});assert.equal(await notice.evaluate(el=>el.open),true);assert.match(await notice.textContent(),/ranked 5\/6 starters/);assert.match(await notice.textContent(),/16\.7%/);assert.match(await notice.textContent(),/Morning-line favorite — UNRANKED/);assert.match(await notice.textContent(),/at or below 20% does not clear missing evidence/);assert.match(await notice.textContent(),/ML 6\/5/);}
   await page.screenshot({path:`${out}/${profile.name}-missing-favorite.png`,fullPage:true});
   await page.evaluate(async()=>{const c=(await window.qaReadActive()),h=c.races[1].horses[6];h.life_starts=1;h.lifeStarts=1;h.beyer_figures=[95];h.figs=[95];await window.qaSetActive(c);});
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   assert.equal(await target.textContent(),'');
   assert.match(await drfPanel.textContent(),/ranked 6\/6 starters/i);
   assert.match(await drfPanel.locator('tbody tr').first().textContent(),/Runner 7/);
   assert.equal(await page.locator('#brisResearchCandidates tbody tr').count(),0);
   await page.screenshot({path:`${out}/${profile.name}-finisher-raceday.png`,fullPage:true});
   assert.equal(errors.length,0,'Finisher page errors: '+errors.join(' | '));
  }finally{
   await page.evaluate(async value=>{if(value!==null)await window.qaSetActive(JSON.parse(value));},original);
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
  }
 });
 await check('D17-Premium-five-sixteenths-upload-routing',async()=>{
  const original=await page.evaluate(async()=>JSON.stringify(await window.qaReadActive()));
  try{
   const parsed=await page.evaluate(async()=>{
    const {parsePPCard}=await import('./pp-format-router.js?v=20261018-premium4');
    const item=(str,x,y)=>({str,transform:[1,0,0,1,x,y],width:str.length*3.16});
    const pages=[{pageNumber:1,items:[item("Premium Plus PP's",10,760),item('Belmont Park',120,760),item('Mdn 100k 1Š Mile (T) Sunday, October 18, 2026 Race 1',200,760),item('brisnet.com Bloodstock Research',10,20),item('QA Fraction Runner (NA 0)',45,650),item('1',17,645),item('Life: 0 0 - 0 - 0',390,650),item('8/1',17,636)]}];
    const c=parsePPCard(pages,{sourceName:'QA-five-sixteenths.pdf'});await window.qaSetActive(c);return {distance:c.races[1].distance_furlongs,surface:c.races[1].surface};
   });
   assert.equal(parsed.distance,10.5);assert.equal(parsed.surface,'Turf');
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   assert.match(await page.locator('#raceBadges').innerText(),/1 5\/16M/);
   assert.match(await page.locator('#brisResearchCandidates').textContent(),/QA Fraction Runner/);
   assert.equal(await page.locator('#brisResearchCandidates tbody tr').count(),0,'FTS must remain unranked');
   assert.equal(errors.length,0,'Fraction upload routing page errors: '+errors.join(' | '));
  }finally{
   await page.evaluate(async value=>{if(value!==null)await window.qaSetActive(JSON.parse(value));},original);
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
  }
 });
 await check('D18-direct-NYRA-update-scratches-persist-and-fail-safe',async()=>{
  const original=await page.evaluate(async()=>JSON.stringify(await window.qaReadActive()));
  const service='**/api/race-feed?feed=odds&*';let fail=false,pause=false,release=null;
  await page.route(service,async route=>{
   if(pause)await new Promise(resolve=>{release=resolve;});
   if(fail){await route.fulfill({status:503,headers:{'access-control-allow-origin':'*'},body:'Unavailable'});return;}
   await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({schemaVersion:1,track:'belmont',date:'2026-10-18',race:1,fetchedAt:new Date().toISOString(),sourceUrl:'https://www.nyra.com/belmont/racing/entries/',upstreamAgeSeconds:null,runners:[1,2,3].map(n=>({program:String(n),name:'QA Update Runner '+n,odds:n===3?'SCR':'3/1'}))})});
  });
  try{
   await page.evaluate(async()=>{
    const date='2026-10-18',track='Belmont Park',horses=[1,2,3].map(n=>({n:String(n),name:'QA Update Runner '+n,ml:'4/1',odds:'—',entry_status:'REGULAR',included_in_frozen_field:true,life_starts:1,lifeStarts:1,beyer_figures:[],figs:[],angles:[],source_context:{},parser_blockers:['BRISNET_SPEED_NOT_BEYER'],ratings:{provider:'BRISNET',run_style:'P',lines:[{date:'2026-09-20',surface:'Dirt',furlongs:8,speed:75+n,e1:85+n,e2:90+n,late:80+n,source:{provider:'BRISNET',text:'Synthetic QA row'}}]}}));
    const race={race:1,date,track,surface:'Dirt',dist:'1 Mile',distance_furlongs:8,header:'1 Mile',cls:'QA allowance',horses,parser_blockers:['BRISNET_SOURCE_MODEL_VALIDATION_PENDING']};
    await window.qaSetActive({id:'qa-direct-update',schemaVersion:2,track,date,races:{1:race,2:{...structuredClone(race),race:2}},parser_version:'BRISNET-PREMIUM-PLUS-positioned-v3',source_format:'BRISNET_PREMIUM_PLUS',warnings:[]});
   });
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   await openPrep(page);assert.equal(await page.locator('#updateOddsScratches').isVisible(),true);await openPrep(page); await page.locator('#updateOddsScratches').click();
   await page.locator('#nyraUpdateStatus').getByText('Selected-source models refreshed.',{exact:false}).waitFor({timeout:10000});
   assert.match(await page.locator('#nyraUpdateStatus').innerText(),/#3 QA Update Runner 3/);
   for(const id of ['brisTopContenders','brisContenderCandidates']){assert.equal(await page.locator('#'+id+' tbody tr').count(),2);assert.doesNotMatch(await page.locator('#'+id+' tbody').innerText(),/QA Update Runner 3/);}
   const saved=await page.evaluate(async()=>(await window.qaReadActive()).races[1]);assert.equal(saved.horses[2].odds,'SCR');assert.equal(saved.horses[2].ratings.lines[0].speed,78);assert.equal(saved.horses[0].ml,'4/1');
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});await page.locator('[data-tab="raceday"]').click();assert.match(await page.locator('#nyraUpdateStatus').innerText(),/Last NYRA update/);assert.equal(await page.locator('#brisResearchCandidates tbody tr').count(),2);
   fail=true;await openPrep(page); await page.locator('#updateOddsScratches').click();await page.locator('#nyraUpdateStatus').getByText('Update failed:',{exact:false}).waitFor({timeout:10000});assert.equal(await page.evaluate(async()=>(await window.qaReadActive()).races[1].horses[2].odds),'SCR');assert.equal(await page.locator('#updateOddsScratches').isEnabled(),true);
   fail=false;pause=true;const pending=page.waitForRequest(service);await openPrep(page); await page.locator('#updateOddsScratches').click();await pending;await page.locator('[data-tab="raceday"]').click();await page.locator('#racebar button').nth(1).click();await new Promise(r=>setTimeout(r,20));assert.ok(release);release();await page.waitForFunction(()=>!document.getElementById('updateOddsScratches').disabled);assert.doesNotMatch(await page.locator('#nyraUpdateStatus').innerText(),/Fetching/);assert.equal(await page.locator('#brisResearchCandidates tbody tr').count(),3,'Late Race 1 response must not scratch Race 2');
   assert.equal(errors.length,0,'NYRA update page errors: '+errors.join(' | '));
  }finally{
   await page.unroute(service);await page.evaluate(async value=>{if(value!==null)await window.qaSetActive(JSON.parse(value));},original);await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
  }
 });
 await check('D18b-Equibase-and-NYRA-buttons-both-orders-and-stale-date',async()=>{
  const original=await page.evaluate(async()=>JSON.stringify(await window.qaReadActive()));
  const eqRoute='**/api/race-feed?feed=equibase&*',nyRoute='**/api/race-feed?feed=odds&*';
  const parsed=parseEquibaseFeed(readFileSync('fixtures/equibase/BEL-2026-11-12.rss','utf8'),{date:'2026-11-12',now:Date.parse('2026-11-12T20:00:00Z')});
  let wrongDate=false,pause=false,release=null,noticeOnly=false;
  await page.route(eqRoute,async route=>{if(pause)await new Promise(resolve=>{release=resolve;});await route.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({...parsed,events:noticeOnly?[{race:7,postedAt:parsed.publishedAt,type:'notice',text:"# 1 Bobby M's Girl First Start Since Reported as Gelding"}]:parsed.events,date:wrongDate?'2026-11-13':parsed.date,fetchedAt:new Date().toISOString()})});});
  await page.route(nyRoute,route=>route.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({schemaVersion:1,track:'belmont',date:'2026-11-12',race:7,fetchedAt:new Date().toISOString(),sourceUrl:'https://www.nyra.com/belmont/racing/entries/',runners:[['1',"Bobby M's Girl"],['3','Toes'],['4','Stand the Rain'],['6','Consensus View (GB)']].map(([program,name])=>({program,name,odds:'8/1'}))})}));
  try{
   await page.evaluate(async()=>{
    const date='2026-11-12',track='Belmont Park',horses=[['1',"Bobby M's Girl"],['3','Toes'],['4','Stand the Rain'],['6','Consensus View (GB)']].map(([n,name])=>({n,name,ml:'4/1',odds:'—',entry_status:'REGULAR',included_in_frozen_field:true,life_starts:1,lifeStarts:1,angles:[],source_context:{},parser_blockers:['BRISNET_SPEED_NOT_BEYER'],ratings:{provider:'BRISNET',run_style:'P',lines:[{date:'2026-10-01',surface:'Synth',furlongs:9.5,speed:80,e1:80,e2:85,late:90,source:{provider:'BRISNET',text:'QA row'}}]}}));
    const r={race:7,track,date,surface:'Turf',dist:'10 Furlongs',distance_furlongs:10,header:'10 Furlongs',conditions:{surface:'Turf',primaryDistanceLine:'10 Furlongs'},horses,parser_blockers:[]};
    await window.qaSetActive({id:'qa-equibase',schemaVersion:3,track,date,races:{7:r},source_format:'BRISNET_PREMIUM_PLUS',warnings:[]});
   });
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});await openPrep(page);
   const buttonOrder=await page.locator('#updateOddsScratches').evaluate(el=>el.nextElementSibling.id);assert.equal(buttonOrder,'updateEquibase');
   await page.locator('#updateOddsScratches').click();await page.locator('#nyraUpdateStatus').getByText('Updated ',{exact:false}).waitFor();
   await page.locator('#updateEquibase').click();await page.locator('#equibaseUpdateStatus').getByText('Equibase updated ',{exact:false}).waitFor();
   let saved=await page.evaluate(async()=>(await window.qaReadActive()).races[7]);assert.equal(saved.surface,'Synth');assert.equal(saved.distance_furlongs,9.5);assert.equal(saved.going,'Fast');assert.deepEqual(saved.horses.map(h=>h.odds),['8/1','SCR','8/1','SCR']);
   await page.locator('#updateOddsScratches').click();await page.locator('#nyraUpdateStatus').getByText('Updated ',{exact:false}).waitFor();
   saved=await page.evaluate(async()=>(await window.qaReadActive()).races[7]);assert.equal(saved.horses[1].scratch_evidence.status,'EQUIBASE_RSS_SCRATCH');assert.equal(saved.surface,'Synth');assert.equal(saved.distance_furlongs,9.5);
   const before=JSON.stringify(saved);wrongDate=true;await page.locator('#updateEquibase').click();await page.locator('#equibaseUpdateStatus').getByText('Equibase update unavailable:',{exact:false}).waitFor();assert.equal(JSON.stringify(await page.evaluate(async()=>(await window.qaReadActive()).races[7])),before);wrongDate=false;
   // Simulated notice on this historical fixture exercises the no-op UI path.
   await openPrep(page,true);await page.locator('#recorderSurfaceVerified').check();await page.locator('#recorderFieldVerified').check();
   const noChangeBefore=JSON.stringify(await page.evaluate(()=>window.qaReadActive())),freezeBefore=await page.locator('#freezeAllStatus').textContent();noticeOnly=true;
   await page.locator('#updateEquibase').click();await page.locator('#equibaseUpdateStatus').getByText('No verified field or race-condition changes',{exact:false}).waitFor();
   assert.equal(JSON.stringify(await page.evaluate(()=>window.qaReadActive())),noChangeBefore);assert.equal(await page.locator('#freezeAllStatus').textContent(),freezeBefore);assert.equal(await page.locator('#recorderSurfaceVerified').isChecked(),true);assert.equal(await page.locator('#recorderFieldVerified').isChecked(),true);noticeOnly=false;
   pause=true;const request=page.waitForRequest(eqRoute);await page.locator('#updateEquibase').click();await request;assert.equal(await page.locator('#updateOddsScratches').isEnabled(),false);assert.equal(await page.locator('#updateEquibase').isEnabled(),false);assert.ok(release);release();await page.locator('#equibaseUpdateStatus').getByText('Equibase updated ',{exact:false}).waitFor();assert.equal(await page.locator('#updateOddsScratches').isEnabled(),true);pause=false;
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});await openPrep(page);assert.match(await page.locator('#equibaseUpdateStatus').innerText(),/Equibase checked/);assert.match(await page.locator('#manualConditionsStatus').innerText(),/Equibase conditions.*9.5/);
   const downloading=page.waitForEvent('download');await page.locator('#freezeAllModels').click();const download=await downloading,freeze=JSON.parse(readFileSync(await download.path(),'utf8'));assert.equal(freeze.races[0].dashboard.equibase_snapshot.sourceUrl,parsed.sourceUrl);assert.equal(freeze.races[0].dashboard.race.going,'Fast');
   await page.screenshot({path:`${out}/${profile.name}-equibase-updates.png`,fullPage:true});
  }finally{await page.unroute(eqRoute);await page.unroute(nyRoute);await page.evaluate(async value=>{if(value!==null)await window.qaSetActive(JSON.parse(value));},original);await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});}
 });
 await check('D18c-Equibase-Gulfstream-card-routing-and-track-isolation',async()=>{
  // Synthetic replay of the archived RSS structure, not a claim of live Gulfstream prices.
  const original=await page.evaluate(async()=>JSON.stringify(await window.qaReadActive()));
  const eqRoute='**/api/race-feed?feed=equibase&*',date='2026-11-12';
  const xml=readFileSync('fixtures/equibase/BEL-2026-11-12.rss','utf8').replaceAll('Equibase BEL Changes &amp; Scratches','Equibase GP Changes &amp; Scratches');
  const parsed=parseEquibaseFeed(xml,{date,track:'GP',now:Date.parse('2026-11-12T20:00:00Z')});
  let wrongTrack=true,requested;
  await page.route(eqRoute,async route=>{
   requested=new URL(route.request().url());
   await route.fulfill({contentType:'application/json',body:JSON.stringify({...parsed,track:wrongTrack?'BEL':'GP',fetchedAt:new Date().toISOString()})});
  });
  try{
   await page.evaluate(async()=>{
    const date='2026-11-12',track='Gulfstream Park',horses=[['1',"Bobby M's Girl"],['3','Toes'],['4','Stand the Rain'],['6','Consensus View (GB)']].map(([n,name])=>({n,name,ml:'4/1',odds:'8/1',entry_status:'REGULAR',included_in_frozen_field:true,life_starts:1,lifeStarts:1,angles:[],source_context:{},parser_blockers:['BRISNET_SPEED_NOT_BEYER'],ratings:{provider:'BRISNET',run_style:'P',lines:[{date:'2026-10-01',surface:'Synth',furlongs:9.5,speed:80,e1:80,e2:85,late:90,source:{provider:'BRISNET',text:'QA row'}}]}}));
    const r={race:7,track,date,surface:'Turf',dist:'10 Furlongs',distance_furlongs:10,header:'10 Furlongs',conditions:{surface:'Turf',primaryDistanceLine:'10 Furlongs'},horses,parser_blockers:[]};
    await window.qaSetActive({id:'qa-equibase-gp',schemaVersion:3,track,date,races:{7:r},source_format:'BRISNET_PREMIUM_PLUS',warnings:[]});
   });
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});await openPrep(page);
   assert.match(await page.locator('#equibaseSourceLink').getAttribute('href'),/latechangesGP-USA\.html$/);
   const before=JSON.stringify(await page.evaluate(async()=>(await window.qaReadActive()).races[7]));
   await page.locator('#updateEquibase').click();await page.locator('#equibaseUpdateStatus').getByText('Equibase update unavailable:',{exact:false}).waitFor();
   assert.equal(requested.searchParams.get('track'),'GP');assert.equal(requested.searchParams.get('date'),date);
   assert.equal(JSON.stringify(await page.evaluate(async()=>(await window.qaReadActive()).races[7])),before);
   wrongTrack=false;await page.locator('#updateEquibase').click();await page.locator('#equibaseUpdateStatus').getByText('Equibase updated ',{exact:false}).waitFor();
   const saved=await page.evaluate(async()=>(await window.qaReadActive()).races[7]);
   assert.equal(saved.surface,'Synth');assert.equal(saved.distance_furlongs,9.5);assert.equal(saved.going,'Fast');
   assert.deepEqual(saved.horses.map(h=>h.odds),['8/1','SCR','8/1','SCR']);assert.deepEqual(saved.horses.map(h=>h.ml),['4/1','4/1','4/1','4/1']);
   assert.equal(saved.equibase_snapshot.sourceUrl,parsed.sourceUrl);
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});await openPrep(page);
   assert.match(await page.locator('#equibaseUpdateStatus').innerText(),/Equibase checked/);
   assert.equal((await page.evaluate(async()=>(await window.qaReadActive()).races[7])).horses[1].odds,'SCR');
   assert.equal(errors.length,0,'Gulfstream Equibase page errors: '+errors.join(' | '));
  }finally{await page.unroute(eqRoute);await page.evaluate(async value=>{if(value!==null)await window.qaSetActive(JSON.parse(value));},original);await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});}
 });
 await check('D19-structured-recorder-interface-acceptance',async()=>{
  await page.locator('[data-tab="raceday"]').click();
  const control=page.locator('#recorderFreezeRace'),status=page.locator('#recorderFreezeStatus');
  assert.equal(await control.count(),1);
  await openPrep(page,true);const recorderBounds=await page.locator('#structuredRecorder').boundingBox();
  assert.ok(recorderBounds&&recorderBounds.width>Math.min(profile.viewport.width*0.65,650),'Recorder must occupy usable Race Day width');
  await openPrep(page,true);await control.click();
  await status.getByText('Structured freeze refused:',{exact:false}).waitFor();
  assert.match(await status.innerText(),/scheduled post|post-time|Demonstration card/i);
  // This synthetic imported-card fixture has a fingerprint and verified field,
  // but an intentionally missing post-time URL must fail before any record is saved.
  const before=await page.evaluate(()=>localStorage.getItem('nyraResearchProviderFreezesV3'));
  await openPrep(page,true); await page.locator('#recorderPost').fill('2099-10-26T16:00:00-04:00');
  await openPrep(page,true); await page.locator('#recorderFieldVerified').check();
  await openPrep(page,true); await page.locator('#recorderSurfaceVerified').check();
  await openPrep(page,true);await control.click();
  await status.getByText('Structured freeze refused:',{exact:false}).waitFor();
  assert.match(await status.innerText(),/reference|post-time|Demonstration card/i);
  assert.equal(await page.evaluate(()=>localStorage.getItem('nyraResearchProviderFreezesV3')),before,'Failed recorder must not persist a freeze');
 });
 await check('D19-structured-recorder-success-export-and-duplicate-rejection',async()=>{
  // Synthetic positive path: browser UI -> displayed DRF model adapter -> SHA-256
  // research export -> digest verification. NOT a real PDF or independent anchor.
  const original=await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js');return {cards:await m.readProviderCards(),session:await m.readProviderSession()};});
  try{
   await page.evaluate(async()=>{
    const m=await import('./dual-pp-cards.js');
    const {PARSER_ID}=await import('./release-card-parser.js');
    const date='2099-10-26',track='Belmont Park';
    const horses=[1,2,3].map(n=>({n:String(n),name:'Recorder QA Runner '+n,ml:n===3?'6/5':'4/1',odds:'—',entry_status:'REGULAR',included_in_frozen_field:true,life_starts:n===3?0:1,lifeStarts:n===3?0:1,beyer_figures:n===3?[]:[90+n],figs:n===3?[]:[90+n],last:n===3?null:90+n,best:n===3?null:90+n,timeform_early:n===3?null:85,timeform_late:n===3?null:90,style:'UNKNOWN',parser_blockers:[],angles:[],source_context:{workout_text:'',pedigree_text:''},contender_evidence:{beyer_evidence:[],switch_evidence:{running_lines:[]}}}));
    const race={race:1,date,track,header:'6 Furlongs',dist:'6 Furlongs',surface:'Dirt',conditions:{surface:'Dirt'},cls:'QA maiden',distance_furlongs:6,post:'4:00 ET',horses};
    const card={id:'qa-structured-freeze-positive',schemaVersion:3,track,date,races:{1:race},source_format:'DRF',parser_version:PARSER_ID,sourceName:'synthetic-recorder-qa.pdf',source_sha256:'a'.repeat(64),warnings:[]};
    await m.writeProviderCard('DRF',card);await window.qaSetActive(card);
   });
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   await page.locator('[data-tab="raceday"]').click();
   await openPrep(page,true); await page.locator('#recorderPost').fill('2099-10-26T16:00:00-04:00');
   await openPrep(page,true); await page.locator('#recorderPostUrl').fill('https://www.nyra.com/');
   await openPrep(page,true); await page.locator('#recorderFieldVerified').check();
   await openPrep(page,true); await page.locator('#recorderSurfaceVerified').check();
   const [download]=await Promise.all([page.waitForEvent('download',{timeout:15000}),page.locator('#recorderFreezeRace').click()]);
   assert.match(download.suggestedFilename(),/NYRA_STRUCTURED_RESEARCH_DRF/);
   const exported=JSON.parse(readFileSync(await download.path(),'utf8'));
   const verified=await page.evaluate(async payload=>{const m=await import('./pre-race-provider-freeze.js');return m.verifyResearchExport(payload);},exported);
   assert.equal(verified.valid,true,'Export must verify: '+verified.errors.join('; '));
   assert.equal(verified.independentlyTimestamped,false);
   assert.equal(exported.records.length,1);
   assert.equal(exported.records[0].models.length,3);
   assert.equal(exported.records[0].sourceSha256,'a'.repeat(64));
   assert.equal(exported.records[0].anchorStatus,'UNVERIFIED_LOCAL');
   await openPrep(page,true); await page.locator('#recorderFreezeRace').click();
   assert.match(await page.locator('#recorderFreezeStatus').innerText(),/already frozen|no overwrite/i);
   const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('nyraResearchProviderFreezesV3')||'[]'));
   assert.equal(after.length,1,'Duplicate attempt cannot append another record');
  }finally{
   await page.evaluate(async saved=>{const m=await import('./dual-pp-cards.js');if(saved.cards?.DRF)await m.writeProviderCard('DRF',saved.cards.DRF);if(saved.cards?.BRISNET)await m.writeProviderCard('BRISNET',saved.cards.BRISNET);if(saved.session?.selectedProvider&&saved.cards?.[saved.session.selectedProvider])await window.qaSetActive(saved.cards[saved.session.selectedProvider]);localStorage.removeItem('nyraResearchProviderFreezesV3');},original);
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
  }
 });
 await check('D19-two-provider-retention-matching-and-source-isolation',async()=>{
  const original=await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js');return {cards:await m.readProviderCards(),active:JSON.stringify(await window.qaReadActive())};});
  try{
   await page.evaluate(async()=>{
    const {writeProviderCard}=await import('./dual-pp-cards.js'),{PARSER_ID}=await import('./release-card-parser.js'),{PREMIUM_PARSER_ID}=await import('./brisnet-premium-parser.js');
    const track='Belmont Park',date='2026-10-18';let drf;
    for(const provider of ['DRF','BRISNET']){const races={};for(const rn of [1,2]){const horses=[1,2,3].map(n=>({n:String(n),name:'QA Paired R'+rn+' Runner '+n,ml:n===3?'6/5':'4/1',odds:'—',entry_status:'REGULAR',included_in_frozen_field:true,life_starts:n===3?0:1,lifeStarts:n===3?0:1,beyer_figures:provider==='DRF'&&n!==3?[90+n]:[],figs:provider==='DRF'&&n!==3?[90+n]:[],last:provider==='DRF'&&n!==3?90+n:null,best:provider==='DRF'&&n!==3?90+n:null,timeform_early:n===3?null:85,timeform_late:n===3?null:90,style:'UNKNOWN',parser_blockers:provider==='BRISNET'?['BRISNET_SPEED_NOT_BEYER']:[],angles:[],source_context:{workout_text:'',pedigree_text:''},contender_evidence:{beyer_evidence:[],switch_evidence:{running_lines:[]}},...(provider==='BRISNET'?{ratings:{provider:'BRISNET',run_style:n===3?'NA':'E/P',lines:n===3?[]:[{date:'2026-10-01',surface:'Dirt',furlongs:6,speed:70+n,e1:85,e2:85,late:90,source:{provider:'BRISNET',text:'Synthetic dual-provider QA'}}]}}:{})}));races[rn]={race:rn,date,track,header:'6 Furlongs',dist:'6 Furlongs',surface:'Dirt',conditions:{surface:'Dirt'},cls:'QA maiden',distance_furlongs:6,post:'1:10 ET',horses,parser_blockers:provider==='BRISNET'?['BRISNET_SOURCE_MODEL_VALIDATION_PENDING']:[],...(provider==='BRISNET'?{ratings_provider:'BRISNET'}:{})};}
     const c={id:'qa-paired-'+provider,schemaVersion:3,track,date,races,source_format:provider==='DRF'?'DRF':'BRISNET_PREMIUM_PLUS',parser_version:provider==='DRF'?PARSER_ID:PREMIUM_PARSER_ID,warnings:[]};await writeProviderCard(provider,c);if(provider==='DRF')drf=c;
    }await window.qaSetActive(drf);
   });
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});await page.locator('[data-tab="raceday"]').click();
   for(const id of ['brisTopContenders','brisContenderCandidates','topContenders','contenderCandidates']){assert.match(await page.locator('#'+id).textContent(),/ranked 2\/3 starters/);assert.equal(await page.locator('#'+id+' .model-evidence-note').isVisible(),false);assert.match(await page.locator('#'+id).textContent(),/Morning-line favorite — UNRANKED/);}
   const checkRRGrid=async()=>{
    const rows=page.locator('#horseTable .compact-horse');const numbers=await rows.locator('.compact-number').allTextContents();assert.deepEqual(numbers,[...numbers].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})));assert.equal(await page.locator('.sortbtn').count(),0);assert.equal(await rows.locator('.compact-name').count(),numbers.length);




   };
   // Compare structured recorder output against the actual rendered six-panel rows.
   // This is an end-to-end browser fixture gate, NOT certification on original PDF bytes.
   const panelParity=await page.evaluate(async()=>{
    const {readProviderCards}=await import('./dual-pp-cards.js');
    const {displayedProviderModels}=await import('./pre-race-provider-adapter.js');
    const cards=await readProviderCards(),errors=[];
    const ids={BRISNET:['brisTopContenders',null,'brisContenderCandidates'],DRF:['topContenders','finisherCandidates','contenderCandidates']};
    for(const provider of ['BRISNET','DRF']){
     const card=cards[provider],race=card.races[1],adapted=displayedProviderModels(card,race);
     for(let i=0;i<3;i++){
      if(i===1)continue;
      const panel=document.getElementById(ids[provider][i]);
      const visibleRows=[...panel.querySelectorAll('tbody tr')].filter(row=>!row.closest('details.remaining-ranked')||row.closest('details.remaining-ranked').open);
      const model=adapted.models[i];
      const expected=model.rankings.slice(0,visibleRows.length);
      if(visibleRows.length!==Math.min(4,model.rankings.length))errors.push(provider+' '+ids[provider][i]+' row count mismatch (rendered '+visibleRows.length+', recorder '+model.rankings.length+', decision '+model.decision+')');
      for(let j=0;j<expected.length;j++){
       const cell=visibleRows[j]?.querySelector('td');
       if(!cell?.textContent.includes('#'+expected[j].program+' '+expected[j].horse))errors.push(provider+' '+ids[provider][i]+' rank '+(j+1)+' horse mismatch');
      }
     }
    }
    return errors;
   });
   assert.deepEqual(panelParity,[],'Recorder rankings must match rendered panel order and horse identities');
   await checkRRGrid();
   const detail=page.locator('details').filter({has:page.locator('.comparison-row')});await detail.locator(':scope > summary').click();
   assert.equal(await page.locator('#contenderCandidates').isVisible(),false);
   const panel=page.locator('#brisContenderCandidates');assert.equal(await panel.isVisible(),false);
   const shared=page.locator('#raceDayDashboard .dashboard-table').first();
   assert.deepEqual((await shared.locator('thead th').allTextContents()).map(s=>s.replace(/\s+/g,'')),['Rank','Horse','PrimePower','CA-2','CombinedValidationNeeded','Brisnet-RR','BrisnetContender','DRFV4.4c','M/Lrank']);
   assert.equal(await shared.locator('tbody tr').count(),3);
   assert.match(await shared.locator('tbody tr').filter({hasText:'#3 QA Paired R1 Runner 3'}).innerText(),/—/);
   const brBox=await page.locator('#brisResearchCandidates').locator('..').boundingBox(),mlBox=await page.locator('#topMl').locator('..').boundingBox();assert.ok(brBox.x<mlBox.x&&Math.abs(mlBox.y-brBox.y)<2,'Single-row visible model layout');assert.equal(await page.locator('#topMl table.candidate-table tbody tr').count(),3);assert.match(await page.locator('#topMl').textContent(),/M.L Odds/);assert.equal(await page.locator('#topMl thead th').count(),3);
   await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js'),cards=await m.readProviderCards();cards.BRISNET.imported_at='2026-10-22T12:00:00Z';cards.DRF.imported_at='2026-10-22T13:00:00Z';for(const p of ['DRF','BRISNET'])await m.writeProviderCard(p,cards[p]);await window.qaSetActive(cards.DRF);});
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   await page.locator('#raceNotes').evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},'Paired DRF note');await page.waitForFunction(async note=>{const m=await import('./dual-pp-cards.js'),session=await m.readProviderSession();return Object.values(session?.state?.cards||{}).some(c=>Object.values(c.notes||{}).includes(note));},'Paired DRF note');await page.locator('[data-tab="public"]').click();await page.locator('#ppSourceView').selectOption('BRISNET');await page.locator('[data-tab="raceday"]').click();assert.equal(await page.locator('#horseTable .compact-horse[data-program="1"] .compact-name').count(),1);await page.locator('#raceNotes').evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},'Paired Brisnet note');await page.waitForFunction(async note=>{const m=await import('./dual-pp-cards.js'),session=await m.readProviderSession();return Object.values(session?.state?.cards||{}).some(c=>Object.values(c.notes||{}).includes(note));},'Paired Brisnet note');await checkRRGrid();assert.equal(await page.locator('#topMl thead th').count(),3);
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});assert.equal(await page.locator('#raceNotes').inputValue(),'Paired Brisnet note');await page.locator('[data-tab="public"]').click();await page.locator('#ppSourceView').selectOption('DRF');await page.locator('[data-tab="raceday"]').click();assert.equal(await page.locator('#raceNotes').inputValue(),'Paired DRF note');assert.equal(await page.locator('#horseTable .compact-horse[data-program="1"] .compact-name').count(),1);
   await page.locator('#racebar button').nth(1).click();for(const id of ['brisResearchCandidates','contenderCandidates'])assert.match(await page.locator('#'+id).textContent(),/QA Paired R2/);
   await page.locator('[data-tab="pace"]').click();assert.equal(await page.locator('#ppSourceView').inputValue(),'BRISNET');assert.match(await page.locator('#paceCardStatus').innerText(),/Showing Brisnet.*2026-10-18.*Race 2/);assert.equal(await page.locator('#projectedRaceSetupCard').isVisible(),false);assert.match(await page.locator('#weights').innerText(),/Brisnet/);
   await page.locator('[data-tab="raceday"]').click();assert.equal(await page.locator('#horseTable .compact-horse[data-program="1"] .compact-name').count(),1);await page.locator('[data-tab="public"]').click();await page.locator('#ppSourceView').selectOption('DRF');await page.locator('[data-tab="raceday"]').click();
   await page.screenshot({path:`${out}/${profile.name}-paired-PPs.png`,fullPage:true});
   const researchDownload=page.waitForEvent('download');await page.locator('[data-tab="public"]').click();await openPrep(page); await page.locator('#freezeAllModels').click();const researchFile=await researchDownload;const researchJson=JSON.parse(readFileSync(await researchFile.path(),'utf8'));assert.ok(researchJson.races.length);for(const rr of researchJson.races){const model=rr.dashboard.research_models.brisnet_best_recent;assert.equal(model.model_id,'BRISNET-BEST063400-LATE25-EARLY75-20261104');assert.ok(rr.models.brisResearchCandidates);assert.ok(model.rankings.every((h,i,a)=>i===0||a[i-1].score>=h.score));}await page.locator('[data-tab="raceday"]').click();
   await page.locator('#racebar button').first().click();
   await openPrep(page); await page.locator('#manualRaceSurface').selectOption('Turf');await openPrep(page); await page.locator('#manualRaceDistance').fill('8.5');await openPrep(page); await page.locator('#applyRaceConditions').click();await page.locator('#manualConditionsStatus').getByText('Manual conditions saved',{exact:false}).waitFor();
   assert.match(await page.locator('#raceBadges').innerText(),/8.5F Turf/);
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});assert.equal(await page.locator('#manualRaceSurface').inputValue(),'Turf');assert.equal(await page.locator('#manualRaceDistance').inputValue(),'8.5');
   const changedDownload=page.waitForEvent('download');await page.locator('[data-tab="public"]').click();await openPrep(page); await page.locator('#freezeAllModels').click();const changedFile=await changedDownload;const changedJson=JSON.parse(readFileSync(await changedFile.path(),'utf8'));const changedRace=changedJson.races.find(r=>r.race===1);assert.equal(changedRace.dashboard.race.surface,'Turf');assert.equal(changedRace.dashboard.race.distance_furlongs,8.5);assert.equal(changedRace.dashboard.manual_conditions.original.surface,'Dirt');
   await page.locator('[data-tab="raceday"]').click();await openPrep(page); await page.locator('#manualRaceSurface').selectOption('Dirt');await openPrep(page); await page.locator('#manualRaceDistance').fill('6');await openPrep(page); await page.locator('#applyRaceConditions').click();await page.waitForFunction(()=>!document.querySelector('#applyRaceConditions').disabled);assert.match(await page.locator('#raceBadges').innerText(),/6F Dirt/);
   const beforeFieldCorrection=await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js');return JSON.stringify(await m.readProviderCards());});
   await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js'),cards=await m.readProviderCards();for(const c of Object.values(cards)){const h=c.races[2].horses.find(h=>String(h.n)==='2');h.entry_status='AE';h.included_in_frozen_field=false;}await m.writeProviderCardsSession(cards,{},'DRF');});
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});await page.locator('#racebar button').nth(1).click();
   await page.locator('#horseTable [data-program="2"][data-field-action="running"]').click();await page.getByRole('dialog',{name:'Confirm official starter'}).getByRole('button',{name:'Confirm entry',exact:true}).click();await page.locator('#horseTable .compact-horse[data-program="2"] button[data-field-action="scratch"]').waitFor();await page.locator('#horseTable .compact-horse[data-program="2"] button[data-field-action="running"]').waitFor({state:'detached'});
   const researchBefore=await page.locator('#brisResearchCandidates').textContent();assert.match(researchBefore,/QA Paired/);
   await page.locator('#horseTable [data-program="1"][data-field-action="scratch"]').click();await page.locator('#horseTable .compact-horse[data-program="1"].scratched').waitFor();assert.equal(await page.locator('#horseTable .compact-horse[data-program="1"]').count(),1);
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   await page.locator('#racebar button').nth(1).click();
   assert.equal(await page.locator('#brisResearchCandidates tbody tr').filter({hasText:/#1 QA Paired/}).count(),0,'Scratched runner excluded from research after refresh');
   const corrected=await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js');return m.readProviderCards();});for(const c of Object.values(corrected)){assert.equal(c.races[2].horses.find(h=>String(h.n)==='2').included_in_frozen_field,true);assert.equal(c.races[2].horses.find(h=>String(h.n)==='1').odds,'SCR');}
   await page.evaluate(async raw=>{const m=await import('./dual-pp-cards.js');await m.writeProviderCardsSession(JSON.parse(raw),{},'DRF');},beforeFieldCorrection);await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});

   await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js'),cards=await m.readProviderCards(),b=cards.BRISNET;b.date='2026-10-17';Object.values(b.races).forEach(r=>r.date=b.date);await m.writeProviderCard('BRISNET',b);});
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});assert.match(await page.locator('#brisTopContenders').textContent(),/does not match/);assert.equal(await page.locator('#brisTopContenders tbody tr').count(),0);assert.match(await page.locator('#topContenders').textContent(),/QA Paired/);
   await page.locator('[data-tab="pace"]').click();assert.equal(await page.locator('#ppSourceView').inputValue(),'DRF');assert.match(await page.locator('#paceCardStatus').innerText(),/Brisnet unavailable.*does not match.*fallback/);await page.locator('[data-tab="raceday"]').click();
   // Exercise the actual dedicated upload handlers with a synthetic positioned-text PDF reader.
   const pdfRoute='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
   await page.route(pdfRoute,async route=>{await route.fulfill({contentType:'application/javascript',body:`export const GlobalWorkerOptions={};export function getDocument(){const item=(str,x,y)=>({str,transform:[1,0,0,1,x,y],width:str.length*3.16});const items=[item("Premium Plus PP's",10,760),item('Belmont Park',120,760),item('Mdn 100k 6 Furlongs Sunday, October 18, 2026 Race 1',200,760),item('brisnet.com Bloodstock Research',10,20),item('QA Upload FTS (NA 0)',45,650),item('1',17,645),item('Life: 0 0 - 0 - 0',390,650),item('8/1',17,636)];return {promise:Promise.resolve({numPages:1,destroy:async()=>{},getPage:async()=>({getViewport:({scale})=>({width:612*scale,height:792*scale}),render:()=>({promise:Promise.resolve(),cancel(){}}),getOperatorList:async()=>{},getTextContent:async()=>({items,styles:{}}),commonObjs:{get:()=>null}})})};}`});});
   try{
    const drfBefore=await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js');return JSON.stringify((await m.readProviderCards()).DRF);});
    await page.locator('#drfFile').setInputFiles({name:'qa-wrong-provider.pdf',mimeType:'application/pdf',buffer:Buffer.from('synthetic QA bytes')});await page.locator('#providerUploadStatus').getByText('Upload failed',{exact:false}).waitFor({state:'attached',timeout:20000});assert.match(await page.locator('#raceDayUploadStatus').textContent(),/Upload failed/);assert.match(await page.locator('#raceDayUploadStatus').textContent(),/BRISNET/);
    assert.equal(await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js');return JSON.stringify((await m.readProviderCards()).DRF);}),drfBefore);
    await page.locator('#brisnetFile').setInputFiles({name:'qa-correct-brisnet.pdf',mimeType:'application/pdf',buffer:Buffer.from('synthetic QA bytes')});await page.locator('#providerUploadStatus').getByText('card saved',{exact:false}).waitFor({state:'attached',timeout:20000});assert.match(await page.locator('#raceDayUploadStatus').textContent(),/card saved.*1 races.*1 runners loaded/);
    assert.match(await page.locator('#brisResearchCandidates').textContent(),/QA Upload FTS/);assert.match(await page.locator('#contenderCandidates').textContent(),/QA Paired/);assert.equal(await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js');return JSON.stringify((await m.readProviderCards()).DRF);}),drfBefore);
    await page.locator('[data-tab="activecard"]').click();await page.locator('#activePdfCanvas').waitFor({state:'visible',timeout:15000});
    assert.match(await page.locator('#activePdfPage').innerText(),/Page 1 \/ 1/);
    const width=await page.locator('#activePdfCanvas').evaluate(e=>e.width);
    await page.locator('#activePdfPlus').click();await page.waitForFunction(w=>document.getElementById('activePdfCanvas').width>w,width);
    await page.locator('[data-tab="raceday"]').click();await page.locator('[data-tab="activecard"]').click();await page.locator('#activePdfCanvas').waitFor({state:'visible'});
    await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});await page.locator('[data-tab="activecard"]').click();await page.locator('#activePdfCanvas').waitFor({state:'visible',timeout:15000});
    await page.locator('[data-tab="raceday"]').click();
   }finally{await page.unroute(pdfRoute);}
   await page.locator('[data-tab="public"]').click();await page.locator('#manageSavedCards summary').click();
   const retainedCards=await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js');return m.readProviderCards();});
   page.once('dialog',d=>d.accept());await page.locator('#clearBrisnetPP').click();
   await page.waitForFunction(()=>document.getElementById('providerCardsStatus').textContent.includes('BRISNET: not loaded'));
   assert.match(await page.locator('#providerCardsStatus').innerText(),/DRF: Belmont Park/);
   assert.equal(await page.locator('#clearDrfPP').isDisabled(),true);
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   assert.match(await page.locator('#providerCardsStatus').textContent(),/BRISNET: not loaded/);
   assert.match(await page.locator('#providerCardsStatus').textContent(),/DRF: Belmont Park/);
   await page.evaluate(async cards=>{const m=await import('./dual-pp-cards.js');const session=await m.readProviderSession();await m.writeProviderCardsSession(cards,session.state,'DRF');},retainedCards);
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   await page.locator('[data-tab="public"]').click();await page.locator('#manageSavedCards summary').click();
   page.once('dialog',d=>d.accept());await page.locator('#clearDrfPP').click();
   await page.waitForFunction(()=>document.getElementById('providerCardsStatus').textContent.includes('DRF: not loaded'));
   assert.match(await page.locator('#providerCardsStatus').innerText(),/BRISNET: Belmont Park/);
   assert.equal(await page.locator('#clearBrisnetPP').isDisabled(),true);
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   assert.match(await page.locator('#providerCardsStatus').textContent(),/DRF: not loaded/);
   assert.match(await page.locator('#providerCardsStatus').textContent(),/BRISNET: Belmont Park/);

   assert.equal(errors.length,0,'Dual-provider page errors: '+errors.join(' | '));
  }finally{
   await page.evaluate(async original=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('nyra-provider-pps-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});await new Promise((resolve,reject)=>{const t=db.transaction('cards','readwrite');t.objectStore('cards').clear();for(const[p,c]of Object.entries(original.cards))t.objectStore('cards').put(c,p);t.oncomplete=resolve;t.onerror=()=>reject(t.error);});db.close();if(original.active!==null)await window.qaSetActive(JSON.parse(original.active));},original);
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
  }
 });
 await check('D19-quota-safe-session-migration-and-source-switch',async()=>{
  const qc=await browser.newContext({viewport:profile.viewport,acceptDownloads:true}),qp=await qc.newPage(),quotaErrors=[];
  qp.on('pageerror',e=>quotaErrors.push(String(e)));
  try{
   await qp.goto(root,{waitUntil:'domcontentloaded'});await qp.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   await qp.evaluate(async()=>{
    const {PARSER_ID}=await import('./release-card-parser.js'),m=await import('./dual-pp-cards.js'),date='2026-10-24',track='Belmont Park';
    const horse={n:'1',name:'Quota Test Runner',ml:'4/1',odds:'—',entry_status:'REGULAR',life_starts:0,lifeStarts:0,angles:[],beyer_figures:[],figs:[],source_context:{}};
    const r={race:1,date,track,dist:'6 Furlongs',header:'6 Furlongs',distance_furlongs:6,surface:'Dirt',cls:'QA maiden',post:'Unverified',horses:[horse],parser_blockers:[]};
    const d={id:'qa-quota-drf',track,date,parser_version:PARSER_ID,source_format:'DRF',races:{1:r},warnings:[],storage_fixture:'d'.repeat(2*1024*1024)};
    const b=structuredClone(d);b.id='qa-quota-bris';b.source_format='BRISNET_PREMIUM_PLUS';b.parser_version='BRISNET-PREMIUM-PLUS-positioned-v3';b.races[1].ratings_provider='BRISNET';b.races[1].horses[0].ratings={provider:'BRISNET',lines:[]};b.storage_fixture='b'.repeat(2*1024*1024);
    await m.writeProviderCard('DRF',d);await m.writeProviderCard('BRISNET',b);
    const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('nyra-provider-pps-v1',1);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
    await new Promise((resolve,reject)=>{const t=db.transaction('cards','readwrite');t.objectStore('cards').delete('__session__');t.oncomplete=resolve;t.onerror=()=>reject(t.error);});db.close();
    const legacy=structuredClone(d);delete legacy.storage_fixture;
    localStorage.setItem('nyraV44cReleaseActiveCard',JSON.stringify(legacy));localStorage.setItem('nyraV44cReleaseState',JSON.stringify({cards:{'qa-quota-drf':{runners:{},notes:{1:'Keep legacy notes'}}}}));localStorage.setItem('quota-unrelated','keep');
   });
   await qp.addInitScript(()=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(this===localStorage)throw new DOMException('The quota has been exceeded.','QuotaExceededError');return original.call(this,key,value);};});
   await qp.reload({waitUntil:'domcontentloaded'});await qp.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   assert.equal(await qp.locator('#raceNotes').inputValue(),'Keep legacy notes');
   assert.equal(await qp.evaluate(()=>localStorage.getItem('nyraV44cReleaseActiveCard')),null);
   assert.equal(await qp.evaluate(()=>localStorage.getItem('nyraV44cReleaseState')),null);
   assert.equal(await qp.evaluate(()=>localStorage.getItem('quota-unrelated')),'keep');
   await qp.locator('[data-tab="public"]').click();await qp.locator('#ppSourceView').selectOption('BRISNET');
   await qp.locator('[data-tab="raceday"]').click();assert.match(await qp.locator('#cardKicker').innerText(),/2026-10-24.*Brisnet/i);
   await qp.locator('#raceNotes').evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},'Saved under quota');
   await qp.waitForFunction(async()=>{const m=await import('./dual-pp-cards.js');return (await m.readProviderSession())?.state.cards?.['qa-quota-bris']?.notes?.[1]==='Saved under quota';});
   await qp.reload({waitUntil:'domcontentloaded'});await qp.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   assert.match(await qp.locator('#cardKicker').innerText(),/2026-10-24.*Brisnet/i);assert.equal(await qp.locator('#raceNotes').inputValue(),'Saved under quota');
   const counts=await qp.evaluate(async()=>{const m=await import('./dual-pp-cards.js'),cards=await m.readProviderCards();return {d:cards.DRF.id,b:cards.BRISNET.storage_fixture.length,providers:Object.keys(cards)};});
   assert.equal(counts.d,'qa-quota-drf');assert.equal(counts.b,2*1024*1024);assert.equal(counts.providers.length,2);
   await qp.locator('[data-tab="public"]').click();await qp.locator('#ppSourceView').selectOption('DRF');await qp.locator('[data-tab="raceday"]').click();assert.equal(await qp.locator('#raceNotes').inputValue(),'Keep legacy notes');
   const pdfRoute='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
   await qp.route(pdfRoute,route=>route.fulfill({contentType:'application/javascript',body:`export const GlobalWorkerOptions={};export function getDocument(){const item=(str,x,y)=>({str,transform:[1,0,0,1,x,y],width:str.length*3.16});const items=[item("Premium Plus PP's",10,760),item('Belmont Park',120,760),item('Mdn 100k 6 Furlongs Saturday, October 24, 2026 Race 1',200,760),item('brisnet.com Bloodstock Research',10,20),item('Quota Upload Runner (NA 0)',45,650),item('1',17,645),item('Life: 0 0 - 0 - 0',390,650),item('8/1',17,636)];return {promise:Promise.resolve({numPages:1,getPage:async()=>({getOperatorList:async()=>{},getTextContent:async()=>({items,styles:{}}),commonObjs:{get:()=>null}})})};}`}));
   // Fail AFTER the card write was scheduled: the transaction must roll it back.
   await qp.evaluate(()=>{window.quotaOriginalPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,key){if(key==='__session__'&&value.selectedProvider==='BRISNET')throw new DOMException('The quota has been exceeded.','QuotaExceededError');return window.quotaOriginalPut.call(this,value,key);};});
   await qp.locator('#brisnetFile').setInputFiles({name:'quota-retry.pdf',mimeType:'application/pdf',buffer:Buffer.from('synthetic QA PDF')});
   await qp.locator('#raceDayUploadStatus').getByText('Upload failed',{exact:false}).waitFor({state:'attached',timeout:20000});
   assert.match(await qp.locator('#raceDayUploadStatus').innerText(),/quota/i);
   const failed=await qp.evaluate(async()=>{const m=await import('./dual-pp-cards.js');return {id:(await m.readProviderCards()).BRISNET.id,selected:(await m.readProviderSession()).selectedProvider};});
   assert.equal(failed.id,'qa-quota-bris');assert.equal(failed.selected,'DRF');assert.equal(await qp.locator('#ppSourceView').inputValue(),'DRF');
   await qp.evaluate(()=>{IDBObjectStore.prototype.put=window.quotaOriginalPut;});
   await qp.locator('#brisnetFile').setInputFiles({name:'quota-retry.pdf',mimeType:'application/pdf',buffer:Buffer.from('synthetic QA PDF')});
   await qp.locator('#raceDayUploadStatus').getByText('card saved',{exact:false}).waitFor({state:'attached',timeout:20000});
   await qp.reload({waitUntil:'domcontentloaded'});await qp.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   assert.match(await qp.locator('#cardKicker').innerText(),/2026-10-24.*Brisnet/i);
   assert.equal(await qp.evaluate(async()=>{const m=await import('./dual-pp-cards.js');return (await m.readProviderCards()).DRF.id;}),'qa-quota-drf');
   assert.equal(quotaErrors.length,0,quotaErrors.join(' | '));
   await qp.screenshot({path:`${out}/${profile.name}-quota-storage.png`,fullPage:true});
  }finally{await qc.close();}
 });
 await check('D-grid-predeclared-scratches-remain-visible',async()=>{
  const saved=await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js');return {cards:await m.readProviderCards(),session:await m.readProviderSession()};});
  try{
   await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js');const cards=await m.readProviderCards();const selected=(await m.readProviderSession()).selectedProvider;const card=cards[selected];const raceNo=+Object.keys(card.races)[0];const rr=card.races[raceNo];rr.predeclared_scratches=[...(rr.predeclared_scratches||[]),{program:'99',name:'QA Scratched Runner'}];await m.writeProviderCardsSession(cards,{},selected);});
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   assert.equal(await page.locator('#horseTable .compact-horse[data-program="99"]').count(),1);
   assert.match(await page.locator('#horseTable .compact-horse[data-program="99"]').innerText(),/QA Scratched Runner/);
   assert.equal(await page.locator('#horseTable .compact-horse[data-program="99"].scratched').count(),1);


  }finally{await page.evaluate(async saved=>{const m=await import('./dual-pp-cards.js');await m.writeProviderCardsSession(saved.cards,saved.session?.state||{},saved.session?.selectedProvider);},saved);await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});}
 });
 await check('D-grid-inactive-MTO-retained-prime-power',async()=>{
  const saved=await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js');return {cards:await m.readProviderCards(),session:await m.readProviderSession()};});
  try{
   await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js');const cards=await m.readProviderCards();const selected=(await m.readProviderSession()).selectedProvider;const card=cards[selected];const r=card.races[Object.keys(card.races)[0]];const h=r.horses[0];h.name='QA Inactive MTO';h.entry_status='MTO';h.included_in_frozen_field=false;h.odds='—';h.ratings={...h.ratings,prime_power:123.4};await m.writeProviderCardsSession(cards,{},selected);});
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});

   const row=page.locator('#horseTable .compact-horse').filter({hasText:'QA Inactive MTO'});
   assert.equal(await row.count(),1);
   assert.equal(await row.locator('button[data-field-action="running"]').count(),(await page.evaluate(async()=>{const c=await window.qaReadActive();return ['Dirt','Synth'].includes(c.races[Object.keys(c.races)[0]].surface);}))?1:0);
   await page.screenshot({path:`${out}/${profile.name}-inactive-mto.png`,fullPage:true});
  }finally{await page.evaluate(async saved=>{const m=await import('./dual-pp-cards.js');await m.writeProviderCardsSession(saved.cards,saved.session?.state||{},saved.session?.selectedProvider);},saved);await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});}
 });
 await check('D-print-picks-pdf-current-card-and-refresh',async()=>{
  // Earlier checks restore the demonstration card; install a distinct imported-card fixture.
  await page.evaluate(async()=>{const c=await window.qaReadActive();c.id='qa-print-pdf';c.parser_version='DRF-positioned-v3';await window.qaSetActive(c);});
  await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
  await page.locator('[data-tab="raceday"]').click();
  assert.equal(await page.locator('#printPicks').innerText(),'Print Picks');
  const order=await page.evaluate(()=>{const a=document.getElementById('updateOddsScratches'),b=document.getElementById('printPicks');return Boolean(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING);});assert.equal(order,true);
  const opened=page.waitForEvent('popup');await openPrep(page); await page.locator('#printPicks').click();const popup=await opened;
  try{
   await popup.waitForURL(/^blob:/,{timeout:20000,waitUntil:'commit'});
   const firstUrl=popup.url();
   const pdf=await page.evaluate(async url=>new TextDecoder().decode(await (await fetch(url)).arrayBuffer()),firstUrl);
   assert.ok(pdf.startsWith('%PDF-1.4'));assert.match(pdf,/Race Day Handicapper/);assert.match(pdf,/Notes:/);assert.doesNotMatch(pdf,/Finish Order|\$4 Win|\$2 Exacta box/);assert.match(pdf,/\/Count [1-9]\d*/);assert.match(pdf,/Combined model support:/);assert.doesNotMatch(pdf,/PP60-D15:/);assert.match(pdf,/Combined wagers:/);
   // Use the application's normal field action, then observe the already-open PDF refresh.
   await page.locator('[data-tab="raceday"]').click();
   const action=page.locator('#horseTable button[data-field-action="scratch"]').first();
   if(await action.count()){
    await action.click();
    await popup.waitForURL(url=>url.toString().startsWith('blob:')&&url.toString()!==firstUrl,{timeout:20000,waitUntil:'commit'});
    const changed=await page.evaluate(async url=>new TextDecoder().decode(await (await fetch(url)).arrayBuffer()),popup.url());
    assert.notEqual(changed,pdf);assert.match(changed,/All available rankings/);
   }
   await page.screenshot({path:`${out}/${profile.name}-print-picks.png`,fullPage:true});
  }finally{await popup.close();}
 });
 await check('D-name-only-manual-and-automatic-field-updates',async()=>{
  const saved=await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js');return {cards:await m.readProviderCards(),session:await m.readProviderSession()};});
  let names;
  try{
   names=await page.evaluate(async()=>{
    const c=structuredClone(await window.qaReadActive()),r=c.races[Object.keys(c.races)[0]];
    c.id='qa-name-field-updates';c.track='Belmont Park';c.date='2026-11-01';c.source_format='DRF';c.parser_version='DRF-positioned-v3';delete r.ratings_provider;r.source_format='DRF';r.horses.forEach(h=>delete h.ratings);
    r.track=c.track;r.date=c.date;r.race=1;r.horses.forEach(h=>{h.n='';h.odds='—';h.entry_status='REGULAR';h.included_in_frozen_field=true;});
    r.horses[1].entry_status='AE';r.horses[1].included_in_frozen_field=false;c.races={1:r};await window.qaSetActive(c);
    return r.horses.map(h=>h.name);
   });
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   const first=page.locator('#horseTable .compact-horse').filter({hasText:names[0]}),second=page.locator('#horseTable .compact-horse').filter({hasText:names[1]});
   await first.getByRole('button',{name:'Scratch',exact:true}).click();await first.locator('button[data-restore="true"]').waitFor();
   assert.equal(await second.locator('button[data-restore="true"]').count(),0);
   const timingMessage=page.waitForEvent('console',{predicate:m=>m.text().startsWith('[Gate 13 field correction timing]')&&m.text().includes('"action":"restore"')});
   await first.getByRole('button',{name:'Restore',exact:true}).click();const restoreDialog=page.getByRole('dialog',{name:'Confirm horse restoration'});await restoreDialog.getByRole('button',{name:'Cancel',exact:true}).click();await first.locator('button[data-restore="true"]:enabled').waitFor();assert.equal(await first.getByRole('button',{name:'Restore',exact:true}).isEnabled(),true);
   await first.getByRole('button',{name:'Restore',exact:true}).click();await restoreDialog.getByRole('button',{name:'Confirm restore',exact:true}).click();await first.getByRole('button',{name:'Scratch',exact:true}).waitFor();
   const timing=JSON.parse((await timingMessage).text().split('[Gate 13 field correction timing] ')[1]);for(const key of ['confirmationMs','prepareMs','storageMs','refreshMs','processingMs'])assert.ok(Number.isFinite(timing[key])&&timing[key]>=0,key);assert.ok(Math.abs(timing.processingMs-timing.prepareMs-timing.storageMs-timing.refreshMs)<5);console.log('FIELD TIMING '+profile.name+' '+JSON.stringify(timing));
   await second.locator('button[data-field-action="running"]').click();const entryDialog=page.getByRole('dialog',{name:'Confirm official starter'});await entryDialog.getByRole('button',{name:'Cancel',exact:true}).click();await second.locator('button[data-field-action="running"]:enabled').waitFor();await second.locator('button[data-field-action="running"]').click();await entryDialog.getByRole('button',{name:'Confirm entry',exact:true}).click();await second.getByRole('button',{name:'Scratch',exact:true}).waitFor();
   const route='**/api/race-feed?feed=odds&*';
   await page.route(route,async request=>{
    const c=await page.evaluate(()=>window.qaReadActive()),r=c.races[1];
    await request.fulfill({status:200,contentType:'application/json',body:JSON.stringify({schemaVersion:1,track:'belmont',date:r.date,race:1,fetchedAt:new Date().toISOString(),sourceUrl:'https://www.nyra.com/belmont/racing/entries/',runners:r.horses.map((h,i)=>({program:String(i+1),name:h.name,odds:i===0?'SCR':'7/1'}))})});
   });
   try{await openPrep(page); await page.locator('#updateOddsScratches').click();await page.locator('#nyraUpdateStatus').getByText('Updated ',{exact:false}).waitFor({timeout:20000});}finally{await page.unroute(route);}
   const current=await page.evaluate(()=>window.qaReadActive());assert.ok(current.races[1].horses.every(h=>h.n===''));assert.equal(current.races[1].horses[0].odds,'SCR');assert.equal(current.races[1].horses[1].odds,'7/1');
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});assert.equal(await page.locator('#horseTable .compact-horse.scratched').filter({hasText:names[0]}).count(),1);
  }finally{await page.evaluate(async saved=>{const m=await import('./dual-pp-cards.js');await m.writeProviderCardsSession(saved.cards,saved.session?.state||{},saved.session?.selectedProvider);},saved);await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});}
 });
 await check('D-morning-line-falls-back-from-unpriced-newest-DRF',async()=>{
  const saved=await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js');return {cards:await m.readProviderCards(),session:await m.readProviderSession()};});
  try{
   await page.evaluate(async()=>{
    const m=await import('./dual-pp-cards.js'),c=structuredClone(await window.qaReadActive()),r=c.races[Object.keys(c.races)[0]];
    c.id='qa-unpriced-drf';c.source_format='DRF';c.parser_version='DRF-positioned-v3';c.imported_at='2026-11-01T14:00:00Z';
    delete r.ratings_provider;r.source_format='DRF';r.horses.forEach(h=>{delete h.ratings;h.n='';h.ml='—';h.odds='—';h.entry_status='REGULAR';h.included_in_frozen_field=true;});
    c.races={[r.race]:r};const b=structuredClone(c);b.id='qa-priced-bris';b.source_format='BRISNET_PREMIUM_PLUS';b.parser_version='BRISNET-PREMIUM-PLUS-positioned-v3';b.imported_at='2026-11-01T13:00:00Z';b.races[r.race].horses.forEach((h,i)=>{h.n=String(i+1);h.ml=(i+2)+'/1';});
    await m.writeProviderCardsSession({DRF:c,BRISNET:b},{},'DRF');
   });
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   assert.match(await page.locator('#providerCardsStatus').textContent(),/BRISNET/);assert.match(await page.locator('#topMl tbody').textContent(),/2\/1/);
   assert.equal(await page.locator('#gridMorningLineHeader').count(),0);
   const active=await page.evaluate(()=>window.qaReadActive()),h=active.races[Object.keys(active.races)[0]].horses[0];
   assert.equal(h.ml,'—');assert.equal(h.n,'');assert.equal(await page.locator('#horseTable .compact-horse').filter({hasText:h.name}).count(),1);
   assert.match(await page.locator('#raceDayDashboard').innerText(),/Morning line: BRISNET/);
  }finally{await page.evaluate(async saved=>{const m=await import('./dual-pp-cards.js');await m.writeProviderCardsSession(saved.cards,saved.session?.state||{},saved.session?.selectedProvider);},saved);await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});}
 });
 await check('D-archive-browser-persistence-and-full-meet',async()=>{
  const result=await page.evaluate(async()=>{
   const m=await import('./historical-archive.js');
   const field=[{n:'1',name:'Alpha'},{n:'2',name:'Beta'}];
   const cards=Array.from({length:120},(_,i)=>{
    const date=new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),track='QA Archive';
    const races=Array.from({length:9},(_,j)=>({race:{track,date,number:j+1,surface:'Dirt',distance:'6F'},field,models:[{id:'rr',model_id:'qa-v1',decision:'RATEABLE',available:true,rankings:field.map((h,k)=>({...h,rank:k+1}))}]}));
    return {snapshot:{schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',track,date,capturedAt:date+'T20:00:00Z',races},officials:Object.fromEntries(races.map(r=>[r.race.number,{track,date,race:r.race.number,surface:'Dirt',distance:'6F',distanceFurlongs:6,field,finish:['1','2'],verified:true,sourceRef:'qa.pdf',win2:6,exactaPay:24,exactaBase:2}]))};
   });
   await m.appendArchive(cards.slice(60).reverse());await m.appendArchive(cards.slice(0,60).reverse());
   const saved=await m.readArchive(),subset=saved.filter(c=>c.snapshot.track==='QA Archive');
   const duplicate=await m.appendArchive(JSON.parse(JSON.stringify(subset)));
   const p=m.archivePerformance(subset,{track:'QA Archive',model:'rr',version:'qa-v1',surface:'Dirt',distance:6});
   return {count:subset.length,races:p.all.win.races,roi:p.all.win.roi,exacta:p.all.exacta.roi,conflicts:duplicate.conflicts.length,bytes:new Blob([JSON.stringify(subset)]).size};
  });
  assert.equal(result.count,120);assert.equal(result.races,1080);assert.equal(result.roi,200);assert.equal(result.exacta,1100);assert.equal(result.conflicts,0);
  await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
  assert.equal(await page.evaluate(async()=> (await (await import('./historical-archive.js')).readArchive()).filter(c=>c.snapshot.track==='QA Archive').length),120);
  console.log('Archive fixture bytes',result.bytes);
 });
 await check('D-real-pdf-renderer-smoke',async()=>{
  const result=await page.evaluate(async()=>{
   const pdfjs=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs?realqa=1');
   pdfjs.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
   const stream='0 0 0 rg 20 20 100 100 re f';
   const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << >> /Contents 4 0 R >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream'];
   let pdf='%PDF-1.4\n',offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+objects[i]+'\nendobj\n';}
   const xref=pdf.length;pdf+='xref\n0 5\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
   const doc=await pdfjs.getDocument({data:new TextEncoder().encode(pdf)}).promise;
   try{const p=await doc.getPage(1),v=p.getViewport({scale:1}),canvas=document.createElement('canvas');canvas.width=v.width;canvas.height=v.height;const ctx=canvas.getContext('2d');await p.render({canvasContext:ctx,viewport:v}).promise;return {pages:doc.numPages,pixel:Array.from(ctx.getImageData(50,100,1,1).data)};}finally{await doc.destroy();}
  });
  assert.equal(result.pages,1);assert.deepEqual(result.pixel,[0,0,0,255]);
 });
 await check('D-history-period-controls-persist',async()=>{
  await page.locator('[data-tab="raceday"]').click();
  const select=page.getByRole('combobox',{name:'Historical performance period'});
  const saved=await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js');return {cards:await m.readProviderCards(),session:await m.readProviderSession()};});
  // Use the public archive API and the real current card, not module-private variables.
  const expected=await page.evaluate(async()=>{
   const m=await import('./historical-archive.js'),c=await window.qaReadActive();
   const track=c.track,date=c.date;
   const source=(await m.readArchive()).filter(x=>x.snapshot.track==='QA Archive');
   const cards=source.map((x,i)=>{const d=new Date(Date.parse(date+'T00:00:00Z')-(120-i)*86400000).toISOString().slice(0,10);return {...x,snapshot:{...x.snapshot,track,date:d,races:x.snapshot.races.map(r=>({...r,race:{...r.race,track,date:d}}))},officials:Object.fromEntries(Object.entries(x.officials).map(([k,v])=>[k,{...v,track,date:d}]))};});
   // Keep fixture isolated: check known totals through public API, UI controls below.
   const p=m.archivePerformance(cards,{track,model:'rr',version:'qa-v1',surface:'Dirt',distance:6});
   return {count:p.all.win.races,roi:p.all.win.roi,exacta:p.all.exacta.roi};
  });
  assert.deepEqual(expected,{count:1080,roi:200,exacta:1100});
  const display=await page.evaluate(async()=>{
   const m=await import('./historical-archive.js'),cards=(await m.readArchive()).filter(c=>c.snapshot.track==='QA Archive');
   const d={race:{track:'QA Archive',date:'2025-05-01',surface:'Dirt',distance_furlongs:6},models:[{id:'rr',label:'QA RR',model_id:'qa-v1',available:true,rankings:[]}],demonstration:false};
   const render=mode=>{const target=document.createElement('div');target.innerHTML='<div class="dashboard-readiness"><div><b>QA RR</b></div></div>';window.qaRenderHistoricalPerformance(target,d,cards,{mode});return target.textContent;};
   return {all:render('all'),last:render('7')};
  });
  assert.match(display.all,/Win 1080\/1080 100\.0% · ROI \+200\.0%/);
  assert.match(display.all,/Exacta 1080\/1080 100\.0% · ROI \+1100\.0%/);
  assert.match(display.last,/Win 63\/63 100\.0% · ROI \+200\.0%/);

  const leaders=await page.evaluate(async()=>{
   const m=await import('./historical-archive.js'),source=(await m.readArchive()).filter(c=>c.snapshot.track==='QA Archive').slice(0,2);
   const models=['rr','other','tie','missing'].map(id=>({id,label:id,model_id:'qa-v1',available:true,rankings:[]}));
   const cards=source.map((c,i)=>({...c,snapshot:{...c.snapshot,races:c.snapshot.races.map(r=>({...r,models:models.slice(0,3).filter(x=>x.id!=='other'||i===1).map(x=>({...x,decision:'RATEABLE',rankings:r.field.map((h,k)=>({...h,rank:k+1}))}))}))},officials:Object.fromEntries(Object.entries(c.officials).map(([k,v])=>[k,{...v,win2:i?10:4,exactaPay:i?40:12}]))}));
   const target=document.createElement('div');target.innerHTML='<div class="dashboard-readiness">'+models.map(x=>'<div><b>'+x.label+'</b></div>').join('')+'</div>';
   document.body.append(target);
   try{window.qaRenderHistoricalPerformance(target,{race:{track:'QA Archive',date:'2025-05-01',surface:'Dirt',distance_furlongs:6},models,demonstration:false},cards,{mode:'all'});
   for(const span of target.querySelectorAll('.history-group small>span')){const css=getComputedStyle(span);if(css.display!=='inline'||css.color!==getComputedStyle(span.parentElement).color||css.marginTop!=='0px')throw Error('Historical metric must stay inline and inherit scope color');}
   return [...target.querySelector('.dashboard-readiness').children].map(b=>({id:b.querySelector('b').textContent,period:[...b.querySelectorAll('.history-period .history-leader')].map(x=>x.textContent),race:[...b.querySelectorAll('.history-race .history-leader')].map(x=>x.textContent),colors:[...b.querySelectorAll('.history-group')].map(x=>getComputedStyle(x).color)}));}finally{target.remove();}
  });
  for(const id of ['rr','tie']){const x=leaders.find(x=>x.id===id);assert.deepEqual(x.period,['100.0%','100.0%']);assert.deepEqual(x.race,x.period);}
  const other=leaders.find(x=>x.id==='other');assert.deepEqual(other.period,['100.0%','+400.0%','100.0%','+1900.0%']);assert.deepEqual(other.race,other.period);assert.notEqual(other.colors[0],other.colors[1]);
  assert.deepEqual(leaders.find(x=>x.id==='missing').period,[]);

  for(const mode of ['30','15','7']){await select.selectOption(mode);assert.equal(await select.inputValue(),mode);}
  await page.reload({waitUntil:'domcontentloaded'});await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
  assert.equal(await select.inputValue(),'7');await select.selectOption('all');
  assert.ok(await page.locator('#raceDayDashboard .model-angle').count()>0);
 });
 await check('D-combined-model-support-history',async()=>{
  const result=await page.evaluate(async()=>{
   const m=await import('./historical-archive.js'),source=(await m.readArchive()).filter(c=>c.snapshot.track==='QA Archive');
   const field=source[0].snapshot.races[0].field;
   const models=['brisResearch','brisContender'].map(id=>({id,label:id,model_id:'qa-v1',available:true,decision:'RATEABLE',rankings:field.map((h,k)=>({...h,rank:k+1}))}));
   const cards=source.slice(0,12).map(c=>({...c,snapshot:{...c.snapshot,races:c.snapshot.races.map(r=>({...r,race:{...r.race,surface:'Synthetic'},models}))},officials:Object.fromEntries(Object.entries(c.officials).map(([k,v])=>[k,{...v,surface:'Synthetic'}]))}));
   const d={race:{track:'QA Archive',date:'2025-05-01',surface:'Synth',distance_furlongs:6},models,field,demonstration:false};
   const render=data=>{const target=document.createElement('div');target.innerHTML='<div class="dashboard-readiness">'+models.map(x=>'<div><b>'+x.label+'</b></div>').join('')+'</div><section aria-label="Combined model support"><p data-combined-rr-history>No verified matching RR history available.</p></section><section aria-label="PP60-D15 wagering strategy">Existing wager</section>';window.qaRenderHistoricalPerformance(target,d,data,{mode:'all'});return {text:target.querySelector('[data-combined-rr-history]').textContent,old:!!target.querySelector('[aria-label="Historical Win Leader"]'),existing:target.querySelector('[aria-label="PP60-D15 wagering strategy"]').textContent};};
   return {full:render(cards),small:render(cards.slice(0,1)),empty:render([])};
  });
  assert.match(result.full.text,/RR historical win performance/);
  assert.doesNotMatch(result.full.text,/small sample/);
  assert.match(result.small.text,/9\/9 .*small sample/);
  assert.match(result.empty.text,/No verified matching RR history/);
  assert.equal(result.full.old,false);
  assert.equal(result.full.existing,'Existing wager');
 });
 await check('D30-DRF-Late150-displayed-order',async()=>{
  const saved=await page.evaluate(async()=>{const m=await import('./dual-pp-cards.js');return {cards:await m.readProviderCards(),session:await m.readProviderSession()};});
  try{
   await page.evaluate(async()=>{
    const {PARSER_ID}=await import('./release-card-parser.js');
    const h=(n,early,late)=>({n,name:'Late QA Runner '+n,ml:'3/1',odds:'—',entry_status:'REGULAR',life_starts:1,lifeStarts:1,beyer_figures:[70],figs:[70],timeform_early:early,timeform_late:late,parser_blockers:[],angles:[],source_context:{},switch_evidence:{running_lines:[{running_date_track:'1æ26=1Bel'}],boxes:{}},beyer_evidence:[{figure:70,running_date_track:'1æ26=1Bel',source_line:'1æ26=1Bel fst 6f 70 1/5'}]});
    const date='2026-10-11',track='Belmont Park';
    const r={race:1,date,track,surface:'Dirt',conditions:{surface:'Dirt'},header:'6 Furlongs',dist:'6 Furlongs',cls:'QA',post:'1:10 ET',parser_blockers:[],horses:[h('1',100,50),h('2',50,100)]};
    await window.qaSetActive({id:'qa-late150',schemaVersion:3,date,track,races:{1:r},parser_version:PARSER_ID,warnings:[]});
   });
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#releaseStatus').getByText('Rankings:',{exact:false}).waitFor({timeout:20000});
   await page.locator('[data-tab="raceday"]').click();
   const panel=page.locator('#contenderCandidates');
   assert.match(await panel.locator('tbody tr').first().textContent(),/Late QA Runner 2/);
   assert.match(await panel.locator('tbody tr').nth(1).textContent(),/Late QA Runner 1/);
   assert.match(await panel.locator('..').textContent(),/Late \+50%/i);
   const id=await page.evaluate(async()=>{const {rankContenders}=await import('./contender-rankings.js');const {releaseRace}=await import('./rankings-release.js');const c=await window.qaReadActive(),r=c.races[1];return rankContenders(r,releaseRace(r)).model_id;});
   assert.equal(id,'DRF-CONTENDER-LATE150-20261103');
   assert.equal(errors.length,0,'Uncaught page errors');
   await page.screenshot({path:`${out}/${profile.name}-late150.png`,fullPage:true});
  }finally{
   await page.evaluate(async saved=>{const m=await import('./dual-pp-cards.js');await m.writeProviderCardsSession(saved.cards,saved.session?.state||{},saved.session?.selectedProvider);},saved);
   await page.reload({waitUntil:'domcontentloaded'});
  }
 });
 await page.screenshot({path:`${out}/${profile.name}-final.png`,fullPage:true});
 await context.close();
}
await browser.close();
writeFileSync(`${out}/results.json`,JSON.stringify({source:root,profiles:profiles.map(p=>p.name),results,failures,scope:'Automated Chromium smoke; iPad emulation is NOT device acceptance; no genuine pre-race anchor'},null,2));
console.log(JSON.stringify({total:results.length,failures},null,2));
if(failures)process.exitCode=1;



