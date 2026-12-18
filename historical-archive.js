import {settleRecoveredCA2} from './ca2-key3-archive.js';
import {settleEvidence,distanceIdentity} from './historical-archive-evidence.js';
import {importHistoricalSnapshot,evaluateHistoricalRace} from './historical-results.js?v=20261207-adaptive';
const key=c=>JSON.stringify([c.snapshot.track,c.snapshot.date]);
const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export function mergeArchive(existing,incoming){
 const map=new Map(),conflicts=[];
 for(const raw of [...existing,...incoming]){
  const c={snapshot:importHistoricalSnapshot(raw.snapshot),officials:structuredClone(raw.officials||{})},k=key(c),old=map.get(k);
  if(!old){map.set(k,c);continue;}
  if(canonical(old)!==canonical(c))conflicts.push({track:c.snapshot.track,date:c.snapshot.date,reason:'Different saved card for same track/date; existing record retained'});
 }
 return {cards:[...map.values()].sort((a,b)=>a.snapshot.date.localeCompare(b.snapshot.date)||a.snapshot.track.localeCompare(b.snapshot.track)),conflicts};
}
export function distanceBand(value){
 const m=String(value??'').trim().match(/^(\d+(?:\.\d+)?)\s*(?:F|furlongs?)?$/i),n=m?Number(m[1]):NaN;
 return !Number.isFinite(n)||n<=0?null:n<=6?'short':n<8?'extended':'route';
}
const surface=v=>({synth:'tapeta',synthetic:'tapeta','all weather':'tapeta','all-weather':'tapeta',tapeta:'tapeta',dirt:'dirt',turf:'turf','inner turf':'turf'})[String(v??'').trim().toLowerCase()]||null;
export function sprintRoute(value){const band=distanceBand(value);return band===null?null:band==='route'?'route':'sprint';}
// Cache settlement only for explicitly immutable Race Day archive arrays.
const settlementCache=new WeakMap();
const ca2RecoveryCache=new WeakMap();
export function archivePerformance(cards,{track,model,version,surface:targetSurface,distance,from='',to='9999-12-31',cacheSettlement=false}){
 const all=[],matched=[],issues=[];
 if(!version)return {all:metrics(all),matched:metrics(matched),issues};
 const selected=cards.filter(c=>c.snapshot.track===track&&c.snapshot.date>=from&&c.snapshot.date<=to);
 let settled;
 if(cacheSettlement){
  let cache=settlementCache.get(cards);
  if(!cache){cache=new Map();settlementCache.set(cards,cache);}
  const key=JSON.stringify([track,from,to]);
  if(!cache.has(key)){
   if(cache.size>=16)cache.clear();
   const {rows,issues,conflicts}=settleEvidence(selected);
   cache.set(key,{rows,issues,conflicts});
  }
  settled=cache.get(key);
 }else settled=settleEvidence(selected);
 if(model==='ca2'){
  let cache=cacheSettlement?ca2RecoveryCache.get(cards):null;
  if(!cache){cache=new Map();if(cacheSettlement)ca2RecoveryCache.set(cards,cache);}
  if(!cache.has(track)){
   const trackCards=cards.filter(c=>c.snapshot.track===track);
   cache.set(track,settleRecoveredCA2(trackCards,[]));
  }
  const recovered=cache.get(track);
  const seen=new Set(settled.rows.filter(r=>r.model==='ca2').map(r=>JSON.stringify([r.track,r.date,Number(r.race)])));
  const rows=recovered.rows.filter(r=>r.date>=from&&r.date<=to&&!seen.has(JSON.stringify([r.track,r.date,Number(r.race)])));
  const pending=recovered.pending.filter(p=>{try{const [t,d]=JSON.parse(p.race);return t===track&&d>=from&&d<=to;}catch{return true;}});
  settled={...settled,rows:[...settled.rows,...rows],issues:[...settled.issues,...pending]};
 }
 const conditions=new Map();
 for(const c of selected)for(const r of c.snapshot.races){
  const o=c.officials?.[r.race.number];if(o?.verified)conditions.set(JSON.stringify([c.snapshot.track,c.snapshot.date,Number(r.race.number)]),o);
 }
 for(const row of settled.rows){
  if(!row.included||row.model!==model||row.modelVersion!==version)continue;
  all.push(row);
  const o=conditions.get(JSON.stringify([row.track,row.date,Number(row.race)]));
  const normalized=String(o?.distance??'').trim().replace(/\s*furlongs?$/i,'F').replace(/\s*miles?$/i,'M');
  const identity=distanceIdentity(normalized);
  const furlongs=o?.distanceFurlongs??(identity.startsWith('f:')?Number(identity.slice(2)):null);
  if(surface(targetSurface)&&sprintRoute(distance)&&surface(o?.surface)===surface(targetSurface)&&sprintRoute(furlongs)===sprintRoute(distance))matched.push(row);
 }
 issues.push(...settled.issues,...settled.conflicts);
 return {all:metrics(all),matched:metrics(matched),issues};
}
function metrics(rows){
 const stat=type=>{const w=rows.flatMap(r=>r.wagers.filter(x=>x.type===type)),hits=w.filter(x=>x.hit).length,stake=w.reduce((a,x)=>a+Math.round(x.cost*100),0)/100,returned=w.reduce((a,x)=>a+Math.round(x.returned*100),0)/100;return {races:w.length,hits,rate:w.length?100*hits/w.length:null,roi:stake?100*(returned/stake-1):null,stake,returned};};
 const win=stat('win'),exacta=stat('exacta12');return {win,exacta,days:new Set(rows.map(r=>r.date)).size,conversion:win.hits?100*exacta.hits/win.hits:null};
}
function db(){return new Promise((resolve,reject)=>{const q=indexedDB.open('nyra-historical-archive-v1',1);q.onupgradeneeded=()=>q.result.createObjectStore('archive');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
export async function readArchive(){const d=await db();try{return await new Promise((resolve,reject)=>{const q=d.transaction('archive').objectStore('archive').get('cards');q.onsuccess=()=>resolve(q.result||[]);q.onerror=()=>reject(q.error);});}finally{d.close();}}
export async function appendArchive(incoming){const d=await db();try{return await new Promise((resolve,reject)=>{const t=d.transaction('archive','readwrite'),s=t.objectStore('archive'),q=s.get('cards');let result;q.onsuccess=()=>{try{result=mergeArchive(q.result||[],incoming);s.put(result.cards,'cards');}catch(e){reject(e);t.abort();}};t.oncomplete=()=>resolve(result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('Archive transaction aborted'));});}finally{d.close();}}
