import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {captureForward,validateSeal,evaluateForwardCandidate,VERSIONS,SCHEMA} from './combo-forward-validation.mjs';
import {PREMIUM_CALLS_PARSER_ID} from './brisnet-premium-parser.js';
const track='Turfway Park',date='2026-12-18',number=1,now=Date.parse(date+'T23:00:00Z'),scheduledPost=date+'T18:30:00-05:00';
const field=['Alpha','Bravo','Charlie','Delta','Echo'].map((name,i)=>({n:String(i+1),name}));
const race={track,date,race:number,surface:'Synth',dist:'6F',distance_furlongs:6,header:'6 Furlongs',ca2_input_revision:'OPERATOR_CALLS_V1',horses:field.map(h=>({...h,ml:'3/1',entry_status:'REGULAR',life_starts:2,ratings:{provider:'BRISNET',lines:[]}}))};
const card={track,date,source_format:'BRISNET_PREMIUM_PLUS',parser_version:PREMIUM_CALLS_PARSER_ID,sourceName:'fixture.pdf',source_sha256:'a'.repeat(64),races:{1:race}};
const confirmation={track,date,race:number,surface:'Synthetic',distanceFurlongs:6,verifiedByUser:true,confirmedBy:'Fixture reviewer',observedAt:new Date(now).toISOString(),rosterSource:'https://example.test/official',field,postTimeEvidence:{scheduledPost,sourceType:'TRACK_OFFICIAL',sourceUrl:'https://example.test/schedule',verifiedByUser:true,observedAt:new Date(now).toISOString()}};
const opts={card,number,confirmation,pdfjsVersion:'4.10.38',now};
const digest=record=>({record,digestSha256:createHash('sha256').update(JSON.stringify(record)).digest('hex')});
function rated(){
 const record={schema:SCHEMA,kind:'FORWARD_CANDIDATE_UNANCHORED',capturedAt:new Date(now).toISOString(),race:{track,date,number,surface:'Synth',distance:'6F'},field,fts:false,models:Object.entries(VERSIONS).map(([id,version])=>({id,version,decision:'RATEABLE',reason:null,rankings:field.map((h,i)=>({...h,rank:i+1}))})),source:{provider:'BRISNET',name:'fixture.pdf',sha256:'a'.repeat(64),parserVersion:PREMIUM_CALLS_PARSER_ID,pdfjsVersion:'4.10.38'},confirmation:{confirmedBy:'Fixture',observedAt:new Date(now).toISOString(),rosterSource:'https://example.test/official',scheduledPost,postSource:'https://example.test/schedule',postObservedAt:new Date(now).toISOString(),manualAdmissions:[]}};
 return digest(record);
}
const official={track,date,race:number,surface:'Synth',distance:'6F',field,finish:['1','2','3','4','5'],win2:8,exactaPay:12,exactaBase:1,verified:true,sourceRef:'fixture-chart.pdf',actualPostTime:{verified:true,sourceRef:'fixture-chart.pdf',utc:date+'T23:31:00Z'}};
const after={now:Date.parse(date+'T23:50:00Z')};
test('capture exact source, frozen PASS decisions, and no outcome input or mutation',()=>{
 const before=structuredClone(opts);
 const s=captureForward(opts);
 assert.deepEqual(opts,before);assert.equal(validateSeal(s).models.length,3);
 assert.equal(s.record.models.find(x=>x.id==='ca2CombinedValidation').decision,'PASS');
 assert.deepEqual(s.record.models.find(x=>x.id==='ca2CombinedValidation').rankings,[]);
 assert.equal(s.record.kind,'FORWARD_CANDIDATE_UNANCHORED');
 assert.throws(()=>captureForward({...opts,existing:[s]}),/already registered/);
});
test('reject wrong PP version, post time, source hash and identity',()=>{
 for(const patch of [{pdfjsVersion:'5.6.205'},{card:{...card,source_sha256:''}},{now:Date.parse(scheduledPost)},{confirmation:{...confirmation,track:'Other'}},{confirmation:{...confirmation,observedAt:date+'T23:10:00Z'}}])assert.throws(()=>captureForward({...opts,...patch}));
});
test('explicit AE admission, matching names and uncoupled starters required',()=>{
 const copy=structuredClone(card);copy.races[1].horses[0].entry_status='AE';
 assert.throws(()=>captureForward({...opts,card:copy}),/manual AE/);
 assert.doesNotThrow(()=>captureForward({...opts,card:copy,confirmation:{...confirmation,manualAdmissions:['1']}}));
 for(const roster of [[...field,{n:'1A',name:'Other'}],field.map((h,i)=>i? h:{...h,name:'Wrong'}),[...field,field[0]]])assert.throws(()=>captureForward({...opts,confirmation:{...confirmation,field:roster}}));
});
test('reject changed seal, wrong version or incomplete rankings even if rehashed',()=>{
 const s=rated();s.record.models[0].rankings.reverse();assert.throws(()=>validateSeal(s),/digest/);assert.throws(()=>validateSeal(digest(s.record)),/ranking/);
 const t=rated();t.record.models[1].version='future';assert.throws(()=>validateSeal(digest(t.record)),/locked/);
});
test('local forward settlement needs no receipt or independently verified off-time',()=>{
 const s=rated();
 const v=evaluateForwardCandidate(s,{...official,actualPostTime:null},after);
 assert.equal(v.common,true);assert.equal(v.timing,'LOCAL_TIME_ONLY');
 assert.equal(v.status,'LOCAL_FORWARD_RESEARCH_NOT_INDEPENDENTLY_TIMESTAMPED');
 assert.throws(()=>evaluateForwardCandidate(s,official,{now}),/not passed/);
});
test('fixed common settlement preserves ranks and correct payout denomination',()=>{
 const s=rated(),before=structuredClone(s),result=evaluateForwardCandidate(s,official,after);
 assert.equal(result.common,true);for(const x of result.results)assert.deepEqual([x.stakeCents,x.returnedCents,x.win,x.exacta],[800,3200,true,true]);assert.deepEqual(s,before);
 assert.equal(result.status,'LOCAL_FORWARD_RESEARCH_NOT_INDEPENDENTLY_TIMESTAMPED');
});
test('late changes, inconsistent available off time, disputed result and payout incompleteness block settlement',()=>{
 const s=rated();
 for(const patch of [{surface:'Dirt'},{distance:'8F'},{field:field.slice(1)},{actualPostTime:{...official.actualPostTime,utc:date+'T22:59:00Z'}},{exactaPay:null},{refund:true},{chartIssue:'conflict'},{finish:['2','2','3','4','5']}])assert.throws(()=>evaluateForwardCandidate(s,{...official,...patch},after));
});
test('PASS is zero stake and not common; never fill with fallback',()=>{
 const s=rated();s.record.models[0]={...s.record.models[0],decision:'PASS',reason:'Fixture missing evidence',rankings:[]};const resealed=digest(s.record);
 const v=evaluateForwardCandidate(resealed,official,after);assert.equal(v.common,false);assert.equal(v.results[0].stakeCents,0);
});


