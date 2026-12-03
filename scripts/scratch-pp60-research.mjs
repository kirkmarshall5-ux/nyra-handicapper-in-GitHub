import {pp60D15Plan} from '../race-day-dashboard.js';
const key=h=>String(h?.name??'').replace(/\s*\([A-Za-z]{2,3}\)\s*$/,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const identity=h=>String(h?.n)+'|'+key(h);
const anchor=d=>d?.models?.find(m=>m.id==='brisResearch')?.rankings?.[0];
// Research only. Original dashboard must precede scratches.
export function scratchPP60(original,current){
 const plan=pp60D15Plan(current);
 if(plan.total!==8)return plan;
 const hold=reason=>({...plan,tickets:plan.tickets.slice(0,2),total:4,reason});
 const a=anchor(original),b=anchor(current);
 if(!a||!b||!original?.race||!['track','date','number','surface','distance'].every(k=>original.race[k]!=null&&original.race[k]===current.race?.[k]))return hold('Original race evidence unavailable or mismatched.');
 if(identity(a)===identity(b))return plan;
 const field=original.field||[];
 if(!field.some(h=>identity(h)===identity(a))||current.field.some(h=>identity(h)===identity(a)))return hold('Original anchor removal not verified.');
 const ratings=field.map(h=>({h,v:original.prime_power_numeric?.[key(h)]}));
 const runner=ratings.find(x=>identity(x.h)===identity(b));
 if(!runner||ratings.some(x=>!Number.isFinite(x.v))||new Set(field.map(key)).size!==field.length)return hold('Original Prime Power evidence incomplete.');
 const rank=1+ratings.filter(x=>x.v>runner.v).length,deficit=Math.max(...ratings.map(x=>x.v))-runner.v;
 return rank<=Math.ceil(field.length*.6)&&deficit<=15+1e-9?plan:hold('Promoted anchor fails original PP60-D15 qualification.');
}
