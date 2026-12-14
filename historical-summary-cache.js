// Derived statistics only; never store raw evidence or live rankings.
export const SUMMARY_CACHE_VERSION='historical-summary-v1';
const KEY='nyra-historical-summary-cache';
export function loadSummaryCache(storage,revision){
 if(!revision)return new Map();
 try{
  const raw=storage.getItem(KEY);if(!raw||raw.length>1000000)return new Map();
  const value=JSON.parse(raw);
  if(typeof revision!=='string'||value?.version!==SUMMARY_CACHE_VERSION||value.revision!==revision||!Array.isArray(value.entries)||value.entries.length>512)return new Map();
  return new Map(value.entries.filter(e=>Array.isArray(e)&&e.length===2&&typeof e[0]==='string'&&e[1]?.all?.win&&e[1]?.matched?.win&&Array.isArray(e[1]?.issues)));
 }catch{return new Map();}
}
export function saveSummaryCache(storage,revision,cache){
 if(!revision)return false;
 try{
  const payload=JSON.stringify({version:SUMMARY_CACHE_VERSION,revision,entries:[...cache].slice(-512)});
  if(payload.length>1000000)return false;
  storage.setItem(KEY,payload);
  return true;
 }catch{return false;}
}
