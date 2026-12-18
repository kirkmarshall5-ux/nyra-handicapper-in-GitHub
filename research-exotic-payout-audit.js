// Separate research-side evidence inventory; never modifies the archive.
export function auditVerticalPayouts(records){
 const races=new Map();
 for(const card of records)for(const r of card.snapshot.races){
 const o=card.officials?.[r.race.number];
 const key=JSON.stringify([r.race.track,r.race.date,Number(r.race.number)]);
 if(!races.has(key))races.set(key,{trifecta:new Set(),superfecta:new Set(),verified:false});
 const row=races.get(key);
 if(!o?.verified||o.nonstandard||r.cancelled)continue;
 row.verified=true;
 for(const type of ['trifecta','superfecta']){
 const p=o[type+'Pay'],b=o[type+'Base'];
 if(Number.isFinite(p)&&p>0&&Number.isFinite(b)&&b>0)row[type].add(JSON.stringify([p,b]));
 }
 }
 const result={races:races.size,verified:[...races.values()].filter(r=>r.verified).length};
 for(const type of ['trifecta','superfecta']){
 const rows=[...races.values()].filter(r=>r.verified);
 result[type]={available:rows.filter(r=>r[type].size===1).length,missing:rows.filter(r=>r[type].size===0).length,conflicting:rows.filter(r=>r[type].size>1).length};
 }
 return result;
}
