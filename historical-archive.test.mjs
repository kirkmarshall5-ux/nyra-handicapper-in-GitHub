import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeArchive,archivePerformance,distanceBand} from './historical-archive.js';
const field=[{n:'1',name:'Alpha'},{n:'2',name:'Beta'},{n:'3',name:'Gamma'}];
function card(date,{track='Belmont',surface='Tapeta',distance=6,finish=['1','2','3'],version='v1',decision='RATEABLE',verified=true}={}){
 const race={track,date,number:1,surface,distance:distance+'F'};
 const model={id:'rr',model_id:version,decision,available:true,rankings:field.map((h,i)=>({...h,rank:i+1}))};
 return {snapshot:{schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',track,date,capturedAt:date+'T20:00:00Z',races:[{race,field,models:[model]}]},officials:{1:{track,date,race:1,surface,distance:race.distance,distanceFurlongs:distance,field,finish,verified,sourceRef:'chart.pdf',win2:6,exactaPay:24,exactaBase:2}}};
}
const stats=(cards,opts={})=>archivePerformance(cards,{track:'Belmont',model:'rr',version:'v1',surface:'Tapeta',distance:6,...opts});
test('straight exacta excludes reverse ticket and normalizes payout denomination',()=>{
 const a=stats([card('2026-12-01'),card('2026-12-02',{finish:['2','1','3']}),card('2026-12-03',{finish:['1','3','2']})]).all;
 assert.equal(a.win.races,3);assert.equal(a.win.hits,2);assert.equal(a.win.stake,6);assert.equal(a.win.returned,12);assert.equal(a.win.roi,100);
 assert.equal(a.exacta.hits,1);assert.equal(a.exacta.stake,3);assert.equal(a.exacta.returned,12);assert.equal(a.exacta.roi,300);assert.equal(a.conversion,50);
});
test('backdated cards, gaps, duplicates and conflicting cards',()=>{
 const a=card('2026-12-01'),b=card('2026-12-10'),c=card('2026-12-05');
 const result=mergeArchive([b],[c,a,b,card('2026-12-10',{finish:['2','1','3']})]);
 assert.deepEqual(result.cards.map(x=>x.snapshot.date),['2026-12-01','2026-12-05','2026-12-10']);assert.equal(result.conflicts.length,1);assert.equal(stats(result.cards).all.win.hits,3);
});
test('track, version, date, surface and distance filters; PASS and unverified excluded',()=>{
 const cards=[card('2026-12-01'),card('2026-12-02',{surface:'Dirt'}),card('2026-12-03',{distance:8}),card('2026-12-04',{version:'v2'}),card('2026-12-05',{decision:'PASS'}),card('2026-12-06',{verified:false}),card('2026-12-07',{track:'Woodbine'}),card('2026-12-08')];
 const p=stats(cards,{from:'2026-12-01',to:'2026-12-07'});assert.equal(p.all.win.races,3);assert.equal(p.matched.win.races,1);assert.equal(p.issues.length,1);
 assert.equal(stats(cards,{version:'missing'}).all.win.roi,null);
});
test('distance boundaries',()=>{assert.equal(distanceBand(6),'short');assert.equal(distanceBand('6.5F'),'extended');assert.equal(distanceBand(8),'route');assert.equal(distanceBand('unknown'),null);});
test('full-meet synthetic archive round trip: 120 cards, 1080 races',()=>{
 const cards=Array.from({length:120},(_,i)=>{const c=card(new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10));const r=c.snapshot.races[0],o=c.officials[1];c.snapshot.races=Array.from({length:9},(_,j)=>({...structuredClone(r),race:{...r.race,number:j+1}}));c.officials=Object.fromEntries(Array.from({length:9},(_,j)=>[j+1,{...structuredClone(o),race:j+1}]));return c;});
 const a=mergeArchive([],cards.reverse()).cards,b=mergeArchive([],JSON.parse(JSON.stringify(a))).cards;
 assert.equal(b.length,120);assert.equal(stats(b).all.win.races,1080);assert.equal(stats(b).all.exacta.hits,1080);assert.equal(mergeArchive(b,a).cards.length,120);
});
