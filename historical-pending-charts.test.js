import test from 'node:test';
import assert from 'node:assert/strict';
import {chartIdentity,mergePendingCharts,combineComplementaryCharts} from './historical-pending-charts.js';
const chart=(hash='a',races=[1,2])=>({file:'chart.pdf',sha256:hash.repeat(64),parsed:{identities:races.map(race=>({track:'Belmont at the Big A',date:'2026-12-09',race})),races:[]}});
test('unmatched charts retain evidence, deduplicate and merge independently of order',()=>{
 const a=chart(),b=chart('b',[3]);
 const merged=mergePendingCharts([a],[b,a]);
 assert.equal(merged.length,2);
 assert.deepEqual(merged,mergePendingCharts([b],[a]));
 assert.deepEqual(merged,mergePendingCharts([],JSON.parse(JSON.stringify(merged))));
 assert.notEqual(merged[0],a);
});
test('reject invalid chart identities and fingerprints',()=>{
 for(const c of [chart('a',[]),chart('a',[1,1]),chart('a',[0]),chart('a',[1.5]),{...chart(),sha256:'invalid'}])assert.throws(()=>mergePendingCharts([],[c]));
 const mixed=chart();mixed.parsed.identities[1].date='2026-12-08';assert.throws(()=>chartIdentity(mixed));
});

test('complementary charts preserve provenance and order-independent race coverage',()=>{
 const a=chart('a',[1,2]),b=chart('b',[3,4]);
 const result=combineComplementaryCharts([a,b,a]);
 assert.deepEqual(result.raceNumbers,[1,2,3,4]);
 assert.deepEqual(result,combineComplementaryCharts([b,a]));
 assert.equal(result.charts.length,2);
 assert.deepEqual(result.charts.map(c=>c.sha256),[a.sha256,b.sha256]);
 assert.throws(()=>combineComplementaryCharts([a,chart('c',[2,3])]),/Overlapping/);
 const other=chart('d',[5]);other.parsed.identities[0].date='2026-12-08';
 assert.throws(()=>combineComplementaryCharts([a,other]),/differ/);
 assert.throws(()=>combineComplementaryCharts([]),/No chart/);
});
