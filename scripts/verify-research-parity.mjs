import fs from 'node:fs';
const [input,batch,output]=process.argv.slice(2);
if(!input||!batch||!output)throw Error('Usage: node scripts/verify-research-parity.mjs reconciled.json batch.json report.json');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const data=read(input), historical=read(batch);
if(data.schema!=='NYRA-RESEARCH-RECONCILED-1'||historical.schema!=='nyra-historical-batch-v1')throw Error('Invalid schema');
const norm=s=>String(s).trim().toLowerCase().replace(/\s+/g,' ');
const sameHorse=(a,b)=>{
 a=norm(a);b=norm(b);
 if(!a||!b)return false;
 if(a===b)return true;
 const suffix=/ \((?:ire|gb|fr|ger|aus|nz|jpn|arg|brz|chi|can|usa|saf|ity)\)$/;
 return (!suffix.test(a)&&a===b.replace(suffix,''))||(!suffix.test(b)&&b===a.replace(suffix,''));
};
const key=(t,d,r)=>JSON.stringify([norm(t),d,String(r)]);
const refs=new Map();
for(const c of historical.cards)for(const r of c.snapshot.races){
 const k=key(c.snapshot.track,c.snapshot.date,r.race.number);
 if(refs.has(k))throw Error('Duplicate reference '+k);
 refs.set(k,r);
}
const checks=[],seen=new Set();
for(const row of data.rows){
 if(seen.has(row.key))throw Error('Duplicate research race '+row.key);seen.add(row.key);
 const ref=refs.get(row.key);
 if(!ref||row.status!=='RECONCILED'){checks.push({key:row.key,pass:false,reason:'Missing reconciled race or reference'});continue;}
 const field=a=>new Map(a.map(h=>[String(h.n),h.name]));
 const aField=field(row.official.field),bField=field(ref.field);
 if(aField.size!==row.official.field.length||bField.size!==ref.field.length||aField.size!==bField.size||[...aField].some(([n,name])=>!bField.has(n)||!sameHorse(name,bField.get(n)))||row.official.surface!==ref.race.surface){checks.push({key:row.key,pass:false,reason:'Field or surface mismatch'});continue;}
 if(!row.official.distance||!ref.race.distance||norm(row.official.distance)!==norm(ref.race.distance)){checks.push({key:row.key,pass:false,reason:'Distance mismatch or missing distance'});continue;}
 for(const [id,model] of [['brisResearch','rr'],['brisContender','contender'],['brisTapetaNative','native']]){
 if(id==='brisTapetaNative'&&row.official.surface!=='Synth')continue;
 const a=row.models[model],b=ref.models.find(m=>m.id===id);
 const pass=!!(a&&b&&a.decision===b.decision&&Array.isArray(a.rankings)&&Array.isArray(b.rankings)&&a.rankings.length===b.rankings.length&&a.rankings.every((h,i)=>String(h.n)===String(b.rankings[i].n)&&Number.isFinite(h.score)&&Number.isFinite(b.rankings[i].score)&&Math.abs(h.score-b.rankings[i].score)<=1e-9));
 checks.push({key:row.key,model:id,pass,reason:pass?null:'Decision, ranking or score mismatch'});
 }
}
for(const k of refs.keys())if(!seen.has(k))checks.push({key:k,pass:false,reason:'Reference race missing from research input'});
const pass=checks.length>0&&checks.every(c=>c.pass);
fs.writeFileSync(output,JSON.stringify({schema:'NYRA-RESEARCH-PARITY-1',pass,checks},null,2),{flag:'wx'});
if(!pass)process.exitCode=1;
