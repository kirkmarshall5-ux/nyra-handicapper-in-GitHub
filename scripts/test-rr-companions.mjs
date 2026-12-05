import fs from 'node:fs';
const [input,output]=process.argv.slice(2);
if(process.env.NODE_TEST_CONTEXT && !input) process.exit(0);
if(!input||!output)throw Error('Supply reconciled JSON and output path');
const d=JSON.parse(fs.readFileSync(input,'utf8'));
if(d.schema!=='NYRA-RESEARCH-RECONCILED-1')throw Error('Wrong schema');
const variants=[['control',0,0,0],['speed_late_all',1,0,1],['speed_early_all',1,1,0],['speed_early_late_all',1,1,1],['speed_late_top4',1,0,1,4],['speed_early_top4',1,1,0,4]];
const results={},excluded=[],seen=new Set();
for(const r of d.rows){
 if(seen.has(r.key))throw Error('Duplicate race');seen.add(r.key);
 const m=r.models?.rr,o=r.official;
 if(r.status!=='RECONCILED'||m?.decision!=='RATEABLE'||!o?.verified)continue;
 const a=m.rankings;
 if(a.length<2||a.length!==o.field.length||new Set(a.map(h=>String(h.n))).size!==a.length||a.some(h=>!o.field.some(f=>String(f.n)===String(h.n)))){excluded.push({key:r.key,reason:'Incomplete field'});continue;}
 if(!Number.isFinite(o.exactaPay)||o.exactaPay<=0||!Number.isFinite(o.exactaBase)||o.exactaBase<=0)continue;
 if(a.some(h=>!Number.isFinite(h.score)||!Array.isArray(h.feature_contributions)||!h.feature_contributions.every(Number.isFinite)||Math.abs(h.feature_contributions.reduce((s,v)=>s+v,0)+h.trend_adjustment-h.score)>1e-9))throw Error('RR score mismatch '+r.key);
 const first=String(a[0].n),finish=o.finish.map(String);
 // Raw features: best recent speed, matched early (E1 sprint/E2 route), matched LP.
 const idx=[2,6,7];
 if(a.some(h=>idx.some(i=>!Number.isFinite(h.raw_features?.[i])))){excluded.push({key:r.key,reason:'Missing matched pace or speed'});continue;}
 const mean=v=>v.reduce((s,x)=>s+x,0)/v.length;
 const z=i=>{const v=a.map(h=>h.raw_features[i]),mu=mean(v),sd=Math.sqrt(mean(v.map(x=>(x-mu)**2)));return v.map(x=>sd?(x-mu)/sd:0)};
 const [s,e,l]=idx.map(z);
 const picks=variants.map(([name,ws,we,wl,limit])=>{
 if(name==='control')return {name,second:String(a[1].n),tie:false};
 const b=a.map((h,i)=>({n:String(h.n),i,score:ws*s[i]+we*e[i]+wl*l[i]})).filter(h=>h.i>0&&(!limit||h.i<limit)).sort((x,y)=>y.score-x.score||x.i-y.i);
 return {name,second:b[0].n,tie:b.length>1&&Math.abs(b[0].score-b[1].score)<=1e-9};
 });
 if(picks.some(p=>p.tie)){excluded.push({key:r.key,reason:'Alternative companion tie'});continue;}
 for(const p of picks)for(const group of ['all',o.surface+' '+(o.distanceFurlongs<8?'sprint':'route')]){
 const t=(results[group]??={})[p.name]??={races:0,wins:0,seconds:0,exactas:0,changedSecond:0,returned:0};
 const win=first===finish[0],second=p.second===finish[1];
 t.races++;t.wins+=+win;t.seconds+=+second;t.exactas+=+(win&&second);t.changedSecond+=+(p.second!==String(a[1].n));t.returned+=win&&second?o.exactaPay/o.exactaBase:0;
 }
}
for(const g of Object.values(results))for(const t of Object.values(g)){t.roi=t.returned/t.races-1;t.winRate=t.wins/t.races;t.secondRate=t.seconds/t.races;}
fs.writeFileSync(output,JSON.stringify({schema:'NYRA-RR-COMPANION-1',notice:'Exploratory common complete-feature sample; winner locked; early is E1 sprint/E2 route; no independent parity certified',results,excluded},null,2),{flag:'wx'});