// Registry tests use isolated temporary directories and synthetic seals only.
import fs from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {registerCapture,readCapture,registryKey} from './combo-forward-registry.mjs';
async function registryFixture(t) {
 const directory=await fs.mkdtemp(path.join(tmpdir(),'combo-registry-'));
 t.after(()=>fs.rm(directory,{recursive:true,force:true}));
 return directory;
}
test('registry survives reopening and rejects a changed duplicate without overwriting',async t=>{
 const dir=await registryFixture(t),first=rated();
 const saved=await registerCapture(dir,first);
 const bytes=await fs.readFile(saved.path,'utf8');
 const other=structuredClone(first.record);
 other.race.track='  TURFWAY  PARK ';
 other.source.name='different.pdf';
 await assert.rejects(registerCapture(dir,digest(other)),/already registered/);
 assert.equal(await fs.readFile(saved.path,'utf8'),bytes);
 assert.deepEqual(await readCapture(dir,other.race),first);
 assert.deepEqual(await fs.readdir(dir),[saved.key+'.json']);
});
test('concurrent registrations publish exactly one intact capture',async t=>{
 const dir=await registryFixture(t);
 const candidates=Array.from({length:12},(_,i)=>{const s=rated();s.record.source.name='fixture-'+i+'.pdf';return digest(s.record)});
 const attempts=await Promise.allSettled(candidates.map(s=>registerCapture(dir,s)));
 assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
 const index=attempts.findIndex(x=>x.status==='fulfilled');
 for(const x of attempts.filter(x=>x.status==='rejected'))assert.match(x.reason.message,/already registered/);
 assert.deepEqual(await readCapture(dir,candidates[0].record.race),candidates[index]);
 assert.equal((await fs.readdir(dir)).length,1);
});
test('distinct dates, races and tracks remain distinct',async t=>{
 const dir=await registryFixture(t);
 const keys=[];
 for(const patch of [{},{number:2},{date:'2026-12-19'},{track:'Woodbine'}]){
  const s=rated();Object.assign(s.record.race,patch);
  keys.push((await registerCapture(dir,digest(s.record))).key);
 }
 assert.equal(new Set(keys).size,4);
});
test('registry rejects tampered input and flags corrupt saved content',async t=>{
 const dir=await registryFixture(t),s=rated();
 const bad=structuredClone(s);bad.record.field[0].name='Changed';
 await assert.rejects(registerCapture(dir,bad),/digest/);
 assert.deepEqual(await fs.readdir(dir),[]);
 const saved=await registerCapture(dir,s);
 await fs.writeFile(saved.path,JSON.stringify(bad));
 await assert.rejects(readCapture(dir,s.record.race),/digest/);
 await assert.rejects(registerCapture(dir,s),/already registered/);
});
test('registry rejects malformed race identity and misplaced intact records',async t=>{
 const dir=await registryFixture(t),s=rated(),other={...s.record.race,number:2};
 assert.throws(()=>registryKey({...other,number:0}),/Invalid race identity/);
 await fs.writeFile(path.join(dir,registryKey(other)+'.json'),JSON.stringify(s));
 await assert.rejects(readCapture(dir,other),/identity mismatch/);
});

