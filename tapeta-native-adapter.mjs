import {scoreNative,MODEL_ID} from './tapeta-native-core.mjs';
import {activeRunner} from './active-field.js';
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
export function nativeFeatures(h,date){
 const lines=(h.ratings?.lines||[]).filter(l=>validDate(l.date)&&l.date<date&&l.source?.provider==='BRISNET'&&l.distance_furlongs!==16.5&&l.furlongs!==16.5).sort((a,b)=>b.date.localeCompare(a.date));
 const vals=k=>lines.map(l=>l[k]).filter(Number.isFinite).slice(0,3);
 return {n:String(h.n),name:h.name,speed:mean(vals('speed')),e2:vals('e2')[0]??null,lp:mean(vals('late'))};
}
export function rankTapetaNative(race){
 if(race?.surface!=='Synth'||race.ratings_provider!=='BRISNET')return null;
 const pass=reason=>({model_id:MODEL_ID,decision:'PASS',reason,rankings:[],runners:[],researchOnly:true});
 if(!validDate(race.date)||!Number.isFinite(race.distance_furlongs)||race.distance_furlongs<=0)return pass('Valid date and distance required');
 const field=(race.horses||[]).filter(activeRunner);
 if(field.length<2||field.some(h=>h.n==null||String(h.n).trim()==='')||new Set(field.map(h=>String(h.n))).size!==field.length)return pass('Invalid active field');
 const out=scoreNative({surface:race.surface,distance:race.distance_furlongs,runners:field.map(h=>nativeFeatures(h,race.date))});
 const rankings=out.rankings.map(h=>({...h,v44c_rank:h.rank,v44c_unrounded_score:h.score}));
 return {...out,model_id:MODEL_ID,rankings,runners:rankings,researchOnly:true,reason:out.decision==='PASS'?'Incomplete inputs or unresolved top selection tie':null};
}
