import {rankBrisnetResearch} from './brisnet-research.js';
export const RR_ADAPTIVE_ID='BRISNET-RR-ADAPTIVE-BASELINE-v1';
export function adaptiveConfiguration(race){
 const surface=String(race?.surface??'').trim().toLowerCase();
 const family=['synth','synthetic','tapeta','all-weather','all weather'].includes(surface)?'tapeta':surface==='dirt'?'dirt':['turf','inner turf','outer turf'].includes(surface)?'turf':null;
 const distance=Number(race?.distance_furlongs);
 if(!family||!Number.isFinite(distance)||distance<=0)return 'unclassified';
 return family+':'+(distance<=6?'short-sprint':distance<8?'extended-sprint':'route');
}
export function rankRRAdaptive(race){
 const base=rankBrisnetResearch(race);
 if(!base)return null;
 return {...base,model_id:RR_ADAPTIVE_ID,adaptive:{configuration:adaptiveConfiguration(race),applied:'RR_BASELINE',adjustment:null,alert:null,reason:'No validated specialized adjustment enabled; original RR scoring retained.'}};
}

 // Alerts are advisory and require an explicitly registered, validated adjustment.
 // Empty until a research configuration is approved.
 const validatedAdjustments=Object.freeze({});
 export function adaptiveNotice(rr,adaptive){
  if(!rr?.available||!adaptive?.available||!rr.complete||!adaptive.complete||rr.decision!=='RATEABLE'||adaptive.decision!=='RATEABLE')return null;
  const meta=adaptive.adaptive;
  const approved=meta?.adjustment&&Object.hasOwn(validatedAdjustments,meta.adjustment)?validatedAdjustments[meta.adjustment]:null;
  if(!approved||approved.configuration!==meta.configuration||meta.applied!=='VALIDATED_ADJUSTMENT')return null;
  const a=rr.rankings,b=adaptive.rankings;
  if(!a?.length||!b?.length||a.length!==b.length||new Set(a.map(h=>h.n)).size!==a.length||new Set(b.map(h=>h.n)).size!==b.length||a.some(h=>!b.some(q=>q.n===h.n&&q.name===h.name)))return null;
  if(a[0].n!==b[0].n)return {kind:'winner',message:approved.reason,original:a[0].n,alternative:b[0].n};
  if(a[1]&&b[1]&&a[1].n!==b[1].n)return {kind:'companion',message:approved.reason,original:a[1].n,alternative:b[1].n};
  return null;
 }
