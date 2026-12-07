import assert from 'node:assert/strict';
import fs from 'node:fs';
const [file]=process.argv.slice(2);
if(!file)throw Error('Supply a research export JSON');
const data=JSON.parse(fs.readFileSync(file,'utf8'));
assert.equal(data.schema,'NYRA-RESEARCH-INPUTS-1');
assert.equal(data.field_status,'AS_IMPORTED_NOT_OFFICIALLY_RECONCILED');
assert.equal(data.research_only,true);
assert.ok(data.cards.length);
let races=0,rows=0;
const hashes=new Set();
for(const card of data.cards){
 assert.match(card.sha256,/^[a-f0-9]{64}$/);
 assert.ok(!hashes.has(card.sha256));hashes.add(card.sha256);
 for(const race of card.races){
  races++;
  const active=new Set(race.active_field);
  assert.equal(active.size,race.active_field.length);
  for(const [id,model] of Object.entries(race.models)){
   if(!model)continue;
   const ranked=model.rankings;
   assert.ok(Array.isArray(ranked));
   const seen=new Set();
   for(const [i,h] of ranked.entries()){
    const n=String(h.n);
    assert.ok(active.has(n));assert.ok(!seen.has(n));seen.add(n);
    assert.equal(h.rank,i+1);
    assert.ok(Number.isFinite(h.score));
    if(id==='rr'||id==='contender'){
     assert.equal(h.feature_contributions.length,data.coefficients.features.length);
     assert.ok(h.feature_contributions.every(Number.isFinite));
     const reconstructed=h.feature_contributions.reduce((a,b)=>a+b,0)+h.trend_adjustment;
     assert.ok(Math.abs(reconstructed-h.score)<=1e-9);
    }
    rows++;
   }
   if(model.decision==='RATEABLE')assert.equal(seen.size,active.size);
  }
 }
}
console.log(JSON.stringify({cards:data.cards.length,races,rows,check:'internal score arithmetic and field integrity only',official_parity:'NOT_TESTED'},null,2));
