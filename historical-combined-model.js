import {ID,select} from './historical-combined-router.mjs';
import {paperEligibility} from './paper-results.js';
export const COMBINED_MODEL_ID='ca2CombinedResearch';
export const COMBINED_MODEL_LABEL='Combined (Research)';
export const COMBINED_MODEL_VERSION=ID;
const versions={
 CA2:['CA2-v1.0','CA2-v1.0-input-v4'],
 RR:['BRISNET-BEST063400-LATE25-EARLY75-20261104'],
 Contender:['CONTENDER-BRISNET-20261021-input-v2'],
 PP:['BRISNET-PRIME-POWER-source']
};
const ids={CA2:'ca2',RR:'brisResearch',Contender:'brisContender',PP:'primePower'};
const name=h=>String(h?.name??h?.horse??'').replace(/\s*\([A-Za-z]{2,3}\)\s*$/,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const program=h=>String(h?.n??h?.program??'').trim();
// Snapshot distances use compact PP/chart labels, including fractions and mile + yard distances.
export function historicalDistance(r){
 const raw=String(r.distance??'').trim().toUpperCase();
 let d=null;
 if(typeof r.distance==='number')d=r.distance;
 else {
  const yards=raw.match(/^(\d+)\s*M\s+(\d+)\s*Y$/);
  if(yards){
   const miles=Number(yards[1]),extra=Number(yards[2]);
   if(miles>=1&&extra>0&&extra<220)d=miles*8+extra/220;
  }else{
   const m=raw.match(/^(\d+(?:\.\d+)?)(?:\s+(\d+)\/(\d+))?\s*(M|F)$/);
   if(m){
    const numerator=Number(m[2]??0),denominator=Number(m[3]??1);
    if(denominator>0&&numerator<denominator&&(!m[2]||!m[1].includes('.')))d=(Number(m[1])+numerator/denominator)*(m[4]==='M'?8:1);
   }
  }
 }
 return Number.isFinite(d)&&d>=2&&d<=32?d:null;
}
export function historicalSurfaceDistance(r){
 const d=historicalDistance(r),s=['Synth','Synthetic','Tapeta'].includes(r.surface)?'Synthetic':r.surface;
 return d!==null&&['Dirt','Turf','Synthetic'].includes(s)?s+' '+(d>=8?'route':'sprint'):'Unknown';
}
// Historical report projection: no mutation, no archived model substitution, no official outcomes as input.
export function historicalCombinedModel(r){
 const base={id:COMBINED_MODEL_ID,label:COMBINED_MODEL_LABEL,model_id:ID,provider:'BRISNET',validation_status:'PENDING',research_only:true};
 const pass=reason=>({...base,decision:'PASS',available:false,reason,rankings:[],roles:[]});
 const field=r.field??[],race=r.race??{},models=r.models??[];
 const matches=m=>models.filter(x=>x.id===m);
 if(!matches(ids.CA2).length){return matches(ids.RR).some(m=>m.available&&versions.RR.includes(m.model_id))?pass('Archived CA-2 ranking missing; no fallback'):null;} // DRF-only has no Brisnet source.
 if(r.cancelled||race.cancelled)return pass('Race cancelled');
 if(r.fts_research&&field.some(h=>Object.hasOwn(r.fts_research,name(h))))return pass('First-time starter race: research only');
 const picks={},sourceVersions={};
 for(const [role,id] of Object.entries(ids)){
  const a=matches(id);if(a.length!==1)continue;
  const m=a[0];
  if(!versions[role].includes(m.model_id)||(m.provider&&m.provider!=='BRISNET')||m.reason||!paperEligibility(m,field,race).included)continue;
  if(!m.rankings.every((h,i)=>h.rank===i+1))continue;
  picks[role]=m.rankings.map(program);sourceVersions[role]=m.model_id;
 }
 if(!picks.CA2)return pass('Existing CA-2 PASS, missing ranking or unapproved model version');
 if(r.ca2&&(r.ca2.decision!=='RATEABLE'||!Array.isArray(r.ca2.order)||JSON.stringify(r.ca2.order.map(String))!==JSON.stringify(picks.CA2)))return pass('Stored CA-2 capture disagrees with its ranked field');
 const result=select({provider:'BRISNET',surface:race.surface,distance:historicalDistance(race),field:field.map(program),existingGate:'RATEABLE',picks});
 if(result.decision!=='SHADOW_ONLY')return pass(result.reason);
 return {...base,decision:'RATEABLE',available:true,reason:null,rankings:result.order.map((n,i)=>({n,name:field.find(h=>program(h)===n).name,rank:i+1})),roles:result.roles,segment:result.segment,sourceVersions};
}
