import fs from 'node:fs';
import {rankBrisnetModels} from '../brisnet-models.js';
import {rankBrisnetResearch} from '../brisnet-research.js';
import {rankTapetaNative} from '../tapeta-native-adapter.mjs';
import {activeRunner} from '../active-field.js';
const [input,output,...batches]=process.argv.slice(2);
if(!input||!output||!batches.length)throw Error('Usage: node scripts/reconcile-research.mjs inputs.json output.json batch.json ...');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const data=read(input);
if(data.schema!=='NYRA-RESEARCH-INPUTS-1')throw Error('Wrong input schema');
const norm=s=>String(s??'').trim().toLowerCase().replace(/\s+/g,' ');
const sameHorse=(a,b)=>{
 a=norm(a);b=norm(b);
 if(!a||!b)return false;
 if(a===b)return true;
 const suffix=/ \((?:ire|gb|fr|ger|aus|nz|jpn|arg|brz|chi|can|usa|saf|ity)\)$/;
 return (!suffix.test(a)&&a===b.replace(suffix,''))||(!suffix.test(b)&&b===a.replace(suffix,''));
};
const key=(t,d,r)=>JSON.stringify([norm(t),d,String(r)]);
const officials=new Map();
for(const path of batches)for(const c of read(path).cards)for(const o of Object.values(c.officials)){
 const k=key(o.track,o.date,o.race),prior=officials.get(k);
 if(prior&&JSON.stringify(prior)!==JSON.stringify(o))throw Error('Conflicting official records: '+k);
 officials.set(k,o);
}
const rows=[],seen=new Set();
for(const c of data.cards)for(const r of c.races){
 const k=key(c.track,c.date,r.race),o=officials.get(k);
 if(seen.has(k))throw Error('Duplicate input race: '+k);seen.add(k);
 const reject=reason=>rows.push({key:k,status:'PASS',reason});
 if(!o?.verified||!o.sourceSha256){reject('Missing verified chart evidence');continue;}
 if(!['Dirt','Turf','Synth'].includes(o.surface)||!Number.isFinite(o.distanceFurlongs)||o.distanceFurlongs<=0){reject('Invalid official conditions');continue;}
 const field=new Map(o.field.map(h=>[String(h.n),norm(h.name)]));
 const finish=o.finish.map(String);
 if(field.size!==o.field.length||finish.length!==field.size||new Set(finish).size!==field.size||finish.some(n=>!field.has(n))){reject('Incomplete or ambiguous official field');continue;}
 const horses=r.race_input.horses.map(h=>({...h,odds:field.has(String(h.n))?h.odds==='SCR'?null:h.odds:'SCR',included_in_frozen_field:field.has(String(h.n))}));
 const active=horses.filter(activeRunner);
 if(active.length!==field.size||new Set(active.map(h=>String(h.n))).size!==field.size||active.some(h=>!sameHorse(field.get(String(h.n)),h.name))){reject('Official starter identity mismatch');continue;}
 const race={...r.race_input,horses,surface:o.surface,distance_furlongs:o.distanceFurlongs};
 const models={rr:rankBrisnetResearch(race),contender:rankBrisnetModels(race)?.contender,native:rankTapetaNative(race)};
 rows.push({key:k,status:'RECONCILED',official:o,race_input:race,models});
}
fs.writeFileSync(output,JSON.stringify({schema:'NYRA-RESEARCH-RECONCILED-1',revision:data.revision,notice:'Chart verification inherited from batch; independent parity pending',rows},null,2),{flag:'wx'});
console.log('Reconciled '+rows.filter(r=>r.status==='RECONCILED').length+' of '+rows.length+' races');
