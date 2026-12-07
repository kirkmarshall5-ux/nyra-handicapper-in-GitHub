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
