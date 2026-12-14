import test from 'node:test';
import assert from 'node:assert/strict';
import {loadSummaryCache,saveSummaryCache} from './historical-summary-cache.js';
const storage=()=>{let raw=null;return {getItem:()=>raw,setItem:(_,v)=>{raw=v;}}};
const summary={all:{win:{races:2,hits:1,roi:100}},matched:{win:{races:1,hits:1,roi:200}},issues:[]};
test('persistent summaries round trip only for matching revision',()=>{
 const s=storage(),cache=new Map([['RR',summary]]);
 assert.equal(saveSummaryCache(s,'rev1',cache),true);
 assert.deepEqual(loadSummaryCache(s,'rev1'),cache);
 assert.equal(loadSummaryCache(s,'rev2').size,0);
 assert.equal(loadSummaryCache(s,null).size,0);
 const stale=JSON.parse(s.getItem());stale.version='obsolete';s.setItem('',JSON.stringify(stale));
 assert.equal(loadSummaryCache(s,'rev1').size,0);
});
test('corruption, quota and unavailable storage fail safely',()=>{
 const s=storage();s.setItem('','{broken');
 assert.equal(loadSummaryCache(s,'rev1').size,0);
 const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('quota')}};
 assert.equal(loadSummaryCache(blocked,'rev1').size,0);
 assert.equal(saveSummaryCache(blocked,'rev1',new Map()),false);
 assert.equal(saveSummaryCache(s,'rev1',new Map([['large','x'.repeat(1000001)]])),false);
});
test('cache retains at most 512 summaries',()=>{
 const s=storage(),cache=new Map(Array.from({length:520},(_,i)=>[String(i),summary]));
 assert.equal(saveSummaryCache(s,'rev1',cache),true);
 const loaded=loadSummaryCache(s,'rev1');
 assert.equal(loaded.size,512);assert.equal(loaded.has('0'),false);assert.equal(loaded.has('519'),true);
});
