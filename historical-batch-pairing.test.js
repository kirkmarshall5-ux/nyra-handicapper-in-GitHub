import test from 'node:test';
import assert from 'node:assert/strict';
import {pairHistoricalCards} from './historical-batch-pairing.js';
const pp=(date)=>({file:'arbitrary.pdf',card:{track:'Belmont at the Big A',date,races:{1:{race:1},2:{race:2}}}});
const chart=(date)=>({file:'results (2).pdf',parsed:{identities:[1,2].map(race=>({track:'BELMONT AT THE BIG A',date,race}))}});
test('pairs content identities independently of filenames and order',()=>{
 const a='2025-05-17',b='2025-05-18',out=pairHistoricalCards([pp(a),pp(b)],[chart(b),chart(a)]);
 assert.equal(out.pairs.length,2);assert.equal(out.issues.length,0);assert.equal(out.pairs[0].chart.parsed.identities[0].date,a);
});
test('rejects duplicate, missing, mixed and incomplete charts',()=>{
 const a='2025-05-17',p=pp(a),c=chart(a);
 for(const charts of [[],[c,c],[{...c,parsed:{identities:c.parsed.identities.slice(0,1)}}],[{...c,parsed:{identities:[c.parsed.identities[0],{...c.parsed.identities[1],date:'2025-05-18'}]}}]]){
 const out=pairHistoricalCards([p],charts);assert.equal(out.pairs.length,0);assert.ok(out.issues.length);
 }
 assert.equal(pairHistoricalCards([p,p],[c]).pairs.length,0);
});

test('pairs one Brisnet and one DRF with a single chart, rejects duplicate providers and incomplete second PP',()=>{const a='2025-05-17',d=pp(a),b=pp(a);b.card.source_format='BRISNET';const c=chart(a);const out=pairHistoricalCards([d,b],[c]);assert.equal(out.pairs.length,1);assert.equal(out.pairs[0].pps.length,2);assert.equal(out.pairs[0].pp,b);assert.equal(pairHistoricalCards([d,b,b],[c]).pairs.length,0);delete b.card.races[2];assert.equal(pairHistoricalCards([d,b],[c]).pairs.length,0);});

test('pending mode retains unmatched PP cards without weakening chart validation',()=>{
 const a='2025-05-17',b='2025-05-18',p=pp(a),other=pp(b),c=chart(b);
 const out=pairHistoricalCards([p,other],[c],{allowPending:true});
 assert.equal(out.pairs.length,2);assert.equal(out.issues.length,0);assert.equal(out.pairs[0].chart,null);assert.equal(out.pairs[1].chart,c);
 assert.equal(pairHistoricalCards([p,p],[],{allowPending:true}).pairs.length,0);
 assert.equal(pairHistoricalCards([other],[c,c],{allowPending:true}).pairs.length,0);
 assert.equal(pairHistoricalCards([other],[{...c,parsed:{identities:c.parsed.identities.slice(0,1)}}],{allowPending:true}).pairs.length,1);
 assert.equal(pairHistoricalCards([other],[{...c,parsed:{identities:[{...c.parsed.identities[0],race:99}]}}],{allowPending:true}).pairs.length,0);
 assert.equal(pairHistoricalCards([other],[{...c,parsed:{identities:[c.parsed.identities[0],c.parsed.identities[0]]}}],{allowPending:true}).pairs.length,0);
});

test('complementary charts pair once with original source fingerprints',()=>{
 const date='2025-05-17',p=pp(date),full=chart(date);
 const a={...full,sha256:'a'.repeat(64),parsed:{identities:[full.parsed.identities[0]]}};
 const b={...full,sha256:'b'.repeat(64),parsed:{identities:[full.parsed.identities[1]]}};
 const out=pairHistoricalCards([p],[b,a],{allowPending:true});
 assert.equal(out.issues.length,0);
 assert.equal(out.pairs.length,1);
 assert.deepEqual(out.pairs[0].charts,[a,b]);
 assert.equal(pairHistoricalCards([p],[a,b]).pairs.length,0);
 assert.equal(pairHistoricalCards([p],[a,{...a,sha256:'c'.repeat(64)}],{allowPending:true}).pairs.length,0);
});
