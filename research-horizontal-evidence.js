// Index horizontal pool evidence by card, pool type and starting race.
export function indexHorizontalEvidence(records){
 const map=new Map(),conflicts=new Set();
 const key=r=>JSON.stringify([r.track,r.date,r.type,Number(r.startRace)]);
 for(const r of records){
 const n={double:2,pick3:3,pick4:4,pick5:5,pick6:6}[r?.type];
 if(!n||r.verified!==true||r.nonstandard||!String(r.sourceRef||'').trim()||!String(r.track||'').trim()||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isInteger(r.startRace)||r.startRace<1||r.endRace!==r.startRace+n-1||!Array.isArray(r.winners)||r.winners.length!==n||r.winners.some(w=>!String(w??'').trim())||!Number.isFinite(r.payout)||r.payout<=0||!Number.isFinite(r.base)||r.base<=0)throw Error('Invalid horizontal pool evidence');
 const k=key(r),signature=JSON.stringify([r.winners.map(String),r.payout,r.base]);
 if(map.has(k)&&map.get(k).signature!==signature)conflicts.add(k);
 else if(!map.has(k))map.set(k,{signature,record:structuredClone(r)});
 }
 return {available:map.size-conflicts.size,conflicting:conflicts.size,get(r){const k=key(r);return conflicts.has(k)?null:map.get(k)?.record??null;},records(){return [...map].filter(([k])=>!conflicts.has(k)).map(([,v])=>structuredClone(v.record));}};
}
