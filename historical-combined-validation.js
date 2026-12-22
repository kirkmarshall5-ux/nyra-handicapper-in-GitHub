import {VALIDATION_ID,VALIDATION_LABEL} from './combined-validation.mjs';
import {combinedValidationForDashboard} from './race-day-dashboard.js';
import {historicalSurfaceDistance} from './historical-combined-model.js';
import {paperEligibility} from './paper-results.js';
export const VALIDATION_MODEL_KEY='ca2CombinedValidation';
const program=h=>String(h?.n??h?.program??'').trim();
const base={id:VALIDATION_MODEL_KEY,label:VALIDATION_LABEL,model_id:VALIDATION_ID,provider:'BRISNET',validation_status:'PENDING',research_only:true};
const pass=reason=>({...base,decision:'PASS',available:false,reason,rankings:[],roles:[]});
// Only call after official field and conditions have been reconciled. Never accept finish or payout inputs.
export function captureCombinedValidation(d,brisRace,ca2){
 if(!brisRace)return null;
 const z=combinedValidationForDashboard(d,brisRace,ca2);
 if(z.decision!=='VALIDATION_NEEDED')return pass(z.reason);
 const field=d.field;
 if(z.order.length!==field.length||z.order.some(n=>!field.some(h=>program(h)===n)))return pass('Shared validation field mismatch');
 const roles=[({calendar90:'90-day CA-2',calendar45:'45-day CA-2',weighted5:'Weighted CA-2',RR:'Brisnet RR'})[z.rule.winner]+' winner',({PP:'Prime Power','RR within four':'RR within top four','RR full field':'RR full field'})[z.rule.companions]+' companions'];
 return {...base,available:true,complete:true,decision:'RATEABLE',reason:null,ranked:field.length,eligible:field.length,rankings:z.order.map((n,i)=>({n,name:field.find(h=>program(h)===n).name,rank:i+1})),segment:z.segment,roles,sourceVersions:{CA2:ca2.model_id,RR:d.models.find(m=>m.id==='brisResearch').model_id},provenance:'RETROSPECTIVE'};
}
// A legacy snapshot without this exact version is not a test of the new model.
export function historicalValidationModel(r){
 const a=r.models.filter(m=>m.id===VALIDATION_MODEL_KEY);
 if(!a.length)return null;
 if(a.length!==1||a[0].model_id!==VALIDATION_ID)return pass('Unrecognized validation model version');
 const m=a[0];if(!m.available||m.decision!=='RATEABLE')return pass(m.reason||'Validation PASS');
 if(m.provenance!=='RETROSPECTIVE'||m.segment!==historicalSurfaceDistance(r.race)||m.sourceVersions?.CA2!=='CA2-v1.0-input-v4'||m.sourceVersions?.RR!=='BRISNET-BEST063400-LATE25-EARLY75-20261104'||!Array.isArray(m.roles)||m.roles.length!==2||!paperEligibility(m,r.field,r.race).included||!m.rankings.every((h,i)=>h.rank===i+1))return pass('Frozen validation evidence incomplete or mismatched');
 return m;
}
