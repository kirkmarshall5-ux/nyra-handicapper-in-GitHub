import test from 'node:test';
import assert from 'node:assert/strict';
import {rankCA2,rankCA2Locked,rankCA2Validated} from './ca2-raceday.js';
import {CA2_FALLBACK_INPUT,parseLegacyLocked,parseVerifiedCalls} from './ca2-profile.mjs';
import {callEvidenceKey} from './brisnet-positioned-operators-candidate.mjs';
import {ca2PassDiagnostics} from './ca2-pass-diagnostics.js';
import {rankBrisnetResearch} from './brisnet-research.js';
import {buildRaceDashboard,dashboardHtml} from './race-day-dashboard.js';
const date='2026-12-27';
function line(d,n,missingAnchor=false){
 const e1=80+n,e2=85+n,late=75+n,speed=70+n,shape1=1,shape2=2,past_post=1;
 const p=[1,2,2,3],field=8,y=100,page=1;
 const text=`Fixture ${e1} ${e2}/ ${late} +1 +2 ${speed} 1 1 1 ¨ 2 © 2 © 3 ª Rider¨¨ª${missingAnchor?'*':''} 5.0 Fixture 8`;
 const cell=(v,x,ending='')=>({text:String(v)+ending,x,status:'POSITIONED_NUMBER_VERIFIED'});
 const proof=(v,column,end)=>({str:String(v),column,operator:column,x:end-3.16*String(v).length,end,y});
 return {date:d,e1,e2,late,speed,shape1,shape2,past_post,furlongs:6,surface:'Dirt',source:{provider:'BRISNET',page,y,text,cells:{e1:cell(e1,224),e2:cell(e2,242,'/'),late:cell(late,257),speed:cell(speed,283)},ca2_calls:{status:'OPERATOR_CALLS_VERIFIED',rowKey:callEvidenceKey(page,y,text),positions:p,fieldSize:field,proof:{first:proof(p[0],0,321),second:proof(p[1],1,335),stretch:proof(p[2],2,350),finish:proof(p[3],3,366),field:proof(field,4,608)}}}};
}
function fixture(missing=true){
 return {date,race:1,track:'Fixture Park',surface:'Dirt',dist:'6F',distance_furlongs:6,ratings_provider:'BRISNET',ca2_input_revision:'OPERATOR_CALLS_V1',horses:[1,2,3,4].map(n=>({n:String(n),name:'Runner '+n,life_starts:3,entry_status:'REGULAR',ml:'3/1',ratings:{provider:'BRISNET',lines:['2026-12-12','2026-11-20','2026-10-20'].map(d=>line(d,n,missing&&n===2))}}))};
}
const target=r=>r.horses[1].ratings.lines;
test('verified legacy-anchor failure recovers full Race Day preview without input mutation',()=>{
 const r=fixture(),before=structuredClone(r);assert.equal(parseLegacyLocked(target(r)[0]),null);assert.ok(parseVerifiedCalls(target(r)[0]));
 assert.equal(rankCA2Locked(r,date).decision,'PASS');const candidate=rankCA2(r,date);assert.equal(candidate.decision,'RATEABLE');assert.equal(candidate.model_id,'CA2-v1.0');
 assert.deepEqual(candidate.fallback_input,{input_revision:CA2_FALLBACK_INPUT,preview_only:true,restored:['2'],unresolved:[],status:'RECOVERED'});
 assert.equal(candidate.order.length,4);assert.deepEqual(r,before);
});
test('already RATEABLE results preserve entire locked return object',()=>{const r=fixture(false);assert.equal(rankCA2Locked(r,date).decision,'RATEABLE');assert.deepEqual(rankCA2(r,date),rankCA2Locked(r,date));});
test('invalid operator status, position, and single median row verification fail closed',()=>{
 for(const modify of [ls=>ls.forEach(l=>l.source.ca2_calls.status='UNVERIFIED'),ls=>ls.forEach(l=>l.source.ca2_calls.proof.first.end+=2),ls=>ls[0].source.cells.e1.status='UNVERIFIED',ls=>ls[0].source.cells.speed.text='99']){
  const r=fixture();modify(target(r));const z=rankCA2(r,date);assert.equal(z.decision,'PASS');assert.deepEqual(z.fallback_input.unresolved,['2']);assert.deepEqual(ca2PassDiagnostics(r,z,rankBrisnetResearch(r)).map(h=>h.n),['2']);
 }
});
test('partial fallback lists only remaining unranked runners, including one-start requirement',()=>{
 const r=fixture();r.horses[2].life_starts=1;r.horses[2].ratings.lines=r.horses[2].ratings.lines.slice(0,1);
 const z=rankCA2(r,date);assert.equal(z.decision,'PASS');assert.deepEqual(z.fallback_input.restored,['2']);assert.deepEqual(z.fallback_input.unresolved,['3']);
 const d=ca2PassDiagnostics(r,z,rankBrisnetResearch(r));assert.deepEqual(d.map(h=>h.n),['3']);assert.match(d[0].reasons[0],/Only 1 career start/);
});
test('RR prerequisites are not bypassed; Combined reader independent',()=>{
 const r=fixture();r.horses[0].life_starts=0;r.horses[0].ratings.lines=[];assert.deepEqual(rankCA2(r,date),rankCA2Locked(r,date));
 const q=fixture();assert.equal(rankCA2Validated(q,date).model_id,'CA2-v1.0-input-v4');assert.equal(rankCA2Validated(q,date).fallback_input,undefined);
});
test('preview label present; historical dashboard forecast remains locked',()=>{
 const r=fixture(),d=buildRaceDashboard({anchor:r,sources:{BRISNET:{race:r}}}),ca=rankCA2(r,date);
 assert.equal(d.models.find(m=>m.id==='ca2')?.decision,'PASS');
 assert.match(dashboardHtml(d,'ca2',{compact:true,brisnet:true,brisRace:r,ca2:ca,validationCA2:rankCA2Validated(r,date)}),/Verified running-position fallback · preview only/);
});
