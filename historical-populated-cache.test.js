import test from 'node:test';
import assert from 'node:assert/strict';
import {archivePerformance} from './historical-archive.js';
const track='Aqueduct',date='2026-12-12',model='brisResearch',version='fixture-v1';
function card(number,finish,{pass=false,pending=false,win2=8}={}){
 const field=[{n:'1',name:'Alpha'},{n:'2',name:'Beta'},{n:'3',name:'Gamma'}];
 const race={track,date,number,surface:'dirt',distance:'6F'};
 const r={race,field,models:[{id:model,model_id:version,available:true,decision:pass?'PASS':'RATEABLE',rankings:field.map((h,i)=>({...h,rank:i+1}))}]};
 return {snapshot:{schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',capturedAt:date+'T12:00:00Z',track,date,sources:[],races:[r]},officials:pending?{}:{[number]:{track,date,race:number,surface:'dirt',distance:'6F',verified:true,sourceRef:'fixture',field,finish,win2,exactaPay:20,exactaBase:2}}};
}
test('populated cache preserves settlement, exclusions and replacement isolation',()=>{
 const cards=[card(1,['1','2','3']),card(2,['2','1','3']),card(3,['1','2','3'],{pass:true}),card(4,['1','2','3'],{pending:true}),card(5,['1','2','3']),card(5,['1','2','3'],{win2:12})];
 const options={track,model,version,surface:'dirt',distance:6};
 const expected=archivePerformance(cards,options);
 assert.equal(expected.all.win.races,2);
 assert.equal(expected.all.win.hits,1);
 assert.equal(expected.all.win.roi,100);
 assert.equal(expected.all.exacta.hits,1);
 assert.equal(expected.all.exacta.roi,400);
 assert.equal(expected.issues.length,2);
 for(const surface of ['dirt','turf','tapeta'])for(const distance of [6,8])for(const from of ['',date,'2026-12-13']){
  const opts={...options,surface,distance,from};
  assert.deepEqual(archivePerformance(cards,{...opts,cacheSettlement:true}),archivePerformance(cards,opts));
  assert.deepEqual(archivePerformance(cards,{...opts,cacheSettlement:true}),archivePerformance(cards,opts));
 }
 const replacement=[card(1,['2','1','3'])];
 const result=archivePerformance(replacement,{...options,cacheSettlement:true});
 assert.equal(result.all.win.hits,0);
 assert.deepEqual(result,archivePerformance(replacement,options));
});
