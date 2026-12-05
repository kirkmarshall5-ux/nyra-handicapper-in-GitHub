import fs from 'node:fs';
import {scoreNative} from '../tapeta-native-core.mjs';
import {nativeFeatures} from '../tapeta-native-adapter.mjs';
import {activeRunner} from '../active-field.js';
const [input,output]=process.argv.slice(2);
if(process.env.NODE_TEST_CONTEXT && !input) process.exit(0);
if(!input||!output)throw Error('Supply reconciled input and output paths');
const d=JSON.parse(fs.readFileSync(input,'utf8'));
if(d.schema!=='NYRA-RESEARCH-RECONCILED-1')throw Error('Wrong schema');
const variants=[['control',1,0,1],['speed125',1.25,0,1],['late125',1,0,1.25],['tactical25',1,.25,1],['tactical50',1,.5,1]];
const results={},excluded=[],seen=new Set();
for(const r of d.rows){
 if(seen.has(r.key))throw Error('Duplicate race');seen.add(r.key);
 const o=r.official,m=r.models?.native;
 if(r.status!=='RECONCILED'||o?.surface!=='Synth'||m?.decision!=='RATEABLE'||!o.verified)continue;
 const runners=r.race_input.horses.filter(activeRunner).map(h=>({...nativeFeatures(h,r.race_input.date),n:String(h.n)}));
 const base=scoreNative({surface:o.surface,distance:o.distanceFurlongs,runners});
 if(base.decision!=='RATEABLE'||base.rankings.length!==m.rankings.length||base.rankings.some((h,i)=>String(h.n)!==String(m.rankings[i].n)||Math.abs(h.score-m.rankings[i].score)>1e-9))throw Error('Native control parity failed '+r.key);
 if(!Number.isFinite(o.exactaPay)||o.exactaPay<=0||!Number.isFinite(o.exactaBase)||o.exactaBase<=0){excluded.push({key:r.key,reason:'Missing payout'});continue;}
 const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
 const z=k=>{const a=runners.map(h=>h[k]),mu=mean(a),sd=Math.sqrt(mean(a.map(v=>(v-mu)**2)));return a.map(v=>sd?(v-mu)/sd:0)};
 const [s,e,l]=['speed','e2','lp'].map(z);
 const first=base.first,finish=o.finish.map(String);
 const picks=variants.map(([name,ws,we,wl])=>{
 const ranked=runners.map((h,i)=>({n:h.n,score:ws*s[i]+we*e[i]+wl*l[i]})).filter(h=>h.n!==first).sort((a,b)=>b.score-a.score||(a.n<b.n?-1:a.n>b.n?1:0));
 return {name,second:ranked[0].n,tie:ranked.length>1&&Math.abs(ranked[0].score-ranked[1].score)<=1e-9};
 });
 if(picks[0].second!==base.second)throw Error('Companion control mismatch');
 if(picks.some(p=>p.tie)){excluded.push({key:r.key,reason:'Companion tie in at least one variant'});continue;}
 for(const p of picks)for(const group of ['all',o.distanceFurlongs<8?'sprint':'route']){
 const t=(results[group]??={})[p.name]??=( {races:0,wins:0,seconds:0,exactas:0,changedSecond:0,returned:0});
 const win=first===finish[0],second=p.second===finish[1];
 t.races++;t.wins+=+win;t.seconds+=+second;t.exactas+=+(win&&second);t.changedSecond+=+(p.second!==base.second);t.returned+=win&&second?o.exactaPay/o.exactaBase:0;
 }
}
for(const g of Object.values(results))for(const t of Object.values(g)){t.roi=t.returned/t.races-1;t.winRate=t.wins/t.races;t.secondRate=t.seconds/t.races;}
fs.writeFileSync(output,JSON.stringify({schema:'NYRA-NATIVE-COMPANION-1',notice:'Exploratory, winner locked, common sample excludes ties; independent chart parity pending',results,excluded},null,2),{flag:'wx'});
