import test from 'node:test';
import assert from 'node:assert/strict';
import {ca2PassDiagnostics} from './ca2-pass-diagnostics.js';
import {evaluateRaw} from './ca2-profile.mjs';
import {buildRaceDashboard,dashboardHtml,key3Plan} from './race-day-dashboard.js';

const date='2026-12-18';
const line=(d,patch={})=>({date:d,furlongs:6,e1:88,e2:86,late:79,shape1:0,shape2:-1,speed:74,past_post:5,source:{text:'28Nov26OP 88 86/ 79 0 -1 74 5 7 4 © 4 © 3 ¨ 4 ª Jockey¨©¨ 2.20 Example 12'},...patch});
const full=[line('2026-11-28'),line('2026-10-28')];
const horse=(n,lines=full,extra={})=>({n:String(n),name:'Horse '+n,odds:'—',ml:'4/1',life_starts:lines.length,ratings:{lines},...extra});
const fixture=()=>({date,track:'Oaklawn Park',race:2,surface:'Dirt',distance_furlongs:6,dist:'6F',horses:[
 horse(1,[full[0]]),horse(2,[full[0],line('2026-10-28',{source:{text:'Missing calls'}})]),
 horse(3,[full[0],line('2026-10-28',{e1:null})]),horse(4),horse(5,[],{odds:'SCR'}),horse(6,[],{entry_status:'AE'})
]});
const pass={decision:'PASS',reason:'Missing active horse profile'};
test('names only deficient active horses and exact usable-line categories',()=>{
 const r=fixture(),before=structuredClone(r);
 const details=ca2PassDiagnostics(r,pass);
 assert.deepEqual(details.map(h=>h.n),['1','2','3']);
 assert.match(details[0].reasons.join(' '),/Only 1 career start/);
 assert.match(details[1].reasons.join(' '),/1\/2 usable running-position lines/);
 assert.match(details[1].reasons.join(' '),/could not be verified/);
 assert.match(details[2].reasons.join(' '),/E1/);
 assert.match(details[2].reasons.join(' '),/1\/2 complete pace\/speed lines/);
 assert.deepEqual(r,before);
 r.horses[0].odds='SCR';
 assert.deepEqual(ca2PassDiagnostics(r,pass).map(h=>h.n),['2','3']);
 r.horses[5].included_in_frozen_field=true;
 assert.deepEqual(ca2PassDiagnostics(r,pass).map(h=>h.n),['2','3','6']);
});
test('no change to model output or wager eligibility; no details for rated races',()=>{
 const r=fixture(),entries=r.horses.slice(0,4).map(h=>({id:h.n,status:'ACTIVE',fts:false,lines:h.ratings.lines}));
 const ids=entries.map(e=>e.id),before=evaluateRaw(entries,ids,date);
 assert.deepEqual(before,pass);ca2PassDiagnostics(r,before);
 assert.deepEqual(evaluateRaw(entries,ids,date),before);
 assert.equal(key3Plan(before,ids).total,0);
 const rateable=evaluateRaw(entries.map(e=>({...e,lines:full})),ids,date);
 assert.equal(rateable.decision,'RATEABLE');assert.deepEqual(ca2PassDiagnostics(r,rateable),[]);
 assert.equal(key3Plan(rateable,ids).total,6);
});
test('RR gate and first-time starter explanations describe actual blockers',()=>{
 const r=fixture();r.horses[0].life_starts=0;
 assert.deepEqual(ca2PassDiagnostics(r,{decision:'PASS',reason:'First-time starter or unknown experience'}).map(h=>h.n),['1']);
 const rr={available:true,decision:'PASS',unrated:[{n:'2',reasons:['Missing speed']},{n:'5',reasons:['Missing speed']}]};
 assert.deepEqual(ca2PassDiagnostics(r,{decision:'PASS',reason:'Incomplete field'},rr),[{n:'2',name:'Horse 2',reasons:['RR prerequisite: Missing speed']}]);
 assert.deepEqual(ca2PassDiagnostics(r,{decision:'PASS',reason:'Unmatched source'},{available:false}),[]);
});
test('production Race Day renders escaped horse names and details in standard and compact views',()=>{
 const r=fixture();r.horses[0].name='<Horse & One>';
 const d=buildRaceDashboard({anchor:r,sources:{BRISNET:{race:r}},morningLineProvider:'BRISNET'},()=>({decision:'PASS',rankings:[]}));
 for(const compact of [false,true]){
  const html=dashboardHtml(d,'brisResearch',{compact,brisnet:true,drf:false,ca2:pass,brisRace:r});
  assert.match(html,/aria-label="CA-2 PASS details"/);assert.match(html,/#1 &lt;Horse &amp; One&gt;/);assert.match(html,/#2 Horse 2/);
  assert.match(html,/Only 1 career start/);assert.doesNotMatch(html,/<Horse & One>/);
 }
});

test('verified unused pace-shape blanks do not produce a misleading PASS message',()=>{
 const a=structuredClone(full[0]);a.shape1=null;a.shape2=null;
 a.source.text=a.source.text.replace(' 0 -1 ',' ');a.source.cells={shape1:{status:'SOURCE_BLANK'},shape2:{status:'SOURCE_BLANK'}};
 const b={...a,date:'2026-10-28'};
 const horses=[horse(1,[a,b]),horse(2,[a,{...b,source:{text:'Missing calls'}}])];
 const r={date,horses,ca2_input_revision:'OPERATOR_CALLS_V1'};
 const details=ca2PassDiagnostics(r,pass);
 assert.deepEqual(details.map(h=>h.n),['2']);
 assert.doesNotMatch(details[0].reasons.join(' '),/race shape/);
});


test('fallback diagnostics distinguish printed E1 blanks from unverified values and ignore future lines',()=>{
 const r=fixture();r.horses=[
  horse(1,[line('2026-11-28',{e1:null,source:{cells:{e1:{status:'SOURCE_BLANK'}}}}),line('2026-10-28',{e1:null,source:{cells:{e1:{status:'UNVERIFIED'}}}}),line('2026-09-28',{e1:null,source:{cells:{e1:{status:'SOURCE_BLANK'}}}}),line(date),line('2026-12-19')]),
  horse(2),horse(3,[],{odds:'SCR'})
 ];
 const candidate={...pass,model_id:'CA2-v1.0',fallback_input:{input_revision:'VERIFIED_CALL_FALLBACK_V1',unresolved:['1'],restored:[],status:'STILL_PASS'}};
 const before=structuredClone(r);
 const d=ca2PassDiagnostics(r,candidate);
 assert.deepEqual(d.map(h=>h.n),['1']);
 assert.ok(d[0].reasons.includes('E1: 0/2 usable values (2 documented source blanks; 1 unavailable/unverified value)'));
 assert.ok(!d[0].reasons.some(x=>x.startsWith('E2:')));
 assert.deepEqual(r,before);
});
test('locked diagnostic gives field-specific blank evidence without changing PASS or archived model decisions',()=>{
 const r=fixture();r.horses[0]=horse(1,[line('2026-11-28',{late:null,source:{cells:{late:{status:'SOURCE_BLANK'}}}}),line('2026-10-28',{late:null})]);
 const locked={...pass,model_id:'CA2-v1.0'};
 const d=ca2PassDiagnostics(r,locked);
 assert.ok(d[0].reasons.includes('Late: 0/2 usable values (1 documented source blank; 1 unavailable/unverified value)'));
 assert.equal(key3Plan(locked,['1','2','3','4']).total,0);
});
test('independently populated but nonoverlapping fields do not falsely blame a single missing pace field',()=>{
 const r=fixture();r.horses=[horse(1,[line('2026-11-28',{e1:null}),line('2026-10-28',{e2:null}),line('2026-09-28',{late:null})]),horse(2)];
 const d=ca2PassDiagnostics(r,{...pass,model_id:'CA2-v1.0'});
 assert.ok(d[0].reasons.includes('0/2 complete pace/speed lines (E1, E2, Late, Speed required)'));
 assert.ok(!d[0].reasons.some(x=>/^(E1|E2|Late|Speed):/.test(x)));
});
