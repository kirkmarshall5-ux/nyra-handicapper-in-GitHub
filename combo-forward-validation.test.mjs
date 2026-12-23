import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {captureForward,validateSeal,evaluateReceipt,evaluateForwardCandidate,VERSIONS,SCHEMA} from './combo-forward-validation.mjs';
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
const receipt=s=>({html_url:'https://github.com/kirkmarshall5-ux/nyra-handicapper-in-GitHub/issues/123',body:'Digest '+s.digestSha256,created_at:date+'T23:01:00Z',updated_at:date+'T23:01:00Z'});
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
test('receipt must contain exact digest, be in designated repository, and predate post',()=>{
 const s=rated(),i=receipt(s);assert.match(evaluateReceipt(s,i,after).status,/IF_API_VERIFIED/);
 for(const patch of [{body:'Wrong'},{html_url:'https://github.com/other/repo/issues/1'},{created_at:date+'T22:59:00Z'},{updated_at:date+'T23:30:00Z'},{pull_request:{}}])assert.throws(()=>evaluateReceipt(s,{...i,...patch},after));
});
test('fixed common settlement preserves ranks and correct payout denomination',()=>{
 const s=rated(),before=structuredClone(s),result=evaluateForwardCandidate(s,receipt(s),official,after);
 assert.equal(result.common,true);for(const x of result.results)assert.deepEqual([x.stakeCents,x.returnedCents,x.win,x.exacta],[800,3200,true,true]);assert.deepEqual(s,before);
 assert.equal(result.status,'CANDIDATE_ONLY_REQUIRE_TRUSTED_API_AND_CHART');
});
test('late changes, absent off time, disputed result and payout incompleteness block settlement',()=>{
 const s=rated();
 for(const patch of [{surface:'Dirt'},{distance:'8F'},{field:field.slice(1)},{actualPostTime:null},{actualPostTime:{...official.actualPostTime,utc:date+'T23:01:00Z'}},{exactaPay:null},{refund:true},{chartIssue:'conflict'},{finish:['2','2','3','4','5']}])assert.throws(()=>evaluateForwardCandidate(s,receipt(s),{...official,...patch},after));
});
test('PASS is zero stake and not common; never fill with fallback',()=>{
 const s=rated();s.record.models[0]={...s.record.models[0],decision:'PASS',reason:'Fixture missing evidence',rankings:[]};const resealed=digest(s.record);
 const v=evaluateForwardCandidate(resealed,receipt(resealed),official,after);assert.equal(v.common,false);assert.equal(v.results[0].stakeCents,0);
});
