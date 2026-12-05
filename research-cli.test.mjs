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
