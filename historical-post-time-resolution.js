import {normalizeActualPostTime} from './historical-post-time.js';
export function resolveChartMeridiem({date,raw,zone,sourceRef,schedule}){
 const original=normalizeActualPostTime(date,raw,zone,sourceRef);
 if(original.verified)return original;
 if(!/^\d{1,2}:\d{2}(?::\d{2})?$/.test(String(raw))||!schedule?.sourceRef||schedule.date!==date||schedule.zone!==zone||schedule.matchedRace!==true)return original;
 const planned=normalizeActualPostTime(date,schedule.raw,zone,schedule.sourceRef);
 if(!planned.verified)return original;
 const candidates=['AM','PM'].map(p=>normalizeActualPostTime(date,raw+' '+p,zone,sourceRef)).filter(x=>x.verified&&Math.abs(Date.parse(x.utc)-Date.parse(planned.utc))<=120*60000);
 if(candidates.length!==1)return original;
 return {...candidates[0],raw,verified:false,inferred:true,reason:'Meridiem inferred from matched schedule within two hours',scheduleSourceRef:schedule.sourceRef};
}