test('canonical historical track identity catches the established Los Alamitos alias, but keeps separate venues distinct',async t=>{
 const dir=await registryFixture(t),s=rated();
 s.record.race.track='Los Alamitos TB';
 const first=digest(s.record);
 await registerCapture(dir,first);
 assert.deepEqual(await readCapture(dir,{...s.record.race,track:'Los Alamitos Race Course'}),first);
 const other=structuredClone(s.record);other.race.track='Los Alamitos Race Course';
 await assert.rejects(registerCapture(dir,digest(other)),/already registered/);
 assert.notEqual(registryKey({...other.race,track:'Belmont Park'}),registryKey({...other.race,track:'Belmont at the Big A'}));
});

test('legacy registry filename cannot bypass the canonical identity check',async t=>{
 const dir=await registryFixture(t),s=rated();
 const {track,date,number}=s.record.race;
 const oldKey=createHash('sha256').update(JSON.stringify([track.toLowerCase(),date,number])).digest('hex');
 await fs.writeFile(path.join(dir,oldKey+'.json'),JSON.stringify(s));
 await assert.rejects(registerCapture(dir,s),/legacy key/);
 assert.deepEqual(await fs.readdir(dir),[oldKey+'.json']);
});

import {summarizeForwardCohort} from './combo-forward-cohort.mjs';
test('cohort counts an identical duplicate once, excludes PASS and separates currency',()=>{
 const base=rated(),ca=structuredClone(base.record);ca.race.track='Woodbine';const canada=digest(ca);
 const pass=structuredClone(base.record);pass.race.number=2;pass.models[0]={...pass.models[0],decision:'PASS',reason:'Missing',rankings:[]};
 const x=summarizeForwardCohort([{seal:base,official},{seal:base,official},{seal:canada,official:{...official,track:'Woodbine'}},{seal:digest(pass),official:{...official,race:2}},{seal:digest({...base.record,race:{...base.record.race,number:3}})}],after);
 assert.equal(x.commonSettled,2);assert.equal(x.remaining,98);assert.equal(x.byCurrency.USD.common,1);assert.equal(x.byCurrency.CAD.common,1);assert.equal(x.noncommon,1);assert.equal(x.pending.length,1);assert.equal(x.byCurrency.USD.models.ca2.roi,3);
});
test('conflicting captures or charts cannot count, invalid inputs remain visible',()=>{
 const base=rated(),other=structuredClone(base.record);other.source.name='other.pdf';
 let x=summarizeForwardCohort([{seal:base,official},{seal:digest(other),official},{seal:{record:{}}}],after);
 assert.equal(x.commonSettled,0);assert.equal(x.blocked.length,1);assert.equal(x.invalid.length,1);
 x=summarizeForwardCohort([{seal:base,official},{seal:base,official:{...official,win2:10}}],after);
 assert.equal(x.commonSettled,0);assert.equal(x.blocked.length,1);
});
test('100 distinct genuine-shaped synthetic test entries reach gate without joining currency ROI',()=>{
 const entries=Array.from({length:100},(_,i)=>{const s=rated();s.record.race.number=i+1;return {seal:digest(s.record),official:{...official,race:i+1}}});
 const x=summarizeForwardCohort(entries,after);assert.equal(x.commonSettled,100);assert.equal(x.checkpointReached,true);assert.equal(x.remaining,0);
});

