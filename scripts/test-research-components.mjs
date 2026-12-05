import fs from 'node:fs';
const [input,output,model='contender']=process.argv.slice(2);
if(process.env.NODE_TEST_CONTEXT && !input) process.exit(0);
if(!input||!output||!['rr','contender'].includes(model))throw Error('Usage: node scripts/test-research-components.mjs reconciled.json report.json rr|contender');
const d=JSON.parse(fs.readFileSync(input,'utf8'));
if(d.schema!=='NYRA-RESEARCH-RECONCILED-1')throw Error('Wrong schema');
const variants=[['control',null,1],['remove_latest_speed',0,0],['remove_jockey',12,0],['remove_trainer',13,0],['remove_layoff',14,0],['remove_trend','trend',0],['reduce_early',6,.75],['equalize_early_late',6,null]];
// Equalization needs original coefficient metadata; omit rather than guess.
variants.pop();
const results={},excluded=[],seen=new Set();
for(const r of d.rows){
 if(seen.has(r.key))throw Error('Duplicate race '+r.key);seen.add(r.key);
 const m=r.models?.[model],o=r.official;
 if(r.status!=='RECONCILED'||m?.decision!=='RATEABLE'||!o?.verified){excluded.push({key:r.key,reason:'Not reconciled and rateable'});continue;}
 const a=m.rankings,field=new Set(o.field.map(h=>String(h.n))),finish=o.finish.map(String);
 if(a.length!==field.size||new Set(a.map(h=>String(h.n))).size!==field.size||a.some(h=>!field.has(String(h.n)))||finish.length<2||!Number.isFinite(o.win2)||o.win2<=0||!Number.isFinite(o.exactaPay)||o.exactaPay<=0||!Number.isFinite(o.exactaBase)||o.exactaBase<=0){excluded.push({key:r.key,reason:'Incomplete field or payout'});continue;}
 for(const h of a){
  if(!Array.isArray(h.feature_contributions)||h.feature_contributions.length<15||!h.feature_contributions.every(Number.isFinite)||!Number.isFinite(h.trend_adjustment)||!Number.isFinite(h.score)||Math.abs(h.feature_contributions.reduce((s,x)=>s+x,0)+h.trend_adjustment-h.score)>1e-9)throw Error('Score parity failure '+r.key);
 }
 const rank=(j,f)=>a.map(h=>({...h,adjusted:h.score+(j===null?0:(f-1)*(j==='trend'?h.trend_adjustment:h.feature_contributions[j]))})).sort((x,y)=>y.adjusted-x.adjusted||x.name.localeCompare(y.name));
 if(rank(null,1).some((h,i)=>String(h.n)!==String(a[i].n)))throw Error('Control ranking parity failure '+r.key);
 for(const [name,j,f] of variants){
  const b=rank(j,f),first=String(b[0].n),second=String(b[1].n),win=first===finish[0],runner=second===finish[1],exact=win&&runner;
  for(const group of ['all',o.surface+' '+(o.distanceFurlongs<8?'sprint':'route')]){
   const t=(results[group]??={})[name]??=((results[group])[name]={races:0,wins:0,seconds:0,exactas:0,changedFirst:0,changedSecond:0,winReturn:0,exactaReturn:0});
   t.races++;t.wins+=+win;t.seconds+=+runner;t.exactas+=+exact;t.changedFirst+=+(first!==String(a[0].n));t.changedSecond+=+(second!==String(a[1].n));t.winReturn+=win?o.win2:0;t.exactaReturn+=exact?o.exactaPay/o.exactaBase:0;
  }
 }
}
for(const group of Object.values(results))for(const t of Object.values(group)){t.winRate=t.wins/t.races;t.secondRate=t.seconds/t.races;t.exactaRate=t.exactas/t.races;t.winROI=t.winReturn/(2*t.races)-1;t.exactaROI=t.exactaReturn/t.races-1;}
fs.writeFileSync(output,JSON.stringify({schema:'NYRA-COMPONENT-TEST-1',model,notice:'Exploratory only; no independent holdout or external parity certified',results,excluded},null,2),{flag:'wx'});
