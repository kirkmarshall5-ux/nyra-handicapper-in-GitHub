import fs from 'node:fs';
import {researchPace} from '../adaptive-pace-research.js';
import {rankBrisnetResearch} from '../brisnet-research.js';
const [input,output]=process.argv.slice(2);
if(process.env.NODE_TEST_CONTEXT&&!input)process.exit(0);
if(!input||!output)throw Error('Supply reconciled input and output paths');
const d=JSON.parse(fs.readFileSync(input,'utf8'));
if(d.schema!=='NYRA-RESEARCH-RECONCILED-1')throw Error('Wrong schema');
const results={},excluded=[],details=[],seen=new Set();
for(const r of d.rows){
 if(seen.has(r.key))throw Error('Duplicate race');seen.add(r.key);
 const o=r.official;
 if(o?.surface!=='Synth'||!(o.distanceFurlongs>0&&o.distanceFurlongs<=6))continue;
 const reject=reason=>excluded.push({key:r.key,reason});
 if(r.status!=='RECONCILED'||!o.verified||o.nonstandard||r.models?.rr?.decision!=='RATEABLE'){reject('Not verified and rateable');continue;}
 const race=r.race_input,base=rankBrisnetResearch(race),saved=r.models.rr.rankings;
 if(base?.decision!=='RATEABLE'||base.rankings.length!==saved.length||base.rankings.some((h,i)=>String(h.n)!==String(saved[i].n)||Math.abs(h.score-saved[i].score)>1e-9))throw Error('Baseline parity failed '+r.key);
 const field=new Set(o.field.map(h=>String(h.n))),finish=o.finish.map(String);
 if(field.size!==o.field.length||base.rankings.length!==field.size||base.rankings.some(h=>!field.has(String(h.n)))||finish.length<2||finish[0]===finish[1]||!field.has(finish[0])||!field.has(finish[1])||![o.win2,o.exactaPay,o.exactaBase].every(x=>Number.isFinite(x)&&x>0)){reject('Incomplete field or payout');continue;}
 const a=researchPace(race,'fallback'),b=researchPace(race,'combined');
 if(!a||!b){reject('Research configuration unavailable');continue;}
 const detail={key:r.key,finish:finish.slice(0,2),coverage:a.coverage,combinedCoverage:b.coverage,picks:{}};
 for(const [id,m] of [['RR',base],['fallback',a],['combined',b]]){
 const [first,second]=m.rankings.slice(0,2).map(h=>String(h.n)),win=first===finish[0],exact=win&&second===finish[1],locked=String(base.rankings[0].n),companion=String(m.rankings.find(h=>String(h.n)!==locked).n),lockedExact=locked===finish[0]&&companion===finish[1];
 const t=results[id]??={races:0,wins:0,exactas:0,lockedExactas:0,winReturn:0,exactaReturn:0,lockedReturn:0,changedFirst:0,changedSecond:0};
 t.races++;t.wins+=+win;t.exactas+=+exact;t.lockedExactas+=+lockedExact;t.winReturn+=win?o.win2:0;t.exactaReturn+=exact?o.exactaPay/o.exactaBase:0;t.lockedReturn+=lockedExact?o.exactaPay/o.exactaBase:0;t.changedFirst+=+(first!==locked);t.changedSecond+=+(second!==String(base.rankings[1].n));detail.picks[id]={first,second,lockedCompanion:companion};
 }details.push(detail);
}
for(const t of Object.values(results)){t.winROI=t.winReturn/(2*t.races)-1;t.exactaROI=t.exactaReturn/t.races-1;t.lockedROI=t.lockedReturn/t.races-1;}
fs.writeFileSync(output,JSON.stringify({schema:'NYRA-ADAPTIVE-PACE-STUDY-1',notice:'Retrospective nominal returns; no deployment authorization',results,excluded,details},null,2),{flag:'wx'});
