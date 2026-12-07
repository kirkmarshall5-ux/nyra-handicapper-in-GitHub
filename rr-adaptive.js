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
