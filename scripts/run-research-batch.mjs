import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const [manifestPath,out,mode]=process.argv.slice(2);
if(mode!==undefined&&mode!=='--certify-only')throw Error('Unknown mode: '+mode);
const certifyOnly=mode==='--certify-only';
if(!manifestPath||!out)throw Error('Usage: node scripts/run-research-batch.mjs manifest.json new-output-directory');
const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
if(manifest.purpose!=='DEVELOPMENT'||!Array.isArray(manifest.cards)||!manifest.cards.length)throw Error('Explicit development manifest required; holdout not supported');
const resolve=p=>path.resolve(path.dirname(manifestPath),p);
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const pps=[],batches=[],seen=new Set();
for(const c of manifest.cards){
 const pp=resolve(c.pp),chart=resolve(c.chart),batch=resolve(c.batch);
 const d=read(batch);
 if(d.schema!=='nyra-historical-batch-v1'||d.cards.length!==1)throw Error('One historical card per manifest entry required');
 const h=d.cards[0],p=hash(pp),q=hash(chart),key=JSON.stringify([h.snapshot.track,h.snapshot.date]);
 if(seen.has(key)||seen.has(p))throw Error('Duplicate card or PDF');seen.add(key);seen.add(p);
 if(!h.snapshot.sources.some(s=>s.provider==='BRISNET'&&s.sha256===p))throw Error('PP fingerprint mismatch '+key);
 const officials=Object.values(h.officials);
 if(!officials.length||officials.some(o=>!o.verified||o.sourceSha256!==q))throw Error('Chart fingerprint or verification mismatch '+key);
 pps.push(pp);batches.push(batch);
}
fs.mkdirSync(out);
const dest=n=>path.resolve(out,n);
const scripts=path.dirname(fileURLToPath(import.meta.url));
const steps=[];
const run=(name,args)=>{execFileSync(process.execPath,[path.join(scripts,name+'.mjs'),...args],{stdio:'inherit'});steps.push(name);};
try{
 const combined={schema:'nyra-historical-batch-v1',cards:batches.flatMap(p=>read(p).cards)};
 fs.writeFileSync(dest('reference.json'),JSON.stringify(combined));
 run('export-research-inputs',[dest('inputs.json'),...pps]);
 run('validate-research-inputs',[dest('inputs.json')]);
 run('reconcile-research',[dest('inputs.json'),dest('reconciled.json'),...batches]);
 run('verify-research-parity',[dest('reconciled.json'),dest('reference.json'),dest('parity.json')]);
 if(!certifyOnly){
 for(const model of ['rr','contender'])run('test-research-components',[dest('reconciled.json'),dest(model+'-components.json'),model]);
 for(const name of ['test-rr-companions','test-native-companions','test-native-recency'])run(name,[dest('reconciled.json'),dest(name+'.json')]);
 }
 fs.writeFileSync(dest('status.json'),JSON.stringify({status:'COMPLETED',steps,purpose:manifest.purpose,mode:certifyOnly?'CERTIFY_ONLY':'RESEARCH'},null,2));
}catch(e){
 fs.writeFileSync(dest('status.json'),JSON.stringify({status:'FAILED',steps,error:String(e.message)},null,2));throw e;
}
