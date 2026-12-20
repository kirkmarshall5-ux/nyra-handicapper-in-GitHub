// Research-only payout index. Conflicting records are never selected.
export function indexExoticEvidence(records){
 const map=new Map(),conflicts=new Set();
 const key=r=>JSON.stringify([r.track,r.date,Number(r.race),r.type]);
 for(const r of records){
 if(!r||r.verified!==true||!String(r.sourceRef||'').trim()||!String(r.track||'').trim()||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isInteger(Number(r.race))||Number(r.race)<1||!['trifecta','superfecta'].includes(r.type)||!Array.isArray(r.finish)||r.finish.length!==(r.type==='trifecta'?3:4)||new Set(r.finish.map(String)).size!==r.finish.length||!Number.isFinite(r.payout)||r.payout<=0||!Number.isFinite(r.base)||r.base<=0)throw Error('Invalid exotic payout evidence');
 const k=key(r),signature=JSON.stringify([r.finish.map(String),r.payout,r.base]);
 if(map.has(k)&&map.get(k).signature!==signature)conflicts.add(k);
 else if(!map.has(k))map.set(k,{signature,record:structuredClone(r)});
 }
 return {available:map.size-conflicts.size,conflicting:conflicts.size,get(r){const k=key(r);return conflicts.has(k)?null:map.get(k)?.record??null;}};
}