import {readForwardRegistry,settleFromArchive} from './combo-forward-settlement.mjs';
test('archive settlement reads canonical sealed captures, refuses research batches and leaves missing charts pending',async t=>{
 const directory=await registryFixture(t),seal=rated();
 await registerCapture(directory,seal);
 await fs.writeFile(path.join(directory,'a'.repeat(64)+'.json'),'{}');
 const read=await readForwardRegistry(directory);
 assert.equal(read.seals.length,1);assert.equal(read.invalid.length,1);
 await assert.rejects(settleFromArchive(read.seals,{schema:'nyra-historical-batch-v1'},after),/full Handicapper database/);
 const empty={schema:'nyra-historical-archive-evidence-v1',records:[],pendingCharts:[]};
 const report=await settleFromArchive(read.seals,empty,after);
 assert.equal(report.commonSettled,0);assert.equal(report.pending.length,1);
});
test('archive settlement uses official chart only and counts one unique capture',async()=>{
 const seal=rated(),snapshot={schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',track,date,capturedAt:date+'T23:45:00Z',sources:[],races:[{race:{track,date,number,surface:'Synth',distance:'6F'},field,models:[]}]};
 const archive={schema:'nyra-historical-archive-evidence-v1',records:[{snapshot,officials:{1:official}}],pendingCharts:[]};
 const report=await settleFromArchive([seal],archive,after);
 assert.equal(report.commonSettled,1);assert.equal(report.remaining,99);assert.equal(report.byCurrency.USD.models.ca2.roi,3);
});

import {draftCardConfirmation,captureConfirmedCard} from './combo-forward-card.mjs';
test('card draft is unconfirmed, source-bound and never assigns a post time',()=>{
 const d=draftCardConfirmation(card,'4.10.38');
 assert.equal(d.sourceSha256,card.source_sha256);assert.equal(d.confirmations.length,1);
 assert.equal(d.confirmations[0].verifiedByUser,false);
 assert.equal(d.confirmations[0].postTimeEvidence.scheduledPost,'');
 assert.equal(d.confirmations[0].postTimeEvidence.verifiedByUser,false);
});
test('card bundle refuses bad source and duplicate race IDs before writing',async t=>{
 const directory=await registryFixture(t),d=draftCardConfirmation(card,'4.10.38');
 await assert.rejects(captureConfirmedCard({card,bundle:{...d,sourceSha256:'b'.repeat(64)},pdfjsVersion:'4.10.38',directory,clock:()=>now}),/original PP hash/);
 await assert.rejects(captureConfirmedCard({card,bundle:{...d,confirmations:[confirmation,confirmation]},pdfjsVersion:'4.10.38',directory,clock:()=>now}),/duplicate/);
 assert.deepEqual(await fs.readdir(directory),[]);
});
test('card capture rejects draft and expired post, accepts only expressly confirmed future race and refuses recapture',async t=>{
 const directory=await registryFixture(t),d=draftCardConfirmation(card,'4.10.38'),cfg={card,pdfjsVersion:'4.10.38',directory,clock:()=>now};
 const draft=await captureConfirmedCard({...cfg,bundle:d});
 assert.equal(draft.captures[0].status,'NOT_CAPTURED');assert.deepEqual(await fs.readdir(directory),[]);
 const bundle={...d,confirmations:[confirmation]};
 const late=await captureConfirmedCard({...cfg,bundle,clock:()=>Date.parse(scheduledPost)});
 assert.equal(late.captures[0].status,'NOT_CAPTURED');
 const captured=await captureConfirmedCard({...cfg,bundle});
 assert.equal(captured.captures[0].status,'CAPTURED');
 const duplicate=await captureConfirmedCard({...cfg,bundle});
 assert.equal(duplicate.captures[0].status,'NOT_CAPTURED');assert.equal((await fs.readdir(directory)).length,1);
});
test('clock advancing through post prevents immutable publication',async t=>{
 const directory=await registryFixture(t),bundle={...draftCardConfirmation(card,'4.10.38'),confirmations:[confirmation]};
 const ticks=[now,now,Date.parse(scheduledPost)];
 const r=await captureConfirmedCard({card,bundle,pdfjsVersion:'4.10.38',directory,clock:()=>ticks.shift()??Date.parse(scheduledPost)});
 assert.equal(r.captures[0].status,'NOT_CAPTURED');assert.match(r.captures[0].reason,/before publication/);assert.deepEqual(await fs.readdir(directory),[]);
});
