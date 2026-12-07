import {importHistoricalSnapshot} from './historical-results.js';

export async function certifyResearchSources({pp,chart,batch}, digest=async bytes=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')){
 const checks=[];
 const require=(condition,message)=>{if(!condition)throw Error(message);checks.push(message);};
 require(pp&&chart&&batch,'Three original source files supplied');
 const data=JSON.parse(await batch.text());
 require(data.schema==='nyra-historical-batch-v1'&&Array.isArray(data.cards)&&data.cards.length===1,'Single historical card schema');
 const card=data.cards[0],snapshot=importHistoricalSnapshot(card.snapshot);
 const [ppHash,chartHash]=await Promise.all([pp.arrayBuffer().then(digest),chart.arrayBuffer().then(digest)]);
 require(snapshot.sources.some(s=>s.provider==='BRISNET'&&s.sha256===ppHash),'Brisnet fingerprint matches');
 const officials=Object.values(card.officials??{});
 require(officials.length===snapshot.races.length&&officials.length>0,'Official race coverage count matches');
 const keys=new Set();
 for(const o of officials){
  require(o.verified===true&&o.sourceSha256===chartHash,'Verified chart fingerprint: race '+o.race);
  require(o.track===snapshot.track&&o.date===snapshot.date&&!keys.has(String(o.race))&&snapshot.races.some(r=>String(r.race.number)===String(o.race)),'Official race identity: '+o.race);
  keys.add(String(o.race));
 }
 return {schema:'NYRA-BROWSER-CERTIFICATION-PREFLIGHT-1',status:'PREFLIGHT_ONLY',track:snapshot.track,date:snapshot.date,ppHash,chartHash,checks,remaining:['Independent PDF import','Official chart parsing','Model ranking parity','Settlement parity']};
}
