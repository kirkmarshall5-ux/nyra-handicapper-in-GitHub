import test from 'node:test';
import assert from 'node:assert/strict';
import {runBrowserCertification} from './research-browser-run.js';

test('certification failure paths do not access browser storage',async()=>{
 const names=['localStorage','sessionStorage','indexedDB'];
 const originals=names.map(n=>Object.getOwnPropertyDescriptor(globalThis,n));
 const accesses=[];
 try{
  for(const n of names)Object.defineProperty(globalThis,n,{configurable:true,get(){accesses.push(n);throw Error('Unexpected storage access: '+n);}});
  const missing=await runBrowserCertification({},{});
  assert.equal(missing.status,'FAILED');
  const invalid=new Blob(['{}']);
  const bad=await runBrowserCertification({pp:invalid,chart:invalid,batch:invalid},{});
  assert.equal(bad.status,'FAILED');
  assert.deepEqual(accesses,[]);
 }finally{
  names.forEach((n,i)=>{if(originals[i])Object.defineProperty(globalThis,n,originals[i]);else delete globalThis[n];});
 }
});

import {verifyStoragePreservation} from './research-certification-ui.js';
test('successful certification storage guard compares exact saved bytes',async()=>{
 const original='[{"id":"existing","results":[1,2]}]';
 let value=original;
 const storage={getItem(key){assert.equal(key,'nyraHistoricalResultsV1');return value;}};
 const run=async()=>({status:'PASSED',stages:{}});
 const good=await verifyStoragePreservation(run,storage);
 assert.equal(good.status,'PASSED');
 assert.deepEqual(good.stages['Historical storage preservation'].pass,true);
 assert.equal(value,original);
 const bad=await verifyStoragePreservation(async()=>{value='[]';return run();},storage);
 assert.equal(bad.status,'FAILED');
 assert.equal(bad.stages['Historical storage preservation'].pass,false);
 value=null;
 const empty=await verifyStoragePreservation(run,storage);
 assert.equal(empty.stages['Historical storage preservation'].recordPresent,false);
});
