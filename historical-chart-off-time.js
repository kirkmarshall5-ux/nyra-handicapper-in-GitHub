import {normalizeActualPostTime} from './historical-post-time.js';
// Input must be one matched official race chart, not an entire card.
export function extractChartOffTime(text,date,zone,sourceRef){
 const matches=[...String(text??'').matchAll(/\bOff\s+at\s*:\s*(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)\s+Start\s*:/gi)].map(m=>m[1].trim());
 const unique=[...new Set(matches)];
 if(unique.length!==1)return {verified:false,sourceRef,reason:unique.length?'Conflicting chart off times':'Chart off time unavailable'};
 return normalizeActualPostTime(date,unique[0],zone,sourceRef);
}
