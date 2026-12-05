import fs from 'node:fs';
import {scoreNative} from '../tapeta-native-core.mjs';
import {nativeFeatures} from '../tapeta-native-adapter.mjs';
import {activeRunner} from '../active-field.js';
const [input,output]=process.argv.slice(2);
if(process.env.NODE_TEST_CONTEXT && !input) process.exit(0);
if(!input||!output)throw Error('Supply reconciled JSON and output path');
const d=JSON.parse(fs.readFileSync(input,'utf8'));
if(d.schema!=='NYRA-RESEARCH-RECONCILED-1')throw Error('Wrong schema');
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const profiles=[['control',3,1,3,'any'],['speed1',1,1,3,'any'],['speed2',2,1,3,'any'],['early2',3,2,3,'any'],['early3',3,3,3,'any'],['late1',3,1,1,'any'],['late2',3,1,2,'any'],['distance_matched',3,1,3,'distance'],['surface_matched',3,1,3,'surface']];
const results={},excluded=[],seen=new Set();
for(const r of d.rows){
 if(seen.has(r.key))throw Error('Duplicate race');seen.add(r.key);
 const o=r.official,m=r.models?.native, race=r.race_input;
 if(r.status!=='RECONCILED'||m?.decision!=='RATEABLE'||o?.surface!=='Synth'||!o.verified)continue;
 const horses=race.horses.filter(activeRunner),distance=o.distanceFurlongs;
 const base=scoreNative({surface:'Synth',distance,runners:horses.map(h=>nativeFeatures(h,race.date))});
 if(base.decision!=='RATEABLE'||base.rankings.length!==m.rankings.length||base.rankings.some((h,i)=>h.n!==String(m.rankings[i].n)||Math.abs(h.score-m.rankings[i].score)>1e-9))throw Error('Native parity failure '+r.key);
 if(!Number.isFinite(o.win2)||o.win2<=0||!Number.isFinite(o.exactaPay)||o.exactaPay<=0||!Number.isFinite(o.exactaBase)||o.exactaBase<=0){excluded.push({key:r.key,reason:'Invalid payouts'});continue;}
 const features=(h,ns,ne,nl,match)=>{
 const lines=(h.ratings?.lines||[]).filter(l=>validDate(l.date)&&l.date<race.date&&l.source?.provider==='BRISNET'&&l.distance_furlongs!==16.5&&l.furlongs!==16.5).filter(l=>match==='any'||(match==='surface'?l.surface==='Synth':Number.isFinite(l.distance_furlongs??l.furlongs)&&Math.abs((l.distance_furlongs??l.furlongs)-distance)<=1&&((l.distance_furlongs??l.furlongs)<8)===(distance<8))).sort((a,b)=>b.date.localeCompare(a.date));
 const avg=(k,n)=>{const v=lines.map(l=>l[k]).filter(Number.isFinite).slice(0,n);return v.length?v.reduce((s,x)=>s+x,0)/v.length:null};
 return {n:String(h.n),speed:avg('speed',ns),e2:avg('e2',ne),lp:avg('late',nl)};
 };
 const candidates=profiles.map(([name,ns,ne,nl,match])=>({name,match,out:scoreNative({surface:'Synth',distance,runners:horses.map(h=>features(h,ns,ne,nl,match))})}));
 if(candidates[0].out.rankings.some((h,i)=>h.n!==base.rankings[i].n||Math.abs(h.score-base.rankings[i].score)>1e-9)||candidates[0].out.decision!=='RATEABLE')throw Error('Recency control mismatch');
 // Separate matched-feature comparisons to avoid shrinking the unrestricted sample.
 for(const family of ['any','distance','surface']){
 const group=candidates.filter(c=>c.name==='control'||c.match===family);
 if(group.some(c=>c.out.decision!=='RATEABLE')){excluded.push({key:r.key,family,reason:'Missing features or tie'});continue;}
 for(const c of group)for(const mode of ['winner','companion']){
 const first=mode==='winner'?c.out.first:base.first;
 const second=mode==='winner'?c.out.second:c.out.rankings.filter(h=>h.n!==first).sort((a,b)=>b.companionScore-a.companionScore||(a.n<b.n?-1:a.n>b.n?1:0))[0].n;
 // Locked-winner companion ties are handled by deterministic program ordering, reported below.
 const finish=o.finish.map(String),win=first===finish[0],runner=second===finish[1];
 for(const stratum of ['all',distance<8?'sprint':'route']){
 const key=[family,mode,stratum].join('/');
 const t=(results[key]??={})[c.name]??={races:0,wins:0,seconds:0,exactas:0,winReturn:0,exactaReturn:0,changedFirst:0,changedSecond:0};
 t.races++;t.wins+=+win;t.seconds+=+runner;t.exactas+=+(win&&runner);t.winReturn+=win?o.win2:0;t.exactaReturn+=win&&runner?o.exactaPay/o.exactaBase:0;t.changedFirst+=+(first!==base.first);t.changedSecond+=+(second!==base.second);
 }
 }
 }
}
for(const g of Object.values(results))for(const t of Object.values(g)){t.winRate=t.wins/t.races;t.secondRate=t.seconds/t.races;t.winROI=t.winReturn/(2*t.races)-1;t.exactaROI=t.exactaReturn/t.races-1;}
fs.writeFileSync(output,JSON.stringify({schema:'NYRA-NATIVE-RECENCY-1',notice:'Exploratory; matched families have separate common samples; locked companion ties use program order; no independent holdout certified',results,excluded},null,2),{flag:'wx'});
