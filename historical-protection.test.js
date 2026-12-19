import test from 'node:test';
import assert from 'node:assert/strict';
import {assertVerifiedPreserved} from './historical-evidence-storage.js';
const c={snapshot:{track:'Belmont',date:'2026-12-13'},officials:{6:{verified:true,finish:['10','6'],win2:3.44}}};
test('verified evidence cannot disappear or change',()=>{assert.throws(()=>assertVerifiedPreserved([c],[]));assert.throws(()=>assertVerifiedPreserved([c],[{...c,officials:{6:{...c.officials[6],win2:4}}}]));});
test('additional evidence and repeated imports allowed',()=>{assert.doesNotThrow(()=>assertVerifiedPreserved([c],[c,c]));assert.doesNotThrow(()=>assertVerifiedPreserved([c],[{...c,officials:{}},c]));});

import {assertAllSourceEvidencePreserved,compactEvidenceBackup,expandEvidenceBackup} from './historical-evidence-storage.js';
test('protected restore refuses removal of unverified rankings, source inputs or pending results',()=>{
 const record={snapshot:{track:'Belmont',date:'2026-12-13',races:[{models:[{id:'RR',rankings:[{n:'1'}]}]}]},officials:{1:{verified:false,reason:'pending'}},pendingInputs:[{file:'test.pdf',card:{source_sha256:'a'.repeat(64)}}]};
 const variants=[[],[{...record,pendingInputs:[]}],[{...record,officials:{}}],[{...record,snapshot:{...record.snapshot,races:[]}}]];
 for(const next of variants)assert.throws(()=>assertAllSourceEvidencePreserved([record],next),/remove original/);
 assert.doesNotThrow(()=>assertAllSourceEvidencePreserved([record],[structuredClone(record),c]));
});
test('independently compacted archives expand references by their own input pools',()=>{
 const first={snapshot:{track:'Belmont',date:'2026-12-13'},officials:{},pendingInputs:[{file:'a.pdf',card:{id:'a'}},{file:'b.pdf',card:{id:'b'}}]};
 const second={...first,pendingInputs:[...first.pendingInputs].reverse()};
 const wrap=record=>({schema:'nyra-historical-archive-evidence-v1',records:[record],pendingCharts:[]});
 const a=compactEvidenceBackup(wrap(first)),b=compactEvidenceBackup(wrap(second));
 assert.deepEqual(a.records[0].pendingInputRefs,b.records[0].pendingInputRefs);
 assert.notDeepEqual(a.ppInputs,b.ppInputs);
 assert.deepEqual(expandEvidenceBackup(a),wrap(first));
 assert.deepEqual(expandEvidenceBackup(b),wrap(second));
 assert.throws(()=>expandEvidenceBackup({...a,records:[{...a.records[0],pendingInputRefs:[42]}]}),/reference/);
});
