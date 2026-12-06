import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
test('research component and RR companion CLI execute with known fixture',()=>{
 const dir=mkdtempSync(join(tmpdir(),'nyra-research-'));
 try{
 const rankings=[1,2,3].map((n,i)=>{const f=Array(19).fill(0);f[2]=3-i;return {n:String(n),name:'Horse '+n,score:3-i,rank:n,feature_contributions:f,trend_adjustment:0,raw_features:[0,0,90-i*5,0,0,0,80-i*3,90-i*4]};});
 const model={decision:'RATEABLE',rankings};
 const row={key:'fixture',status:'RECONCILED',models:{rr:model,contender:model},official:{verified:true,surface:'Dirt',distanceFurlongs:6,field:rankings.map(h=>({n:h.n,name:h.name})),finish:['1','2','3'],win2:6,exactaPay:12,exactaBase:2}};
 const input=join(dir,'input.json');writeFileSync(input,JSON.stringify({schema:'NYRA-RESEARCH-RECONCILED-1',rows:[row]}));
 for(const script of ['test-research-components','test-rr-companions']){
 const out=join(dir,script+'.json');execFileSync(process.execPath,['scripts/'+script+'.mjs',input,out]);
 const t=JSON.parse(readFileSync(out)).results.all.control;
 assert.equal(t.races,1);assert.equal(t.wins,1);assert.equal(t.seconds,1);assert.equal(t.exactas,1);assert.equal(t.exactaROI??t.roi,5);
 }
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('Native companion and recency CLI reproduce production control',async()=>{
 const {rankTapetaNative}=await import('./tapeta-native-adapter.mjs');
 const dir=mkdtempSync(join(tmpdir(),'nyra-native-'));
 try{
 const horses=[1,2,3].map((n,i)=>({n:String(n),name:'Horse '+n,ratings:{lines:[1,2,3].map(j=>({date:'2026-11-0'+j,surface:'Synth',distance_furlongs:6,source:{provider:'BRISNET'},speed:90-i*5+j,e2:90-i*4+j,late:90-i*3+j}))}}));
 const race={date:'2026-12-01',surface:'Synth',distance_furlongs:6,ratings_provider:'BRISNET',horses};
 const native=rankTapetaNative(race);assert.equal(native.decision,'RATEABLE');
 const row={key:'native-fixture',status:'RECONCILED',race_input:race,models:{native},official:{verified:true,surface:'Synth',distanceFurlongs:6,field:horses.map(h=>({n:h.n,name:h.name})),finish:['1','2','3'],win2:6,exactaPay:12,exactaBase:2}};
 const input=join(dir,'input.json');writeFileSync(input,JSON.stringify({schema:'NYRA-RESEARCH-RECONCILED-1',rows:[row]}));
 for(const script of ['test-native-companions','test-native-recency']){
 const out=join(dir,script+'.json');execFileSync(process.execPath,['scripts/'+script+'.mjs',input,out]);
 const report=JSON.parse(readFileSync(out));const t=report.results.all?.control??report.results['any/companion/all'].control;
 assert.equal(t.races,1);assert.equal(t.wins,1);assert.equal(t.seconds,1);assert.equal(t.exactas,1);assert.equal(t.exactaROI??t.roi,5);
 }
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('reconciliation accepts omitted country suffix but rejects conflicting identities and duplicate races',()=>{
 const dir=mkdtempSync(join(tmpdir(),'nyra-reconcile-'));
 try{
 const horses=[{n:'1',name:'Wargamer',odds:null},{n:'2',name:'Other Horse',odds:null},{n:'3',name:'Scratched Horse',odds:null}];
 const race={race:1,race_input:{date:'2026-12-03',surface:'Synth',distance_furlongs:6,ratings_provider:'BRISNET',horses}};
 const card={track:'Belmont',date:'2026-12-03',races:[race]};
 const input=join(dir,'input.json'),batch=join(dir,'batch.json');
 const official={track:card.track,date:card.date,race:1,verified:true,sourceSha256:'a'.repeat(64),surface:'Synth',distanceFurlongs:6,field:[{n:'1',name:'Wargamer (IRE)'},{n:'2',name:'Other Horse'}],finish:['1','2']};
 const run=(label)=>{const out=join(dir,label+'.json');writeFileSync(input,JSON.stringify({schema:'NYRA-RESEARCH-INPUTS-1',cards:[card]}));writeFileSync(batch,JSON.stringify({cards:[{officials:{1:official}}]}));execFileSync(process.execPath,['scripts/reconcile-research.mjs',input,out,batch]);return JSON.parse(readFileSync(out)).rows[0];};
 const good=run('good');assert.equal(good.status,'RECONCILED');assert.equal(good.race_input.horses[2].odds,'SCR');
 horses[0].name='Wargamer (GB)';assert.equal(run('conflict').status,'PASS');
 horses[0].name='Different Horse';assert.equal(run('different').status,'PASS');
 horses[0].name='Wargamer';card.races.push(race);assert.throws(()=>run('duplicate'),/Duplicate input race/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('batch runner rejects holdout and mismatched source fingerprints before creating output',()=>{
 const dir=mkdtempSync(join(tmpdir(),'nyra-batch-'));
 try{
 const manifest=join(dir,'manifest.json'),out=join(dir,'out');
 const run=()=>execFileSync(process.execPath,['scripts/run-research-batch.mjs',manifest,out],{stdio:'pipe'});
 writeFileSync(manifest,JSON.stringify({purpose:'HOLDOUT',cards:[]}));
 assert.throws(run,e=>String(e.stderr).includes('Explicit development manifest'));
 writeFileSync(join(dir,'pp.pdf'),'fixture pp');writeFileSync(join(dir,'chart.pdf'),'fixture chart');
 writeFileSync(join(dir,'batch.json'),JSON.stringify({schema:'nyra-historical-batch-v1',cards:[{snapshot:{track:'Belmont',date:'2026-12-05',sources:[{provider:'BRISNET',sha256:'wrong'}]},officials:{}}]}));
 writeFileSync(manifest,JSON.stringify({purpose:'DEVELOPMENT',cards:[{pp:'pp.pdf',chart:'chart.pdf',batch:'batch.json'}]}));
 assert.throws(run,e=>String(e.stderr).includes('PP fingerprint mismatch'));
 assert.throws(()=>readFileSync(join(out,'status.json')),e=>e.code==='ENOENT');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('historical parity gate accepts matching rankings and rejects score drift',()=>{
 const dir=mkdtempSync(join(tmpdir(),'nyra-parity-'));
 try{
 const field=[{n:'1',name:'One'},{n:'2',name:'Two'}],rankings=[{n:'1',score:1},{n:'2',score:0}];
 const model={decision:'RATEABLE',rankings};
 const row={key:JSON.stringify(['belmont','2026-12-05','1']),status:'RECONCILED',official:{field,surface:'Dirt',distance:'6F',distanceFurlongs:6},models:{rr:model,contender:model}};
 const ref={race:{number:1,surface:'Dirt',distance:'6F'},field,models:[{id:'brisResearch',...model},{id:'brisContender',...model}]};
 const input=join(dir,'input.json'),batch=join(dir,'batch.json');
 writeFileSync(input,JSON.stringify({schema:'NYRA-RESEARCH-RECONCILED-1',rows:[row]}));
 const run=out=>{writeFileSync(batch,JSON.stringify({schema:'nyra-historical-batch-v1',cards:[{snapshot:{track:'Belmont',date:'2026-12-05',races:[ref]}}]}));execFileSync(process.execPath,['scripts/verify-research-parity.mjs',input,batch,out]);};
 const good=join(dir,'good.json');run(good);assert.equal(JSON.parse(readFileSync(good)).pass,true);
 ref.race.distance='7F';const wrongDistance=join(dir,'distance.json');assert.throws(()=>run(wrongDistance));assert.equal(JSON.parse(readFileSync(wrongDistance)).checks[0].reason,'Distance mismatch or missing distance');ref.race.distance='6F';
 ref.models[0].rankings=[{n:'1',score:1.01},{n:'2',score:0}];
 const bad=join(dir,'bad.json');assert.throws(()=>run(bad));assert.equal(JSON.parse(readFileSync(bad)).pass,false);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('certification-only mode preserves source validation and rejects unknown modes',()=>{
 const dir=mkdtempSync(join(tmpdir(),'nyra-certify-'));
 try{
 const manifest=join(dir,'manifest.json'),out=join(dir,'out');
 writeFileSync(manifest,JSON.stringify({purpose:'HOLDOUT',cards:[]}));
 const run=mode=>execFileSync(process.execPath,['scripts/run-research-batch.mjs',manifest,out,mode],{stdio:'pipe'});
 assert.throws(()=>run('--certify-only'),e=>String(e.stderr).includes('Explicit development manifest'));
 assert.throws(()=>run('--unknown'),e=>String(e.stderr).includes('Unknown mode'));
 writeFileSync(join(dir,'pp.pdf'),'fixture pp');
 writeFileSync(join(dir,'chart.pdf'),'fixture chart');
 writeFileSync(join(dir,'batch.json'),JSON.stringify({schema:'nyra-historical-batch-v1',cards:[{snapshot:{track:'Belmont',date:'2026-12-05',sources:[{provider:'BRISNET',sha256:'wrong'}]},officials:{}}]}));
 writeFileSync(manifest,JSON.stringify({purpose:'DEVELOPMENT',cards:[{pp:'pp.pdf',chart:'chart.pdf',batch:'batch.json'}]}));
 assert.throws(()=>run('--certify-only'),e=>String(e.stderr).includes('PP fingerprint mismatch'));
 assert.throws(()=>readFileSync(join(out,'status.json')),e=>e.code==='ENOENT');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
