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

test('matching fingerprints accepted; changed PP or chart rejected',async()=>{
 const pp=new Blob(['original pp']),chart=new Blob(['original chart']);
 const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 const p=await digest(await pp.arrayBuffer()),q=await digest(await chart.arrayBuffer());
 const track='Belmont',date='2026-12-05';
 const field=[{n:'1',name:'One'},{n:'2',name:'Two'}];
 const snapshot={schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',capturedAt:date+'T20:00:00Z',track,date,sources:[{provider:'BRISNET',sha256:p}],races:[{race:{track,date,number:1},field,models:[]}]};
 const data={schema:'nyra-historical-batch-v1',cards:[{snapshot,officials:{1:{track,date,race:1,verified:true,sourceSha256:q}}}]};
 const batch=new Blob([JSON.stringify(data)]);
 const result=await certifyResearchSources({pp,chart,batch},digest);
 assert.equal(result.status,'PREFLIGHT_ONLY');
 await assert.rejects(certifyResearchSources({pp:new Blob(['wrong']),chart,batch},digest),/Brisnet fingerprint/);
 await assert.rejects(certifyResearchSources({pp,chart:new Blob(['wrong']),batch},digest),/chart fingerprint/);
 assert.equal(JSON.stringify(data),await batch.text());
});
