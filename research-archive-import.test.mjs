import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareResearchArchive} from './research-archive-import.js';

const track='QA Test Park',date='2026-01-01';
const field=[{n:'1',name:'First Horse'},{n:'2',name:'Second Horse'}];
const race={race:{track,date,number:1,surface:'Dirt',distance:'6F'},field,models:[],fts_research:null,cancelled:false};
const official={track,date,race:1,field,finish:['1','2'],surface:'Dirt',distance:'6F',verified:true,sourceRef:'synthetic-chart',win2:5,place2:{1:3,2:4},exactaPay:12,exactaBase:1};
const records=[{snapshot:{schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',capturedAt:'2026-01-02T00:00:00Z',track,date,sources:[],races:[race]},officials:{1:official}}];
const blob=x=>new Blob([JSON.stringify(x)],{type:'application/json'});
const normal={schema:'nyra-historical-archive-evidence-v1',records};
const compact={schema:'nyra-historical-archive-compact-v1',records,ppInputs:[]};
test('ordinary and compact research archives remain valid and unchanged',async()=>{
 for(const backup of [normal,compact]){
  const saved=JSON.stringify(backup),result=await prepareResearchArchive(blob(backup));
  assert.equal(result.originalCount,1);
  assert.equal(result.audit.races,1);
  assert.equal(result.audit.verified,1);
  assert.equal(JSON.stringify(backup),saved);
 }
});
test('research archive rejects unauthorized recovery metadata in both formats',async()=>{
 for(const backup of [normal,compact]){
  await assert.rejects(()=>prepareResearchArchive(blob({...backup,recoveryPlan:{schema:'unknown'}})),/Unsupported certified database recovery plan/);
  await assert.rejects(()=>prepareResearchArchive(blob({...backup,recoveryPlan:{schema:'nyra-certified-recovery-plan-v1',rules:[],nonRun:[]}})),/Unrecognized or modified certified database recovery plan/);
 }
});
test('research archive rejects flat candidate and malformed compact references',async()=>{
 await assert.rejects(()=>prepareResearchArchive(blob(records)),/backup/);
 await assert.rejects(()=>prepareResearchArchive(blob({...compact,records:[{pendingInputRefs:[9]}]})),/Invalid compact PP reference/);
});
