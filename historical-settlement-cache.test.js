import test from 'node:test';
import assert from 'node:assert/strict';
import {archivePerformance} from './historical-archive.js';

test('cached and uncached empty archive statistics agree across filters',()=>{
 const cards=[];
 for(const track of ['Aqueduct','Belmont Park'])for(const model of ['brisResearch','drfV44c'])for(const surface of ['dirt','turf','tapeta'])for(const distance of [6,7,8])for(const from of ['', '2026-12-01']){
  const options={track,model,version:'test-v1',surface,distance,from,to:'2026-12-13'};
  const expected=archivePerformance(cards,options);
  assert.deepEqual(archivePerformance(cards,{...options,cacheSettlement:true}),expected);
  assert.deepEqual(archivePerformance(cards,{...options,cacheSettlement:true}),expected);
 }
});
test('replacement archive is evaluated independently of prior cached archive',()=>{
 const options={track:'Aqueduct',model:'brisResearch',version:'test-v1',surface:'dirt',distance:6};
 const first=[];
 archivePerformance(first,{...options,cacheSettlement:true});
 const replacement=[{snapshot:{track:'Aqueduct',date:'2026-12-12',races:[]},officials:{}}];
 // Invalid incoming evidence must not be hidden by a previous cache hit.
 assert.throws(()=>archivePerformance(replacement,{...options,cacheSettlement:true}));
 assert.deepEqual(archivePerformance(first,{...options,cacheSettlement:true}),archivePerformance(first,options));
});
