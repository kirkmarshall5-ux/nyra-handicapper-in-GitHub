import test from 'node:test';
import assert from 'node:assert/strict';
import {certifyResearchSources} from './research-certification.js';
import {verifyBrowserParity} from './research-browser-parity.js';
import {runBrowserCertification} from './research-browser-run.js';

test('missing source files fail before PDF import',async()=>{
 await assert.rejects(certifyResearchSources({}),/Three original/);
 let called=false;
 const report=await runBrowserCertification({},{getDocument:()=>{called=true;},pdfPages:()=>{called=true;}});
 assert.equal(report.status,'FAILED');
 assert.equal(called,false);
});
test('invalid batch schema rejected',async()=>{
 const f=new Blob(['{}']);
 await assert.rejects(certifyResearchSources({pp:f,chart:f,batch:f}),/schema/);
});
test('empty ranking evidence cannot certify',()=>{
 const r=verifyBrowserParity({schema:'NYRA-RESEARCH-RECONCILED-1',rows:[]},{schema:'nyra-historical-batch-v1',cards:[]});
 assert.equal(r.pass,false);
});
test('missing reference race cannot certify',()=>{
 const r=verifyBrowserParity({schema:'NYRA-RESEARCH-RECONCILED-1',rows:[]},{schema:'nyra-historical-batch-v1',cards:[{snapshot:{track:'Belmont',date:'2026-12-05',races:[{race:{number:1}}]}}]});
 assert.equal(r.pass,false);
 assert.equal(r.checks.length,1);
});
